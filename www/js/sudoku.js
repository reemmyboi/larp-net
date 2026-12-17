// Sudo-Six: a daily 6×6 sudoku. Rows, columns and 2×3 boxes each hold 1–6 once.
import { $, el, toast, openModal, closeModal, countdownEl, share, statsView, topbar, modeBar, dayNumber, dailySeed, rng, dailyState, saveDailyState, recordDaily, store, registerSW, shuffle, fastTaps, sfx, confetti, shareCard } from './core.js';

const ID = 'sudoku', N = 6, BR = 2, BC = 3;
const box = i => Math.floor(Math.floor(i / N) / BR) * BR + Math.floor((i % N) / BC);
const peers = [...Array(N * N)].map((_, i) => [...Array(N * N).keys()].filter(j => j !== i &&
  (Math.floor(j / N) === Math.floor(i / N) || j % N === i % N || box(j) === box(i))));

function canPlace(g, i, v) { return peers[i].every(j => g[j] !== v); }

/** Count solutions (stops at `limit`). */
function solve(g, r = null, limit = 2) {
  const i = g.indexOf(0);
  if (i < 0) return 1;
  let count = 0;
  const vals = r ? shuffle([1, 2, 3, 4, 5, 6], r) : [1, 2, 3, 4, 5, 6];
  for (const v of vals) {
    if (!canPlace(g, i, v)) continue;
    g[i] = v;
    count += solve(g, r, limit);
    if (count >= limit) { if (!r) g[i] = 0; return count; }
    if (!r || count === 0) g[i] = 0;
  }
  return count;
}

export function makePuzzle(seed) {
  const r = rng(seed);
  const full = Array(N * N).fill(0);
  solve(full, r, 1); // fills `full` with a random valid grid
  const puzzle = full.slice();
  const order = shuffle([...Array(N * N).keys()], r);
  for (const i of order) {
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (solve(puzzle.slice()) !== 1) puzzle[i] = keep;
  }
  return { puzzle, solution: full };
}

const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const bucket = s => (s < 60 ? '<1m' : s < 120 ? '<2m' : s < 180 ? '<3m' : s < 300 ? '<5m' : '5m+');

