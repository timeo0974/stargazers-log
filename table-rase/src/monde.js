// La fenêtre de 5 × 5 parcelles qui suit le joueur dans le Grand Monde, et la couronne de parcelles simplifiées jusqu'à l'horizon.
import { on, emit, pack, unpack, parts, setPart, jette } from './state.js';
import { g, K, BH, TYPES, cx, cy, cz, alloc, install, slide, settle } from './grid.js';
import { PW, PD, WH, NPX, NPZ, HOME, PAL, wrap, key, genParcel, farParcel, run } from './worlds.js';
export const NX = 5, NZ = 5, CAP = 8192, M = { px: HOME[0], pz: HOME[1], on: false, ciel: null, cell: [], far: new Map(), farV: 0, R: 760 };

/* ---------- parcelles calculées d'avance ---------- */
const cache = new Map(), jobs = []; let job = null;
const keep = p => { const k = key(p.px, p.pz); cache.delete(k); cache.set(k, p); while (cache.size > 90) cache.delete(cache.keys().next().value); return p; };
function parcel(px, pz) { const k = key(px, pz), p = cache.get(k); if (p) return keep(p); if (job?.k === k) job = null; return keep(run(genParcel(px, pz))); }
const goneOf = k => { const s = parts.get(k); if (!s) return null; if (s[0] === '0') return () => true; try { return unpack(s.slice(s.indexOf(':') + 1)); } catch { return null; } };
/** Avance les calculs pendant ms millisecondes. Vrai s'il n'y a plus rien à préparer. */
export function prep(ms) { const t0 = performance.now(); do { if (!job) { job = jobs.shift(); if (!job) return true; if (job.skip?.()) { job = null; continue; } } const r = job.it.next(); if (r.done) { const d = job.done; job = null; d(r.value); } } while (performance.now() - t0 < ms); return false; }
export const waiting = () => jobs.length + (job ? 1 : 0);

/* ---------- l'horizon ---------- */
const rel = new Map(); // relief des parcelles entamées, pour que les trous se voient de loin
const pasOf = d => d < 150 ? 2 : d < 270 ? 4 : d < 450 ? 8 : 16, dist = (a, b) => Math.hypot(a * PW, b * PD), inWin = (a, b) => Math.abs(a) <= NX >> 1 && Math.abs(b) <= NZ >> 1;
export const delta = (px, pz) => { let a = px - M.px, b = pz - M.pz; if (a > NPX / 2) a -= NPX; else if (a < -NPX / 2) a += NPX; if (b > NPZ / 2) b -= NPZ; else if (b < -NPZ / 2) b += NPZ; return [a, b]; };
function reliefOf(p, gone) { const t = new Uint8Array(PW * PD); for (let k = 0; k < p.n; k++) if (!gone(k)) { const [w, d] = TYPES[p.ty[k]]; for (let q = 0; q < d; q++) for (let a = 0; a < w; a++) { const c = p.x[k] + a + PW * (p.z[k] + q); if (t[c] <= p.y[k]) t[c] = p.y[k] + 1; } } return t; }
function* farJob(px, pz, pas) { const k = key(px, pz); if (parts.has(k) && !rel.has(k)) { if (parts.get(k)[0] === '0') rel.set(k, new Uint8Array(PW * PD)); else rel.set(k, reliefOf(yield* genParcel(px, pz), goneOf(k))); } return farParcel(px, pz, pas, rel.get(k)); }
const putFar = (px, pz, pas, d) => { let hi = 0; for (let i = 5; i < d.length; i += 8) if (d[i] > hi) hi = d[i]; M.far.set(key(px, pz), { px, pz, pas, d, hi, n: d.length / 8 }); M.farV++; };
/** Remet à jour la liste des parcelles lointaines. now : celles qu'il faut tout de suite (elles viennent de quitter la fenêtre). */
function horizon(now) {
  const rx = Math.ceil(M.R / PW), rz = Math.ceil(M.R / PD), L = []; for (const [k, f] of M.far) { const [a, b] = delta(f.px, f.pz); if (inWin(a, b) || dist(a, b) > M.R + 60) M.far.delete(k); }
  for (let b = -rz; b <= rz; b++) for (let a = -rx; a <= rx; a++) { if (inWin(a, b)) continue; const d = dist(a, b); if (d > M.R) continue; const px = wrap(M.px + a, NPX), pz = wrap(M.pz + b, NPZ), pas = pasOf(d), f = M.far.get(key(px, pz)); if (now?.has(key(px, pz)) || !f || f.pas !== pas) L.push([d, px, pz, pas]); }
  L.sort((a, b) => a[0] - b[0]); const N = []; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (Math.abs(a) === 3 || Math.abs(b) === 3) N.push([dist(a, b), wrap(M.px + a, NPX), wrap(M.pz + b, NPZ)]); N.sort((a, b) => a[0] - b[0]);
  jobs.length = 0; const near = N.map(([, px, pz]) => ({ k: key(px, pz), it: genParcel(px, pz), done: keep, skip: () => cache.has(key(px, pz)) }));
  for (const [d, px, pz, pas] of L) { if (now?.has(key(px, pz))) { putFar(px, pz, pas, run(farJob(px, pz, pas))); continue; } jobs.push({ it: farJob(px, pz, pas), done: v => { const [a, b] = delta(px, pz); if (!inWin(a, b)) putFar(px, pz, pas, v); } }); }
  jobs.splice(Math.min(jobs.length, 60), 0, ...near); M.farV++;
}

