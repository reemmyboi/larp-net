// Quad Squad: sort 16 words into 4 secret groups of 4.
import { $, el, toast, openModal, closeModal, countdownEl, share, statsView, topbar, modeBar, dayNumber, dailyPick, infinitePick, dailySeed, rng, shuffle, dailyState, saveDailyState, recordDaily, store, registerSW, fastTaps, sfx, confetti, shareCard } from './core.js';
import { PUZZLES } from './data/groups.js';

const ID = 'groups';
const COLORS = ['#ffd23f', '#16c7e8', '#ff3c8e', '#8a4dff'];
const EMOJI = ['🟨', '🟦', '🟥', '🟪'];
const MAX_MISTAKES = 4;

const parse = p => p.map((g, level) => {
  const [name, words] = g.split(/:\s*/);
  return { name, level, words: words.split(',').map(w => w.trim()) };
});

export function start() {
  let mode = 'daily', groups, order, picked, solved, mistakes, tries, over;

  const showHelp = () => openModal('How to play', `<div class="howto">
    <p>Find <b>four groups of four</b> words that share something in common.</p>
    <p>Tap four words and hit <b>Submit</b>. Groups go from 🟨 easy to 🟪 tricky. Watch out for words that seem to fit more than one group!</p>
    <p>You can make <b>${MAX_MISTAKES} mistakes</b>.</p></div>`);
  const showStats = (node) => {
    const box = el('div');
    if (node) box.append(node);
    box.append(statsView(ID, { buckets: [0, 1, 2, 3], label: 'Mistakes made' }));
    if (dailyState(ID)?.over) box.append(countdownEl());
    openModal('Statistics', box);
  };
  topbar({ title: 'Quad Squad', onHelp: showHelp, onStats: () => showStats() });

  const main = $('#game');
  const modeWrap = el('div');
  const solvedEl = el('div', { class: 'solved-groups' });
  const gridEl = el('div', { class: 'word-grid' });
  const lives = el('div', { class: 'lives' });
  const ctrl = el('div', { class: 'btnrow' },
    el('button', { class: 'bigbtn alt', onclick: () => { order = shuffle(order); render(); } }, '🔀 Shuffle'),
    el('button', { class: 'bigbtn alt', onclick: () => { picked = []; render(); } }, 'Clear'),
    el('button', { class: 'bigbtn green', onclick: submit }, 'Submit'));
  main.append(modeWrap, el('p', { class: 'subtle' }, 'Make four groups of four!'), solvedEl, gridEl, lives, ctrl);
  fastTaps(main);

  function setMode(m) {
    mode = m;
    modeWrap.replaceChildren(modeBar(mode, setMode));
    const raw = mode === 'daily' ? dailyPick(PUZZLES, ID) : infinitePick(ID, PUZZLES, dailyPick(PUZZLES, ID));
    groups = parse(raw);
    const r = rng(mode === 'daily' ? dailySeed(ID) : Math.random() * 2 ** 31);
    order = shuffle(groups.flatMap(g => g.words), r);
    picked = []; solved = []; mistakes = 0; tries = []; over = false;
    if (mode === 'daily') {
      const s = dailyState(ID);
      if (s) ({ solved, mistakes, tries, over } = s);
      order = order.filter(w => !solved.some(l => groups[l].words.includes(w)));
    }
    render();
    if (over && mode === 'daily') setTimeout(() => end(false), 300);
  }
  function persist() { if (mode === 'daily') saveDailyState(ID, { solved, mistakes, tries, over }); }

  function render() {
    solvedEl.replaceChildren(...solved.map(l => el('div', { class: 'group-bar', style: `background:${COLORS[l]}` },
      el('b', {}, groups[l].name), el('span', {}, groups[l].words.join(', ')))));
    gridEl.replaceChildren(...order.map(w => el('button', {
      class: 'word' + (picked.includes(w) ? ' on' : '') + (w.length > 8 ? ' long' : ''),
      onclick: () => toggle(w),
    }, w)));
    lives.innerHTML = 'Mistakes left: ' + '●'.repeat(MAX_MISTAKES - mistakes).split('').map(() => '<i></i>').join('');
  }

  function toggle(w) {
    if (over) return;
    if (picked.includes(w)) { picked = picked.filter(x => x !== w); sfx('del'); }
    else if (picked.length < 4) { picked.push(w); sfx('type', 1 + picked.length * .08); }
    render();
  }

  function submit() {
    if (over) return;
    if (picked.length !== 4) return toast('Pick 4 words');
    const key = [...picked].sort().join('|');
    if (tries.some(t => [...t].sort().join('|') === key)) return toast('Already tried that one!');
    const levels = picked.map(w => groups.find(g => g.words.includes(w)).level);
    tries.push([...picked]);
    const hit = levels.every(l => l === levels[0]);
    if (hit) {
      solved.push(levels[0]);
      if (solved.length < 4) sfx('good');
      order = order.filter(w => !picked.includes(w));
      picked = [];
      if (solved.length === 4) finish(true);
    } else {
      mistakes++;
      const counts = {};
      levels.forEach(l => (counts[l] = (counts[l] || 0) + 1));
      toast(Math.max(...Object.values(counts)) === 3 ? 'One away!' : 'Not quite'); sfx('bad');
      gridEl.classList.remove('shake'); void gridEl.offsetWidth; gridEl.classList.add('shake');
      if (mistakes >= MAX_MISTAKES) {
        // Reveal the rest.
        for (const g of groups) if (!solved.includes(g.level)) solved.push(g.level);
        order = []; picked = [];
        finish(false);
      }
    }
    persist(); render();
  }

  function finish(win) {
    over = true;
    persist();
    if (mode === 'daily') recordDaily(ID, win, win ? mistakes : null);
    if (win) { sfx('win'); confetti(); } else sfx('lose');
    setTimeout(() => end(true, win), 700);
  }

  function shareText() {
    const rows = tries.map(t => t.map(w => EMOJI[groups.find(g => g.words.includes(w)).level]).join(''));
    return `Quad Squad ${mode === 'daily' ? '#' + dayNumber() : '♾️'} ${mistakes < MAX_MISTAKES ? '✅' : '❌'}\n` + rows.join('\n');
  }

  function end(fresh, win = mistakes < MAX_MISTAKES) {
    if (fresh) toast(win ? (mistakes === 0 ? 'Flawless! 🏆' : 'Nice squad! 🎉') : 'So close!');
    const top = el('div', { class: 'answer', html: win ? `🎉 Solved with <b>${mistakes}</b> mistake${mistakes === 1 ? '' : 's'}` : 'Out of mistakes. Better luck tomorrow!' });
    const btns = el('div', { class: 'btnrow' });
    top.append(shareCard(shareText()));
    btns.append(el('button', { class: 'bigbtn green', onclick: () => { closeModal(); setMode('practice'); } }, '♾️ Another'));
    top.append(btns);
    if (mode === 'daily') showStats(top); else openModal(win ? 'Squad complete!' : 'Game over', top);
  }

  if (!store.get('seenhelp:' + ID)) { store.set('seenhelp:' + ID, 1); setTimeout(showHelp, 200); }
  setMode('daily');
  registerSW('../');
}
