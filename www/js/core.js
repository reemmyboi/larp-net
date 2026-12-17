// Larp Net core: storage, daily seeds, stats, toasts, modals, sharing.
// Everything is saved on this device only (localStorage). No accounts, no server.

const PREFIX = 'larpnet:';
export const SITE_NAME = 'Larp Net';
// Day 1 of Larp Net daily puzzles.
const EPOCH = new Date(2026, 11, 1); // 1 Dec 2026, local time

export const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
  },
  remove(key) { try { localStorage.removeItem(PREFIX + key); } catch {} },
};

/** Puzzle number for today (local time). Everyone on the same date gets the same puzzle. */
export function dayNumber(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((d - EPOCH) / 86400000) + 1;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Seed unique to a game and a day. */
export function dailySeed(gameId, day = dayNumber()) { return hashString(gameId + ':' + day); }

/** Pick today's item from a list so each item comes up once per cycle. */
export function dailyPick(list, gameId, day = dayNumber()) {
  const n = list.length;
  const cycle = Math.floor((day - 1) / n);
  const idx = ((day - 1) % n + n) % n;
  // Shuffle order changes each cycle so repeats don't line up.
  const r = rng(hashString(gameId + ':cycle:' + cycle));
  const order = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return list[order[idx]];
}

// ---------- Stats ----------
export function getStats(gameId) {
  return store.get('stats:' + gameId, { played: 0, wins: 0, streak: 0, maxStreak: 0, dist: {}, lastDay: 0, lastWinDay: 0 });
}

/** Record a finished daily puzzle. `score` is a bucket for the distribution (e.g. guesses used). */
export function recordDaily(gameId, win, score) {
  const s = getStats(gameId);
  const day = dayNumber();
  if (s.lastDay === day) return s; // already counted today
  s.played++;
  s.lastDay = day;
  if (win) {
    s.wins++;
    s.streak = s.lastWinDay === day - 1 ? s.streak + 1 : 1;
    s.lastWinDay = day;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
    if (score != null) s.dist[score] = (s.dist[score] || 0) + 1;
  } else {
    s.streak = 0;
    s.dist.X = (s.dist.X || 0) + 1;
  }
  store.set('stats:' + gameId, s);
  return s;
}

/** Streak shown to the player: drops to 0 if they missed a day. */
export function liveStreak(gameId) {
  const s = getStats(gameId);
  const day = dayNumber();
  return s.lastWinDay >= day - 1 ? s.streak : 0;
}

export function dailyState(gameId, day = dayNumber()) { return store.get(`daily:${gameId}:${day}`, null); }
export function saveDailyState(gameId, state, day = dayNumber()) { store.set(`daily:${gameId}:${day}`, state); }

// ---------- UI helpers ----------
export function $(sel, root = document) { return root.querySelector(sel); }
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
}

let toastTimer;
export function toast(msg, ms = 1600) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = el('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}

export function closeModal() { document.querySelectorAll('.overlay').forEach(o => o.remove()); }
export function openModal(title, content) {
  closeModal();
  const box = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    el('button', { class: 'x', 'aria-label': 'Close', onclick: closeModal }, '×'),
    el('h2', {}, title));
  if (typeof content === 'string') box.insertAdjacentHTML('beforeend', content); else box.append(content);
  const ov = el('div', { class: 'overlay', onclick: e => { if (e.target === ov) closeModal(); } }, box);
  document.body.append(ov);
  return box;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

export function countdownEl() {
  const box = el('div', { class: 'countdown' }, 'Next daily puzzle in', el('b', {}, ''));
  const tick = () => {
    if (!box.isConnected) return;
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const s = Math.max(0, Math.floor((next - now) / 1000));
    const pad = n => String(n).padStart(2, '0');
    box.querySelector('b').textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
    setTimeout(tick, 1000);
  };
  setTimeout(tick, 0);
  return box;
}

export async function share(text) {
  const url = location.origin + location.pathname;
  const full = text + '\n' + url;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ text: full }); return; }
  } catch { /* user cancelled */ return; }
  try { await navigator.clipboard.writeText(full); toast('Copied to clipboard!'); }
  catch { toast('Could not copy'); }
}

