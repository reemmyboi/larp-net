// Target Smash: combine six numbers with + − × ÷ to hit the target.
import { $, el, toast, openModal, closeModal, countdownEl, share, statsView, topbar, modeBar, dayNumber, dailySeed, rng, dailyState, saveDailyState, recordDaily, store, registerSW, shuffle, fastTaps, sfx, confetti, shareCard } from './core.js';

const ID = 'target';
const OPS = { '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => (b && a % b === 0 ? a / b : null) };

/** Make a puzzle from a seed: six numbers plus a target that is reachable, with one solution kept. */
export function makePuzzle(seed) {
  const r = rng(seed);
  const pick = arr => arr[Math.floor(r() * arr.length)];
  for (;;) {
    const bigs = shuffle([25, 50, 75, 100], r).slice(0, 1 + Math.floor(r() * 2));
    const nums = [...bigs];
    while (nums.length < 6) nums.push(1 + Math.floor(r() * 10));
    // Build a random expression using 3 to 5 of the numbers.
    let pool = nums.map(n => ({ v: n, s: String(n) }));
    pool = shuffle(pool, r);
    pool = pool.slice(0, 3 + Math.floor(r() * 3));
    const steps = [];
    while (pool.length > 1) {
      const a = pool.shift(), b = pool.shift();
      const [x, y] = a.v >= b.v ? [a, b] : [b, a];
      let op = pick(['+', '×', '−', '+', '×', '÷']);
      let v = OPS[op](x.v, y.v);
      if (v == null || v <= 0 || (op === '×' && (x.v === 1 || y.v === 1)) || (op === '÷' && y.v === 1)) { op = '+'; v = x.v + y.v; }
      steps.push(`${x.v} ${op} ${y.v} = ${v}`);
      pool.push({ v, s: `(${x.s} ${op} ${y.s})` });
    }
    const target = pool[0].v;
    if (target >= 101 && target <= 999 && !nums.includes(target)) {
      return { nums: nums.sort((a, b) => b - a), target, solution: steps };
    }
  }
}

export function start() {
  let lastNew = null;
  let mode = 'daily', puz, tiles, history, sel = null, op = null, over = false, won = false;

  const showHelp = () => openModal('How to play', `<div class="howto">
    <p>Reach the <b>target number</b> using the six number tiles.</p>
    <p>Tap a number, tap an operation (+ − × ÷), then tap another number. The two tiles merge into the answer.</p>
    <p>You don't have to use every tile. Only whole numbers are allowed. Hit the target exactly to win!</p>
    <p>Stuck? <b>Undo</b> steps back, and <b>Give up</b> shows a solution.</p></div>`);
  const showStats = (node) => {
    const box = el('div');
    if (node) box.append(node);
    box.append(statsView(ID, { buckets: [1, 2, 3, 4, 5], label: 'Steps used' }));
    if (dailyState(ID)?.over) box.append(countdownEl());
    openModal('Statistics', box);
  };
  topbar({ title: 'Target Smash', onHelp: showHelp, onStats: () => showStats() });

  const main = $('#game');
  const modeWrap = el('div');
  const targetEl = el('div', { class: 'target-num' });
  const tileWrap = el('div', { class: 'num-tiles' });
  const opWrap = el('div', { class: 'ops' });
  const logEl = el('div', { class: 'steps' });
  const ctrl = el('div', { class: 'btnrow' },
    el('button', { class: 'bigbtn alt', onclick: undo }, '↩ Undo'),
    el('button', { class: 'bigbtn', onclick: giveUp }, '🏳 Give up'));
  main.append(modeWrap, el('div', { class: 'panel center' }, el('div', { class: 'label' }, 'TARGET'), targetEl, tileWrap, opWrap, logEl), ctrl);
  fastTaps(main);
  for (const o of Object.keys(OPS)) opWrap.append(el('button', { class: 'opbtn', 'data-op': o, onclick: () => pickOp(o) }, o));

  function setMode(m) {
    mode = m;
    modeWrap.replaceChildren(modeBar(mode, setMode));
    const seed = mode === 'daily' ? dailySeed(ID) : Math.floor(Math.random() * 2 ** 31);
    puz = makePuzzle(seed);
    tiles = puz.nums.map((v, i) => ({ v, id: i }));
    history = []; sel = null; op = null; over = false; won = false;
    if (mode === 'daily') {
      const saved = dailyState(ID);
      if (saved) { history = saved.history; tiles = saved.tiles; over = saved.over; won = saved.won; }
    }
    render();
    if (over && mode === 'daily') setTimeout(() => end(false), 300);
  }

  function persist() { if (mode === 'daily') saveDailyState(ID, { tiles, history, over, won }); }

  function render() {
    targetEl.textContent = puz.target;
    tileWrap.replaceChildren(...tiles.map((t, i) => el('button', {
      class: 'numtile' + (sel === i ? ' sel' : '') + (t.v === puz.target ? ' hit' : '') + (t.v >= 100 ? ' big' : '') + (t.id === lastNew ? ' pop-in' : ''),
      onclick: () => pickTile(i),
    }, String(t.v))));
    for (const b of opWrap.children) b.classList.toggle('on', b.dataset.op === op);
    logEl.replaceChildren(...history.map(h => el('div', {}, h.text)));
  }

  function pickTile(i) {
    if (over) return;
    if (sel === null || op === null) { sel = sel === i ? null : i; op = null; sfx('tap'); render(); return; }
    if (i === sel) { sel = null; op = null; sfx('del'); render(); return; }
    const a = tiles[sel].v, b = tiles[i].v;
    const v = OPS[op](a, b);
    if (v == null) { toast('Only whole numbers!'); sfx('bad'); return; }
    if (v <= 0) { toast('No zero or negatives!'); sfx('bad'); return; }
    history.push({ tiles: tiles.map(t => ({ ...t })), text: `${a} ${op} ${b} = ${v}` });
    const keep = tiles.filter((_, k) => k !== sel && k !== i);
    tiles = [...keep, { v, id: Date.now() }];
    lastNew = tiles.at(-1).id;
    sel = tiles.length - 1; op = null;
    if (v === puz.target) { won = true; over = true; sel = null; }
    persist(); render();
    sfx(won ? 'win' : 'merge');
    if (won) {
      confetti();
      if (mode === 'daily') recordDaily(ID, true, Math.min(5, history.length));
      setTimeout(() => end(true), 500);
    }
  }
  function pickOp(o) { if (over || sel === null) { if (!over) toast('Pick a number first'); return; } op = op === o ? null : o; sfx('tap', 1.2); render(); }
  function undo() {
    if (over || !history.length) return;
    tiles = history.pop().tiles; sel = null; op = null; sfx('del'); persist(); render();
  }
  function giveUp() {
    if (over) return;
    if (!confirm('Give up and see a solution?')) return;
    over = true; won = false; persist(); sfx('lose');
    if (mode === 'daily') recordDaily(ID, false);
    end(true);
  }
  function shareText() {
    const EMO = { '+': '➕', '−': '➖', '×': '✖️', '÷': '➗' };
    const ops = history.map(h => EMO[h.text.split(' ')[1]] || '').join('');
    const head = `Target Smash ${mode === 'daily' ? '#' + dayNumber() : '♾️'} 🎯 ${puz.target}`;
    return won ? `${head}\n${ops} 💥 ${history.length} step${history.length > 1 ? 's' : ''}` : `${head}\n${ops || '🤔'} ❌`;
  }
  function end(fresh) {
    if (fresh && won) toast('🎯 Bullseye!');
    const top = el('div', { class: 'answer' });
    top.innerHTML = won ? `🎉 You hit <b>${puz.target}</b> in ${history.length} step${history.length > 1 ? 's' : ''}!`
      : `One way to make <b>${puz.target}</b>:<div class="steps">${puz.solution.map(s => `<div>${s}</div>`).join('')}</div>`;
    const btns = el('div', { class: 'btnrow' });
    top.append(shareCard(shareText()));
    btns.append(el('button', { class: 'bigbtn green', onclick: () => { closeModal(); setMode('practice'); } }, '♾️ New puzzle'));
    top.append(btns);
    if (mode === 'daily') showStats(top); else openModal(won ? 'Bullseye!' : 'Nice try!', top);
  }

  if (!store.get('seenhelp:' + ID)) { store.set('seenhelp:' + ID, 1); setTimeout(showHelp, 200); }
  setMode('daily');
  registerSW('../');
}
