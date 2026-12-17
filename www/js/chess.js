// Checkmate Daily: find the mating move (mate in 1 or mate in 2).
import { $, el, toast, openModal, closeModal, countdownEl, share, statsView, topbar, modeBar, dayNumber, dailyPick, infinitePick, dailyState, saveDailyState, recordDaily, store, registerSW, fastTaps, sfx, confetti, shareCard } from './core.js';
import { Chess } from './vendor/chess.js';
import { PUZZLES } from './data/chess-puzzles.js';

const ID = 'chess';
const MAX_MISSES = 3;
const FILES = 'abcdefgh';

/** After `move`, can the opponent be mated next move no matter what they reply? */
function forcesMateNext(game, move) {
  game.move(move);
  let ok = !game.isGameOver();
  if (ok) {
    for (const reply of game.moves()) {
      game.move(reply);
      const canMate = game.moves().some(m => m.endsWith('#'));
      game.undo();
      if (!canMate) { ok = false; break; }
    }
  }
  game.undo();
  return ok;
}

/** Defender picks the reply that leaves the fewest mating moves (and avoids giving away an easy one). */
function bestDefence(game) {
  let best = null, fewest = Infinity;
  for (const reply of game.moves()) {
    game.move(reply);
    const mates = game.moves().filter(m => m.endsWith('#')).length;
    game.undo();
    if (mates > 0 && mates < fewest) { fewest = mates; best = reply; }
  }
  return best;
}

