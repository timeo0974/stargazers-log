// Écran-titre : le logo est une vraie structure de blocs, qu'on peut démolir au doigt.
import { glue } from './blocks.js';
import { workbench, trim, COLS } from './kit.js';
const F = { B: ['1111', '1001', '1110', '1001', '1111'], R: ['1111', '1001', '1111', '1010', '1011'], I: ['111', '010', '010', '010', '111'], Q: ['11110', '10010', '10010', '10110', '11111'], U: ['1001', '1001', '1001', '1001', '1111'], E: ['1111', '1000', '1110', '1000', '1111'] };
const HUE = { B: 0xe8553a, R: 0xffc52e, I: 0x35b8c9, Q: 0xf08a5c, U: 0x7fb84a, E: 0xe8553a };
export const TITLE = {
  id: 'titre', name: '', mood: 'titre', seed: 2, spawn: [0, 0, 40], board: [-20, 20, -12, 12],
  theme: { sky: ['#4f93a8', '#ffdca6', '#8a5636'], fog: '#e9c08c', fogN: 40, fogF: 120, sun: '#ffe6bd', sunI: 3.2, hemi: ['#fff3da', '#a7764e'], hemiI: 1.1, dir: [.45, .75, .75], bokeh: 0xffd08a },
  make(L) {
    workbench(L, { r: 26, still: false }); trim(L, -19, 19, -9, 9); L.ground(-19, 19, -9, 9, 0, 'pave', { c: 0xd9cbb0 }); const U = 1.22; let x = -17.4;
    for (const ch of 'BRIQUE') {
      const g = F[ch], w = g[0].length, all = []; L.group('L' + ch + x, null, () => { g.forEach((row, r) => { let i = 0; const y = (4 - r) * U; while (i < w) { if (row[i] !== '1') { i++; continue; } let j = i; while (j < w && row[j] === '1' && j - i < 2) j++; const s = L.box('brique', x + (i + j) / 2 * U, y, 0, (j - i) * U - .02, U, 1.7, { c: HUE[ch] }); all.push([s, r, i, j]); i = j; } }); });
      L.after(() => { for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) { const [A, r, i, j] = all[a], [B, r2, i2, j2] = all[b]; if (!A.ref || !B.ref) continue; if ((r === r2 && (i === j2 || j === i2)) || (Math.abs(r - r2) === 1 && i < j2 && i2 < j)) glue(A.ref, B.ref, 26); } for (const [s] of all) if (s.ref) { s.ref.glued = false; s.ref.pool.inf(s.ref); } }); x += (w + .95) * U;
    }
    for (let i = 0; i < 6; i++) L.box('bois', -16.5 + i * 6.6, 0, 5.4 + (i % 2) * 1.2, 1, 1, 1, { c: COLS[i % 5] });
  },
};