/* ---------- ouvrir, glisser, enregistrer ---------- */
const cells = () => { M.cell.length = 0; for (const s of g.S) M.cell[s.ix + NX * s.iz] = s; }, load = (s, ix, iz) => { const px = wrap(M.px + ix - (NX >> 1), NPX), pz = wrap(M.pz + iz - (NZ >> 1), NPZ), p = parcel(px, pz); s.k = key(px, pz); s.px = px; s.pz = pz; install(s, p, ix, iz, goneOf(s.k)); s.sale = false; s.fini = !s.left; };
/** Prépare en coulisse l'arrivée dans le monde (pendant l'écran-titre). */
export function ahead(px, pz) { M.px = px; M.pz = pz; const N = []; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) N.push([dist(a, b), wrap(px + a, NPX), wrap(pz + b, NPZ)]); N.sort((a, b) => a[0] - b[0]); M.far.clear(); horizon(); jobs.unshift(...N.map(([, x, z]) => ({ k: key(x, z), it: genParcel(x, z), done: keep, skip: () => cache.has(key(x, z)) }))); }
export function open(px, pz) { if (M.px !== px || M.pz !== pz || !M.far.size) { M.px = px; M.pz = pz; M.far.clear(); horizon(); } alloc(NX, NZ, PW, PD, WH, CAP, PAL); for (const s of g.S) load(s, s.s % NX, s.s / NX | 0); settle(g.S); cells(); M.on = true; }
export function close() { M.on = false; M.cell.length = 0; }
/** L'emplacement de la parcelle sous un point de la fenêtre. */
export const slotAt = (x, z) => M.cell[Math.floor(x / PW + NX / 2) + NX * Math.floor(z / PD + NZ / 2)] || null;
export const midOf = s => [(s.ix + .5) * PW - g.W / 2, (s.iz + .5) * PD - g.D / 2];
/** Garde l'état d'une parcelle entamée. */
export function keepSlot(s) { if (!s.p || !s.sale) return; s.sale = false; setPart(s.k, s.left ? s.left + ':' + pack(s.n, i => g.st[s.s * g.CAP + i] === 2) : '0'); }
g.onTake = (i, s) => { s.sale = true; if (g.kind[i] === K.COEUR) emit('coeur', { i, x: cx(i), y: cy(i) + .6, z: cz(i) }); };
/** Si le joueur s'est éloigné du milieu, la fenêtre glisse d'une ou plusieurs parcelles et tout le monde se décale. */
export function follow(x, z, m = 6) { if (!M.on) return false; const a = Math.abs(x) > PW / 2 + m ? Math.round(x / PW) : 0, b = Math.abs(z) > PD / 2 + m ? Math.round(z / PD) : 0; if (!a && !b) return false; move(a, b); return true; }
export function move(a, b) {
  const out = g.S.filter(s => s.ix - a < 0 || s.ix - a >= NX || s.iz - b < 0 || s.iz - b >= NZ), now = new Set(); for (const s of out) emit('leave', s); // les blocs condamnés de ces parcelles tombent maintenant
  for (const s of out) { if (s.sale || s.mod) { const t = new Uint8Array(PW * PD), x0 = s.ix * PW, z0 = s.iz * PD; for (let q = 0; q < PD; q++) t.set(g.top.subarray(x0 + g.W * (z0 + q), x0 + g.W * (z0 + q) + PW), q * PW); rel.set(s.k, t); } keepSlot(s); now.add(s.k); s.p = null; s.seen = false; }
  slide(a * PW, b * PD); M.px = wrap(M.px + a, NPX); M.pz = wrap(M.pz + b, NPZ); const busy = new Set(g.S.filter(s => s.p).map(s => s.ix + NX * s.iz)), free = out.slice(); for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) if (!busy.has(ix + NX * iz)) load(free.pop(), ix, iz);
  cells(); emit('shift', { x: a * PW, z: b * PD, a, b }); settle(out); emit('fresh', out); horizon(now);
}
/** Position absolue dans le monde, en éclats. */
/** L'inverse : d'une position absolue à la fenêtre, par le plus court chemin. */
export const relX = X => { const n = NPX * PW; let d = X - (M.px + .5) * PW; return ((d + n / 2) % n + n) % n - n / 2; }, relZ = Z => { const n = NPZ * PD; let d = Z - (M.pz + .5) * PD; return ((d + n / 2) % n + n) % n - n / 2; };
export const absX = x => (M.px + .5) * PW + x, absZ = z => (M.pz + .5) * PD + z;
export const saveSlots = () => { if (M.on) for (const s of g.S) keepSlot(s); };
/** Tout oublier (remise à zéro). */
export const forget = () => { rel.clear(); M.far.clear(); };
/** Reprend des parcelles à neuf (leur contenu a changé entre deux versions du jeu). */
export const neuves = L => { for (const k of L) { rel.delete(k); jette(k); } };