/** Stats panel: played / win % / streak / best + a distribution chart. */
export function statsView(gameId, { buckets = [], current = null, label = 'Guess distribution' } = {}) {
  const s = getStats(gameId);
  const pct = s.played ? Math.round((s.wins / s.played) * 100) : 0;
  const wrap = el('div');
  wrap.innerHTML = `<div class="stats">
    <div><b>${s.played}</b><span>Played</span></div>
    <div><b>${pct}</b><span>Win %</span></div>
    <div><b>${liveStreak(gameId)}</b><span>Streak 🔥</span></div>
    <div><b>${s.maxStreak}</b><span>Best</span></div></div>`;
  if (buckets.length) {
    const max = Math.max(1, ...buckets.map(b => s.dist[b] || 0));
    const dist = el('div', { class: 'dist' }, el('div', { style: 'font-weight:900' }, label));
    for (const b of buckets) {
      const n = s.dist[b] || 0;
      const bar = el('i', { class: String(b) === String(current) ? 'cur' : '', style: `width:${Math.max(8, (n / max) * 100)}%` }, String(n));
      dist.append(el('div', {}, el('span', { class: 'b' }, String(b)), bar));
    }
    wrap.append(dist);
  }
  return wrap;
}

/** Fill in the standard top bar on a game page. */
export function topbar({ title, onHelp, onStats }) {
  const bar = el('header', { class: 'topbar' },
    el('a', { class: 'logo', href: '../index.html', 'aria-label': 'Larp Net home', html: 'LARP<span>NET</span>' }),
    el('div', { class: 'title' }, title),
    el('div', { class: 'iconbtns' },
      ...settingsButtons(),
      onHelp ? el('button', { class: 'iconbtn', 'aria-label': 'How to play', onclick: onHelp }, '?') : null,
      onStats ? el('button', { class: 'iconbtn', 'aria-label': 'Stats', onclick: onStats }, '📊') : null));
  document.body.prepend(bar);
  return bar;
}

/** Daily / Infinite switch. (Internally the endless mode is still called 'practice'.) */
export function modeBar(mode, onChange) {
  const bar = el('div', { class: 'modebar', role: 'tablist' });
  for (const [m, label] of [['daily', '📅 Daily'], ['practice', '♾️ Infinite']]) {
    bar.append(el('button', { class: m === mode ? 'on' : '', role: 'tab', 'aria-selected': String(m === mode), onclick: () => onChange(m) }, label));
  }
  return bar;
}

export function registerSW(prefix = '') {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register(prefix + 'sw.js').catch(() => {});
  }
}

/** Fisher–Yates shuffle with a given random function (same result on every browser). */
export function shuffle(arr, r = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * Infinite mode: next item from `list` with no repeats until every item has been seen.
 * Remembers a shuffled order on this device and reshuffles when it runs out.
 * `avoid` (optional) is skipped if possible, e.g. today's daily puzzle.
 */
export function infinitePick(gameId, list, avoid = null) {
  const key = 'pool:' + gameId;
  let pool = store.get(key);
  if (!pool || pool.n !== list.length || pool.i >= pool.order.length) {
    pool = { n: list.length, i: 0, order: shuffle([...list.keys()]) };
  }
  let idx = pool.order[pool.i++];
  if (list[idx] === avoid && pool.i < pool.order.length) idx = pool.order[pool.i++];
  store.set(key, pool);
  return list[idx];
}

/**
 * Make on-screen buttons inside `root` respond instantly to taps and never trigger
 * iOS double-tap zoom (e.g. hammering the ⌫ key). Mouse and keyboard still use normal clicks.
 */
export function fastTaps(root) {
  root.addEventListener('touchend', e => {
    if (e.touches.length || e.changedTouches.length !== 1) return; // leave pinch gestures alone
    const btn = e.target.closest('button');
    if (!btn || !root.contains(btn)) return;
    const t = e.changedTouches[0];
    const r = btn.getBoundingClientRect();
    e.preventDefault(); // stops the zoom and the delayed synthetic click
    // Only count it as a press if the finger lifted on the button (not a scroll/slide away).
    if (t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) btn.click();
  }, { passive: false });
}

// ---------- Theme (dark / light) ----------
export function getTheme() { return store.get('theme', 'dark'); }
export function setTheme(t) {
  store.set('theme', t);
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#ff5fa2' : '#2a1470');
}
setTheme(getTheme());

// ---------- Sound effects (made on the fly with Web Audio: no sound files to download) ----------
let audioCtx = null;
export const isMuted = () => store.get('muted', false);
export function setMuted(m) { store.set('muted', m); }
const SFX = {
  tap:   [[660, 0, .04, 'square', .05]],
  type:  [[520, 0, .05, 'triangle', .08]],
  del:   [[330, 0, .05, 'triangle', .07]],
  flip:  [[440, 0, .06, 'triangle', .06]],
  hit:   [[880, 0, .08, 'triangle', .08]],
  near:  [[660, 0, .08, 'triangle', .07]],
  miss:  [[220, 0, .08, 'triangle', .06]],
  good:  [[523, 0, .09, 'square', .06], [784, .08, .14, 'square', .06]],
  bad:   [[180, 0, .12, 'sawtooth', .05], [140, .1, .16, 'sawtooth', .05]],
  win:   [[523, 0, .1, 'square', .06], [659, .1, .1, 'square', .06], [784, .2, .1, 'square', .06], [1047, .3, .3, 'square', .07]],
  lose:  [[392, 0, .15, 'triangle', .07], [330, .15, .15, 'triangle', .07], [262, .3, .35, 'triangle', .07]],
  merge: [[392, 0, .06, 'square', .05], [587, .05, .1, 'square', .05]],
};
export function sfx(name, pitch = 1) {
  if (isMuted() || !SFX[name]) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    for (const [freq, start, dur, type, vol] of SFX[name]) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type; o.frequency.value = freq * pitch;
      g.gain.setValueAtTime(0, now + start);
      g.gain.linearRampToValueAtTime(vol, now + start + .01);
      g.gain.exponentialRampToValueAtTime(.0001, now + start + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(now + start); o.stop(now + start + dur + .02);
    }
  } catch { /* audio not available */ }
}

