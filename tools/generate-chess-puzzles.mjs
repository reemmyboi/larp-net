// Generates mate-in-1 and mate-in-2 positions for Checkmate Daily (at most one per simulated game,
// so puzzles are not near-copies of each other). Run: node tools/generate-chess-puzzles.mjs
import { Chess } from '../www/js/vendor/chess.js';
import fs from 'fs';
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const dest = s => s.replace(/[+#=].*$/, '').match(/[a-h][1-8]$/)?.[0];
const mover = (c, s) => /^[KQRBN]/.test(s) ? s[0].toLowerCase() : s.startsWith('O') ? 'k' : 'p';
function forcedMate2(c, m) {
  c.move(m); let ok = !c.isGameOver();
  if (ok) for (const r of c.moves()) { c.move(r); const has = c.moves().some(x => x.endsWith('#')); c.undo(); if (!has) { ok = false; break; } }
  c.undo(); return ok;
}
function material(c, color) { let s = 0; for (const row of c.board()) for (const p of row) if (p && p.color === color) s += V[p.type]; return s; }
const m1 = [], m2 = [], seen = new Set();
const T1 = 110, T2 = 110;
let games = 0;
while ((m1.length < T1 || m2.length < T2) && games < 5000) {
  games++; const c = new Chess();
  for (let ply = 0; ply < 140 && !c.isGameOver(); ply++) {
    const moves = c.moves();
    let pick;
    if (rnd() < 0.75) {
      let best = -1e9;
      for (const m of moves) {
        const to = dest(m); const cap = m.includes('x') ? (c.get(to)?.type || 'p') : null;
        let s = (cap ? V[cap] * 10 - V[mover(c, m)] : 0) + rnd() * 4;
        if (m.endsWith('#')) s -= 1000; // keep mates on the board unplayed
        c.move(m);
        if (c.moves().some(x => x.includes('x' + to))) s -= V[mover(c, m)] * 8;
        c.undo();
        if (s > best) { best = s; pick = m; }
      }
    } else pick = moves[Math.floor(rnd() * moves.length)];
    c.move(pick);
    if (ply < 16 || c.inCheck()) continue;
    const fen = c.fen(); const key = fen.split(' ').slice(0, 2).join(' ');
    if (seen.has(key)) continue;
    const me = c.turn(), them = me === 'w' ? 'b' : 'w';
    const mm = material(c, me), mt = material(c, them);
    if (mt < 8 || mm - mt > 6 || mt - mm > 10) continue;
    const all = c.moves();
    const ms = all.filter(s => s.endsWith('#'));
    if (ms.length === 1 && m1.length < T1) { seen.add(key); m1.push({ fen, n: 1, sol: ms[0] }); break; }
    if (ms.length === 0 && m2.length < T2) {
      const winners = all.filter(m => forcedMate2(c, m));
      if (winners.length === 1 && !winners[0].includes('=')) { seen.add(key); m2.push({ fen, n: 2, sol: winners[0] }); break; }
    }
  }
  if (games % 100 === 0) { console.error(games, m1.length, m2.length); fs.writeFileSync('chess-puzzles.json', JSON.stringify({ m1, m2 })); }
}
console.error('done', games, m1.length, m2.length);
fs.writeFileSync('chess-puzzles.json', JSON.stringify({ m1, m2 }));
