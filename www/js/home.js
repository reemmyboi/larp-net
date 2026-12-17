import { GAMES } from './games.js';
import { el, liveStreak, dailyState, dayNumber, registerSW, settingsButtons } from './core.js';

const SECTIONS = { words: '🔤 Word Games', brain: '🧠 Brain Teasers' };

function miniTiles(word) {
  const box = el('div', { class: 'mini' });
  [...word].forEach((ch, i) => box.append(el('b', { class: i % 3 === 0 ? 'h' : i % 3 === 1 ? 'n' : '' }, ch)));
  return box;
}

function card(g) {
  const done = dailyState(g.id)?.over;
  const streak = liveStreak(g.id);
  return el('a', { class: 'card', href: g.href, style: `--c:${g.color}` },
    g.ribbon ? el('div', { class: 'ribbon' }, g.ribbon) : null,
    el('div', { class: 'art' }, g.icon ? el('span', {}, g.icon) : miniTiles(g.mini)),
    el('div', { class: 'body' },
      el('h3', {}, g.name),
      el('p', {}, g.blurb),
      el('div', { class: 'meta' },
        el('span', { class: 'chip' + (done ? ' done' : '') }, done ? '✓ Done today' : streak ? `🔥 ${streak} day streak` : '★ New puzzle'),
        el('span', { class: 'play' }, 'PLAY ▶'))));
}

const main = document.getElementById('sections');
for (const [key, title] of Object.entries(SECTIONS)) {
  const games = GAMES.filter(g => g.section === key);
  if (!games.length) continue;
  main.append(el('h2', { class: 'section-title' }, title), el('div', { class: 'grid' }, ...games.map(card)));
}
const left = GAMES.filter(g => !dailyState(g.id)?.over).length;
document.getElementById('banner').textContent = left
  ? `Daily #${dayNumber()} · ${left} puzzle${left > 1 ? 's' : ''} left today!`
  : `Daily #${dayNumber()} · All done! Come back tomorrow ⭐`;
document.querySelector('.topbar .iconbtns').prepend(...settingsButtons());
registerSW('');
