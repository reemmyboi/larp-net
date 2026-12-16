// Checkmate Daily: find the mating move (mate in 1 or mate in 2).
import { $, el, toast, openModal, closeModal, countdownEl, share, statsView, topbar, modeBar, dayNumber, dailyPick, dailyState, saveDailyState, recordDaily, store, registerSW } from './core.js';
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

  function setMode(m) {
    mode = m;
    modeWrap.replaceChildren(modeBar(mode, setMode));
    puzzle = mode === 'daily' ? dailyPick(PUZZLES, ID) : PUZZLES[Math.floor(Math.random() * PUZZLES.length)];
    game = new Chess(puzzle.fen);
    from = null; misses = 0; stage = 0; over = false; won = false; lastMove = null;
    if (mode === 'daily') {
      const s = dailyState(ID);
      if (s) { misses = s.misses; over = s.over; won = s.won; if (s.fen) game.load(s.fen); stage = s.stage || 0; lastMove = s.lastMove || null; }
    }
    render();
    if (over && mode === 'daily') setTimeout(() => end(false), 300);
  }
  function persist() { if (mode === 'daily') saveDailyState(ID, { misses, over, won, stage, fen: game.fen(), lastMove }); }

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
            + (lastMove && (lastMove.from === sq || lastMove.to === sq) ? ' last' : ''),
          'aria-label': sq + (p ? ` ${p.color === 'w' ? 'white' : 'black'} ${p.type}` : ''),
          onclick: () => tap(sq),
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
    if (over) return;
    const p = game.get(sq);
    if (from && from !== sq) {
      const options = game.moves({ square: from, verbose: true }).filter(m => m.to === sq);
      if (options.length) return tryMove(options);
    }
    from = p && p.color === game.turn() && from !== sq ? sq : null;
    render();
  }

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
      game.move(shown.san); lastMove = shown; render();
      boardEl.classList.remove('shake'); void boardEl.offsetWidth; boardEl.classList.add('shake');
      toast(misses >= MAX_MISSES ? 'Out of tries!' : 'Not the winner. Try again!');
      setTimeout(() => {
        game.undo(); lastMove = null;
        if (misses >= MAX_MISSES) { over = true; won = false; persist(); if (mode === 'daily') recordDaily(ID, false); end(true); }
        persist(); render();
      }, 700);
      return;
    }
    game.move(good.san); lastMove = good;
    if (game.isCheckmate()) {
      over = true; won = true; persist(); render();
      if (mode === 'daily') recordDaily(ID, true, misses);
      setTimeout(() => end(true), 600);
      return;
    }
    // Mate in 2: computer defends.
    stage = 1; persist(); render();
    setTimeout(() => {
      const reply = bestDefence(game);
      const mv = game.move(reply); lastMove = mv;
      toast('Good move! Now mate in 1.');
      persist(); render();
    }, 600);
  }

  function giveUp() {
    if (over) return;
    if (!confirm('Show the answer? This counts as a loss for today.')) return;
    over = true; won = false; persist();
    if (mode === 'daily') recordDaily(ID, false);
    end(true);
  }

  function end(fresh) {
    if (fresh && won) toast('♛ Checkmate!');
    const top = el('div', { class: 'answer', html: won ? `🎉 Checkmate${misses ? ` after ${misses} wrong tr${misses === 1 ? 'y' : 'ies'}` : ' first try!'}` : `The winning move: <b>${puzzle.sol}</b>` });
    const btns = el('div', { class: 'btnrow' });
    if (mode === 'daily') btns.append(el('button', { class: 'bigbtn', onclick: () => share(`Checkmate Daily #${dayNumber()} ♞ ${won ? '❌'.repeat(misses) + '✅' : '❌❌❌'}`) }, '📤 Share'));
    btns.append(el('button', { class: 'bigbtn alt', onclick: () => { closeModal(); setMode('practice'); } }, '🎯 Another'));
    top.append(btns);
    if (mode === 'daily') showStats(top); else openModal(won ? 'Checkmate!' : 'Nice try!', top);
  }

  if (!store.get('seenhelp:' + ID)) { store.set('seenhelp:' + ID, 1); setTimeout(showHelp, 200); }
  setMode('daily');
  registerSW('../');
}
