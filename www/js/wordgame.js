// Shared engine for the Larp Net letter-guessing games (Five Alive, Lucky Seven, Cinco Loco).
import {
  $, el, toast, openModal, closeModal, countdownEl, share, statsView, topbar, modeBar,
  dayNumber, dailyPick, infinitePick, fastTaps, sfx, confetti, shareCard, dailyState, saveDailyState, recordDaily, store, registerSW,
} from './core.js';

const KEYS_EN = ['qwertyuiop', 'asdfghjkl', '+zxcvbnm-'];
const KEYS_ES = ['qwertyuiop', 'asdfghjklñ', '+zxcvbnm-'];

// Strip accents but keep ñ.
export const normalize = s => s.toLowerCase().normalize('NFD').replace(/n\u0303/g, 'ñ').replace(/[\u0300-\u036f]/g, '').normalize('NFC');

/** Score a guess: 2 = right spot, 1 = in word elsewhere, 0 = not in word. Handles repeated letters. */
export function score(guess, answer) {
  const res = Array(guess.length).fill(0);
  const left = {};
  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) res[i] = 2;
    else left[answer[i]] = (left[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < guess.length; i++) {
    if (res[i] === 0 && left[guess[i]] > 0) { res[i] = 1; left[guess[i]]--; }
  }
  return res;
}

const CLS = ['miss', 'near', 'hit'];
const EMOJI = ['⬛', '🟧', '🟦']; // miss, near (orange), hit (blue)

export function startWordGame(cfg) {
  const { id, name, len, tries, answers, valid, lang = 'en' } = cfg;
  const t = lang === 'es' ? {
    notWord: 'No está en la lista', short: 'Faltan letras', win: ['¡Genio!', '¡Increíble!', '¡Excelente!', '¡Muy bien!', '¡Bien!', '¡Uf, justo!', '¡Por poco!'],
    lose: 'La palabra era', enter: 'ENVIAR', next: 'Otra palabra', stats: 'Estadísticas', dist: 'Intentos', share: 'Compartir',
    help: 'Cómo jugar', practice: 'Infinito: palabras sin fin, no cuenta para tu racha.',
  } : {
    notWord: 'Not in word list', short: 'Not enough letters', win: ['Genius!', 'Amazing!', 'Awesome!', 'Great!', 'Nice!', 'Phew!', 'Clutch!'],
    lose: 'The word was', enter: 'ENTER', next: 'New word', stats: 'Statistics', dist: 'Guess distribution', share: 'Share',
    help: 'How to play', practice: 'Infinite: endless words, doesn’t affect your streak.',
  };
  const validSet = new Set(valid);
  for (const a of answers) validSet.add(a);

  let mode = 'daily', answer, guesses, current, over, busy = false;
  const keyEls = {};

  const showHelp = () => openModal(t.help, helpHTML(cfg));
  const showStats = (extra) => {
    const box = el('div');
    box.append(statsView(id, { buckets: [...Array(tries)].map((_, i) => i + 1), current: extra?.current, label: t.dist }));
    if (extra?.node) box.prepend(extra.node);
    const dailyDone = dailyState(id)?.over;
    if (dailyDone) box.append(countdownEl());
    openModal(t.stats, box);
  };

  topbar({ title: name, onHelp: showHelp, onStats: () => showStats() });
  const main = $('#game');
  const modeWrap = el('div');
  const note = el('p', { class: 'subtle' });
  const board = el('div', { class: 'board', style: `--ts: min(${len >= 7 ? 48 : 60}px, calc((100vw - 40px) / ${len} - 6px), calc((100vh - 370px) / ${tries} - 6px)); --ts: min(${len >= 7 ? 48 : 60}px, calc((100vw - 40px) / ${len} - 6px), calc((100dvh - 370px) / ${tries} - 6px))` });
  // Tiles also shrink with screen height so the whole board and keyboard fit on a phone without scrolling.
  const kb = el('div', { class: 'keyboard' });
  main.append(modeWrap, note, board, kb);
  fastTaps(main);

  // Keyboard
  for (const row of (lang === 'es' ? KEYS_ES : KEYS_EN)) {
    const r = el('div', { class: 'krow' });
    for (const ch of row) {
      const label = ch === '+' ? t.enter : ch === '-' ? '⌫' : ch;
      const k = el('button', { class: 'key' + (ch === '+' || ch === '-' ? ' wide' : ''), 'aria-label': ch === '-' ? 'Backspace' : label, onclick: () => press(ch === '+' ? 'Enter' : ch === '-' ? 'Backspace' : ch) }, label);
      if (ch !== '+' && ch !== '-') keyEls[ch] = k;
      r.append(k);
    }
    kb.append(r);
  }
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.overlay')) return;
    if (e.key === 'Enter' || e.key === 'Backspace') { e.preventDefault(); press(e.key); return; }
    const ch = normalize(e.key);
    if (ch.length === 1 && keyEls[ch]) press(ch);
  });

  function setMode(m) {
    mode = m;
    modeWrap.replaceChildren(modeBar(mode, setMode));
    note.textContent = mode === 'practice' ? t.practice : `#${dayNumber()}`;
    if (mode === 'daily') {
      answer = dailyPick(answers, id);
      const saved = dailyState(id);
      guesses = saved?.guesses || [];
      over = !!saved?.over;
    } else {
      const saved = store.get('practice:' + id);
      if (saved && !saved.over) { answer = saved.answer; guesses = saved.guesses; }
      else { answer = infinitePick(id, answers, dailyPick(answers, id)); guesses = []; }
      over = false;
    }
    current = '';
    render();
    if (over && mode === 'daily') setTimeout(() => endScreen(guesses.at(-1) === answer, false), 300);
  }

  function persist() {
    if (mode === 'daily') saveDailyState(id, { guesses, over });
    else store.set('practice:' + id, { answer, guesses, over });
  }

  function render() {
    board.replaceChildren();
    const status = {};
    for (let r = 0; r < tries; r++) {
      const row = el('div', { class: 'row', style: `grid-template-columns: repeat(${len}, auto)` });
      const g = guesses[r];
      const sc = g ? score(g, answer) : null;
      for (let c = 0; c < len; c++) {
        const ch = g ? g[c] : r === guesses.length ? current[c] || '' : '';
        const tile = el('div', { class: 'tile' + (ch ? ' filled' : '') + (sc ? ' ' + CLS[sc[c]] : '') }, ch);
        row.append(tile);
        if (sc) status[ch] = Math.max(status[ch] ?? -1, sc[c]);
      }
      board.append(row);
    }
    for (const [ch, k] of Object.entries(keyEls)) k.className = 'key' + (status[ch] != null ? ' ' + CLS[status[ch]] : '');
  }

  function press(key) {
    if (over || busy) return;
    if (key === 'Backspace') { if (current) sfx('del'); current = current.slice(0, -1); render(); return; }
    if (key === 'Enter') { submit(); return; }
    if (current.length < len) { current += key; sfx('type', 1 + current.length * .04); render(); }
  }

  function shakeRow(msg) {
    toast(msg); sfx('bad');
    const row = board.children[guesses.length];
    row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
  }

  function submit() {
    if (current.length < len) return shakeRow(t.short);
    if (!validSet.has(current)) return shakeRow(t.notWord);
    const g = current;
    guesses.push(g); current = '';
    const win = g === answer;
    over = win || guesses.length >= tries;
    persist();
    // Flip animation on the new row, then re-render with colours.
    busy = true;
    render();
    const row = board.children[guesses.length - 1];
    [...row.children].forEach((tile, i) => {
      const cls = tile.className; tile.className = 'tile filled';
      setTimeout(() => { tile.className = cls + ' flip'; sfx(cls.includes('hit') ? 'hit' : cls.includes('near') ? 'near' : 'miss', 1 + i * .05); }, i * 180);
    });
    setTimeout(() => {
      busy = false;
      if (win) { row.classList.add('win'); sfx('win'); confetti(); } else if (over) sfx('lose');
      if (over) {
        if (mode === 'daily') recordDaily(id, win, win ? guesses.length : null);
        setTimeout(() => endScreen(win, true), win ? 900 : 400);
      }
    }, len * 180 + 350);
  }

  function shareText() {
    const head = `${name} ${mode === 'daily' ? '#' + dayNumber() : '♾️'} ${guesses.at(-1) === answer ? guesses.length : 'X'}/${tries}`;
    return head + '\n' + guesses.map(g => score(g, answer).map(s => EMOJI[s]).join('')).join('\n');
  }

  function endScreen(win, fresh) {
    if (fresh && win) toast(t.win[Math.min(guesses.length - 1, t.win.length - 1)], 1400);
    const top = el('div');
    top.append(el('div', { class: 'answer', html: `${win ? '🎉' : t.lose} <b>${answer}</b>` }));
    const btns = el('div', { class: 'btnrow' });
    top.append(shareCard(shareText()));
    btns.append(el('button', { class: 'bigbtn green', onclick: () => { closeModal(); store.remove('practice:' + id); setMode('practice'); } }, '♾️ ' + t.next));
    top.append(btns);
    if (mode === 'daily') showStats({ node: top, current: win ? guesses.length : null });
    else openModal(win ? t.win[Math.min(guesses.length - 1, 6)] : '😵', top);
  }

  if (!store.get('seenhelp:' + id)) { store.set('seenhelp:' + id, 1); setTimeout(showHelp, 200); }
  setMode('daily');
  registerSW('../');
}