export function start() {
  let lastPut = null;
  let mode = 'daily', puz, grid, sel = null, over = false, secs = 0, timer;

  const showHelp = () => openModal('How to play', `<div class="howto">
    <p>Fill the grid so every <b>row</b>, every <b>column</b> and every <b>2×3 box</b> contains the numbers <b>1 to 6</b> exactly once.</p>
    <p>Tap a square, then tap a number. Clashing numbers turn red.</p>
    <p>A new daily grid drops at midnight. Beat your best time!</p></div>`);
  const showStats = (node) => {
    const b = el('div');
    if (node) b.append(node);
    b.append(statsView(ID, { buckets: ['<1m', '<2m', '<3m', '<5m', '5m+'], label: 'Solve times' }));
    if (dailyState(ID)?.over) b.append(countdownEl());
    openModal('Statistics', b);
  };
  topbar({ title: 'Sudo-Six', onHelp: showHelp, onStats: () => showStats() });

  const main = $('#game');
  const modeWrap = el('div');
  const clock = el('div', { class: 'clock' }, '0:00');
  const gridEl = el('div', { class: 'sudoku' });
  const pad = el('div', { class: 'numpad' });
  main.append(modeWrap, clock, gridEl, pad);
  fastTaps(main);
  for (let v = 1; v <= N; v++) pad.append(el('button', { class: 'key', onclick: () => put(v) }, String(v)));
  pad.append(el('button', { class: 'key', 'aria-label': 'Erase', onclick: () => put(0) }, '⌫'));
  document.addEventListener('keydown', e => {
    if (document.querySelector('.overlay')) return;
    if (/^[1-6]$/.test(e.key)) put(+e.key);
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') put(0);
    else if (sel !== null && e.key.startsWith('Arrow')) {
      const d = { ArrowUp: -N, ArrowDown: N, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      sel = (sel + d + N * N) % (N * N); render(); e.preventDefault();
    }
  });

  function setMode(m) {
    mode = m;
    modeWrap.replaceChildren(modeBar(mode, setMode));
    puz = makePuzzle(mode === 'daily' ? dailySeed(ID) : Math.floor(Math.random() * 2 ** 31));
    grid = puz.puzzle.slice(); over = false; secs = 0; sel = null;
    if (mode === 'daily') {
      const s = dailyState(ID);
      if (s) { grid = s.grid; over = s.over; secs = s.secs; }
    }
    clearInterval(timer);
    if (!over) timer = setInterval(() => { if (!document.hidden && !document.querySelector('.overlay')) { secs++; clock.textContent = '⏱ ' + fmt(secs); if (secs % 5 === 0) persist(); } }, 1000);
    clock.textContent = '⏱ ' + fmt(secs);
    render();
    if (over && mode === 'daily') setTimeout(() => end(false), 300);
  }
  function persist() { if (mode === 'daily') saveDailyState(ID, { grid, over, secs }); }

  function render() {
    gridEl.replaceChildren(...grid.map((v, i) => {
      const given = puz.puzzle[i] !== 0;
      const clash = v && !given && peers[i].some(j => grid[j] === v);
      const same = sel !== null && v && grid[sel] === v;
      const related = sel !== null && peers[sel].includes(i);
      const c = el('button', {
        class: 'cell' + (given ? ' given' : '') + (clash ? ' clash' : '') + (sel === i ? ' sel' : '') + (same ? ' same' : '') + (related ? ' rel' : '') + (i === lastPut && v ? ' placed' : '')
          + (i % N === BC - 1 ? ' br' : '') + (Math.floor(i / N) % BR === BR - 1 && Math.floor(i / N) < N - 1 ? ' bb' : ''),
        onclick: () => { sel = i; lastPut = null; sfx('tap', .9); render(); },
        'aria-label': `Row ${Math.floor(i / N) + 1} column ${i % N + 1}${v ? ' value ' + v : ' empty'}`,
      }, v ? String(v) : '');
      return c;
    }));
  }

  function put(v) {
    if (over || sel === null || puz.puzzle[sel] !== 0) return;
    grid[sel] = v; lastPut = sel; persist(); render();
    const clash = v && peers[sel].some(j => grid[j] === v);
    sfx(v === 0 ? 'del' : clash ? 'bad' : 'type', 1 + v * .06);
    if (grid.every((x, i) => x === puz.solution[i])) {
      over = true; clearInterval(timer); persist();
      if (mode === 'daily') recordDaily(ID, true, bucket(secs));
      gridEl.classList.add('solved'); sfx('win'); confetti();
      setTimeout(() => end(true), 600);
    }
  }

  function shareText() {
    // 6×6 picture of the grid: 🟦 = given clue, 🟩 = filled in by you. Plus a speed meter.
    const rows = [];
    for (let r = 0; r < N; r++) rows.push(puz.puzzle.slice(r * N, r * N + N).map(x => (x ? '🟦' : '🟩')).join(''));
    const stars = secs < 60 ? 5 : secs < 120 ? 4 : secs < 180 ? 3 : secs < 300 ? 2 : 1;
    return `Sudo-Six ${mode === 'daily' ? '#' + dayNumber() : '♾️'} ⏱️ ${fmt(secs)} ${'⭐'.repeat(stars)}\n` + rows.join('\n');
  }
  function end(fresh) {
    if (fresh) toast('🎉 Solved!');
    const top = el('div', { class: 'answer', html: `Solved in <b>${fmt(secs)}</b>` });
    const btns = el('div', { class: 'btnrow' });
    top.append(shareCard(shareText()));
    btns.append(el('button', { class: 'bigbtn green', onclick: () => { closeModal(); setMode('practice'); } }, '♾️ New grid'));
    top.append(btns);
    if (mode === 'daily') showStats(top); else openModal('Solved!', top);
  }

  if (!store.get('seenhelp:' + ID)) { store.set('seenhelp:' + ID, 1); setTimeout(showHelp, 200); }
  setMode('daily');
  registerSW('../');
}