export function start() {
  let mode = 'daily', puzzle, game, from = null, misses, stage, over, won, lastMove = null;
  let busy = false, gen = 0; // busy: an animation or the computer's reply is in progress
  let drag = null;           // { sq, x, y, moved } while a finger/mouse is down on a piece

  const showHelp = () => openModal('How to play', `<div class="howto">
    <p>Find the <b>checkmate</b>! Each puzzle says whose turn it is and whether it's a <b>mate in 1</b> or <b>mate in 2</b>.</p>
    <p>Tap a piece, then tap where it should go. In a mate in 2, the computer replies with its best defence, then you finish it off.</p>
    <p>You get <b>${MAX_MISSES} tries</b>. A new puzzle every day!</p></div>`);
  const showStats = (node) => {
    const box = el('div');
    if (node) box.append(node);
    box.append(statsView(ID, { buckets: [0, 1, 2], label: 'Wrong tries before solving' }));
    if (dailyState(ID)?.over) box.append(countdownEl());
    openModal('Statistics', box);
  };
  topbar({ title: 'Checkmate Daily', onHelp: showHelp, onStats: () => showStats() });

  const main = $('#game');
  const modeWrap = el('div');
  const info = el('div', { class: 'chess-info' });
  const boardEl = el('div', { class: 'chessboard' });
  const status = el('div', { class: 'lives' });
  const ctrl = el('div', { class: 'btnrow' }, el('button', { class: 'bigbtn', onclick: giveUp }, '🏳 Show answer'));
  main.append(modeWrap, info, boardEl, status, ctrl);
  fastTaps(modeWrap); fastTaps(ctrl);

  function setMode(m) {
    mode = m;
    modeWrap.replaceChildren(modeBar(mode, setMode));
    puzzle = mode === 'daily' ? dailyPick(PUZZLES, ID) : infinitePick(ID, PUZZLES, dailyPick(PUZZLES, ID));
    game = new Chess(puzzle.fen);
    gen++; busy = false; drag = null;
    from = null; misses = 0; stage = 0; over = false; won = false; lastMove = null;
    if (mode === 'daily') {
      const s = dailyState(ID);
      if (s) { misses = s.misses; over = s.over; won = s.won; if (s.fen) game.load(s.fen); stage = s.stage || 0; lastMove = s.lastMove || null; }
    }
    render();
    if (over && mode === 'daily') setTimeout(() => end(false), 300);
    // Page was closed while the computer was about to reply: reply now.
    else if (!over && game.turn() !== mySide()) computerReply(0);
  }
  function persist() {
    const lm = lastMove && { from: lastMove.from, to: lastMove.to };
    if (mode === 'daily') saveDailyState(ID, { misses, over, won, stage, fen: game.fen(), lastMove: lm });
  }
  const mySide = () => puzzle.fen.split(' ')[1];
  /** Run `fn` later, unless the player has switched puzzles in the meantime. */
  const later = (fn, ms) => { const g = gen; setTimeout(() => { if (g === gen) fn(); }, ms); };

  const flipped = () => puzzle.fen.split(' ')[1] === 'b';

  function render() {
    const side = puzzle.fen.split(' ')[1] === 'w' ? 'White' : 'Black';
    info.innerHTML = `<b>${side} to move</b> · Mate in ${puzzle.n}` + (stage === 1 && !over ? ' · Now finish it!' : '');
    boardEl.replaceChildren();
    const board = game.board();
    const targets = from ? game.moves({ square: from, verbose: true }).map(m => m.to) : [];
    for (let rr = 0; rr < 8; rr++) {
      for (let cc = 0; cc < 8; cc++) {
        const r = flipped() ? 7 - rr : rr, c = flipped() ? 7 - cc : cc;
        const sq = FILES[c] + (8 - r);
        const p = board[r][c];
        const cell = el('button', {
          class: 'sq ' + ((r + c) % 2 ? 'dark' : 'light') + (sq === from ? ' from' : '') + (targets.includes(sq) ? (p ? ' cap' : ' dot') : '')
            + (lastMove && (lastMove.from === sq || lastMove.to === sq) ? ' last' : '') + (lastMove && lastMove.to === sq ? ' land' : ''),
          'aria-label': sq + (p ? ` ${p.color === 'w' ? 'white' : 'black'} ${p.type}` : ''),
          'data-sq': sq,
        });
        if (p) cell.append(el('img', { src: `../img/pieces/${p.color}${p.type.toUpperCase()}.svg`, alt: '', draggable: 'false' }));
        if (cc === 0) cell.append(el('span', { class: 'rank' }, String(8 - r)));
        if (rr === 7) cell.append(el('span', { class: 'file' }, FILES[c]));
        boardEl.append(cell);
      }
    }
    status.innerHTML = over ? '' : 'Tries left: ' + '<i></i>'.repeat(MAX_MISSES - misses);
  }

  function tap(sq) {
    if (over || busy || game.turn() !== mySide()) return;
    const p = game.get(sq);
    if (from && from !== sq) {
      const options = game.moves({ square: from, verbose: true }).filter(m => m.to === sq);
      if (options.length) return tryMove(options);
    }
    from = p && p.color === mySide() && from !== sq ? sq : null;
    if (from) sfx('tap', .9);
    render();
  }

  // Tap-tap or drag-and-drop, with one set of pointer events (works for touch and mouse).
  const squareAt = (x, y) => document.elementFromPoint(x, y)?.closest('.sq')?.dataset.sq;
  boardEl.addEventListener('pointerdown', e => {
    const sq = e.target.closest('.sq')?.dataset.sq;
    if (!sq || e.button > 0) return;
    e.preventDefault();
    const p = game.get(sq);
    const isMine = p && p.color === mySide() && !busy && !over;
    if (!isMine) { tap(sq); return; }
    const wasSelected = from === sq;
    if (!wasSelected) { from = null; tap(sq); }
    drag = { sq, x: e.clientX, y: e.clientY, moved: false, ghost: null, wasSelected };
  });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      const img = boardEl.querySelector(`[data-sq="${drag.sq}"] img`);
      if (img) {
        const size = img.getBoundingClientRect().width;
        drag.ghost = el('img', { src: img.src, class: 'drag-ghost', style: `width:${size}px;height:${size}px` });
        document.body.append(drag.ghost);
        img.style.opacity = '.3';
      }
    }
    if (drag.ghost) drag.ghost.style.transform = `translate(${e.clientX - drag.ghost.width / 2}px, ${e.clientY - drag.ghost.height / 2}px)`;
  });
  const endDrag = e => {
    if (!drag) return;
    const d = drag; drag = null;
    d.ghost?.remove();
    if (!d.moved) { if (d.wasSelected) { from = null; render(); } return; } // tapping a selected piece again unselects it
    const to = e.type === 'pointerup' ? squareAt(e.clientX, e.clientY) : null;
    if (to && to !== d.sq) tap(to); else render();
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  // Keyboard users: Enter/Space on a square.
  boardEl.addEventListener('keydown', e => {
    const sq = e.target.closest('.sq')?.dataset.sq;
    if (sq && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(sq); }
  });

  function tryMove(options) {
    // For promotions, use whichever piece works (queen first).
    options.sort((a, b) => 'qrbn'.indexOf(a.promotion || 'q') - 'qrbn'.indexOf(b.promotion || 'q'));
    let good = null;
    for (const m of options) {
      if (stage === 0 && puzzle.n === 2 ? forcesMateNext(game, m.san) : m.san.endsWith('#')) { good = m; break; }
    }
    from = null;
    if (!good) {
      misses++;
      const shown = options[0];
      busy = true;
      const before = lastMove;
      game.move(shown.san); lastMove = shown; render();
      boardEl.classList.remove('shake'); void boardEl.offsetWidth; boardEl.classList.add('shake');
      toast(misses >= MAX_MISSES ? 'Out of tries!' : 'Not the winner. Try again!'); sfx('bad');
      later(() => {
        busy = false;
        game.undo(); lastMove = before;
        if (misses >= MAX_MISSES) { over = true; won = false; persist(); sfx('lose'); if (mode === 'daily') recordDaily(ID, false); end(true); }
        persist(); render();
      }, 700);
      return;
    }
    game.move(good.san); lastMove = good;
    if (game.isCheckmate()) {
      over = true; won = true; persist(); render();
      sfx('win'); confetti();
      if (mode === 'daily') recordDaily(ID, true, misses);
      later(() => end(true), 600);
      return;
    }
    // Mate in 2: computer defends.
    stage = 1; persist(); render(); sfx('good');
    computerReply(600);
  }

  function computerReply(ms) {
    busy = true;
    later(() => {
      const mv = game.move(bestDefence(game)); lastMove = mv;
      busy = false;
      toast('Good move! Now mate in 1.'); sfx('merge', .8);
      persist(); render();
    }, ms);
  }

  function giveUp() {
    if (over) return;
    if (busy || !confirm(mode === 'daily' ? 'Show the answer? This counts as a loss for today.' : 'Show the answer?')) return;
    over = true; won = false; persist(); sfx('lose');
    if (mode === 'daily') recordDaily(ID, false);
    end(true);
  }

  function shareText() {
    // 🟥 = wrong try, 🟩 = checkmate, ⬜ = tries left over.
    const cells = won ? '🟥'.repeat(misses) + '🟩' + '⬜'.repeat(MAX_MISSES - misses - 1) : '🟥'.repeat(Math.max(misses, 1)) + '⬜'.repeat(Math.max(0, MAX_MISSES - Math.max(misses, 1)));
    return `Checkmate Daily ${mode === 'daily' ? '#' + dayNumber() : '♾️'} ♞ Mate in ${puzzle.n}\n${cells}${won ? ' ♛' : ''}`;
  }
  function end(fresh) {
    if (fresh && won) toast('♛ Checkmate!');
    const top = el('div', { class: 'answer', html: won ? `🎉 Checkmate${misses ? ` after ${misses} wrong tr${misses === 1 ? 'y' : 'ies'}` : ' first try!'}` : `The winning move: <b>${puzzle.sol}</b>` });
    const btns = el('div', { class: 'btnrow' });
    top.append(shareCard(shareText()));
    btns.append(el('button', { class: 'bigbtn green', onclick: () => { closeModal(); setMode('practice'); } }, '♾️ Another'));
    top.append(btns);
    if (mode === 'daily') showStats(top); else openModal(won ? 'Checkmate!' : 'Nice try!', top);
  }

  if (!store.get('seenhelp:' + ID)) { store.set('seenhelp:' + ID, 1); setTimeout(showHelp, 200); }
  setMode('daily');
  registerSW('../');
}