function helpHTML({ len, tries, lang, example }) {
  const tile = (ch, cls = '') => `<div class="tile ${cls}">${ch}</div>`;
  const ex = (word, idx, cls) => `<div class="ex">${[...word].map((c, i) => tile(c, i === idx ? cls : '')).join('')}</div>`;
  const [a, b, c] = example;
  if (lang === 'es') return `<div class="howto">
    <p>Adivina la palabra de <b>${len} letras</b> en <b>${tries} intentos</b>. Los acentos no importan.</p>
    <p>Después de cada intento, las fichas cambian de color:</p>
    ${ex(a, 0, 'hit')}<p><b style="color:var(--hit)">Azul</b>: ¡correcta! La letra está en el lugar correcto.</p>
    ${ex(b, 2, 'near')}<p><b style="color:var(--near)">Naranja</b>: casi. La letra está en la palabra, pero en otro lugar.</p>
    ${ex(c, 3, 'miss')}<p><b>Gris</b>: la letra no está en la palabra.</p>
    <p>¡Hay una palabra diaria nueva cada día, y palabras sin fin en modo Infinito!</p></div>`;
  return `<div class="howto">
    <p>Guess the hidden <b>${len}-letter word</b> in <b>${tries} tries</b>.</p>
    <p>After each guess, the tiles change colour:</p>
    ${ex(a, 0, 'hit')}<p><b style="color:var(--hit)">Blue</b>: right letter, right spot!</p>
    ${ex(b, 2, 'near')}<p><b style="color:var(--near)">Orange</b>: almost! In the word, but in the wrong spot.</p>
    ${ex(c, 3, 'miss')}<p><b>Grey</b>: not in the word.</p>
    <p>A new daily word drops every day at midnight, plus endless words in Infinite mode!</p></div>`;
}