// ---------- Confetti ----------
export function confetti(count = 90) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#ffd23f', '#ff3c8e', '#16c7e8', '#8be000', '#ff8a00', '#8a4dff'];
  const box = el('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < count; i++) {
    const p = el('i');
    const dx = (Math.random() - .5) * 120;
    p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};` +
      `--dx:${dx}vw;--r:${Math.random() * 900 - 450}deg;animation-delay:${Math.random() * .3}s;` +
      `animation-duration:${1.6 + Math.random() * 1.2}s;width:${6 + Math.random() * 8}px;height:${8 + Math.random() * 10}px;` +
      (i % 3 === 0 ? 'border-radius:50%;' : '');
    box.append(p);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3400);
}

/** Sound + theme buttons for the top bar. */
export function settingsButtons() {
  const snd = el('button', { class: 'iconbtn', 'aria-label': 'Sound on or off' });
  const thm = el('button', { class: 'iconbtn', 'aria-label': 'Dark or light theme' });
  const paint = () => {
    snd.textContent = isMuted() ? '🔇' : '🔊';
    thm.textContent = getTheme() === 'light' ? '🌙' : '☀️';
  };
  snd.onclick = () => { setMuted(!isMuted()); paint(); sfx('tap'); toast(isMuted() ? 'Sound off' : 'Sound on'); };
  thm.onclick = () => { setTheme(getTheme() === 'light' ? 'dark' : 'light'); paint(); sfx('tap'); };
  paint();
  return [snd, thm];
}

/**
 * Share card for the end screen: shows exactly what will be shared (an emoji grid)
 * with a Share / Copy button. Works on phones (share sheet) and computers (clipboard).
 */
export function shareCard(text) {
  const pre = el('pre', { class: 'share-preview' }, text);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text + '\n' + location.origin + location.pathname); toast('Copied! Paste it to your friends 📋'); sfx('good'); }
    catch {
      // Clipboard blocked: select the text so it can be copied by hand.
      const r = document.createRange(); r.selectNodeContents(pre);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      toast('Press and hold to copy');
    }
  };
  const btns = el('div', { class: 'btnrow' },
    navigator.share && matchMedia('(pointer: coarse)').matches
      ? el('button', { class: 'bigbtn', onclick: () => share(text) }, '📤 Share') : null,
    el('button', { class: 'bigbtn' + (navigator.share && matchMedia('(pointer: coarse)').matches ? ' alt' : ''), onclick: copy }, '📋 Copy result'));
  return el('div', { class: 'share-card' }, pre, btns);
}
