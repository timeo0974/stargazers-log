// Le monde : des briques à tenons posées sur une grille. Une brique est cachée, visible, ou partie.
import { rng } from './state.js';
export const BH = 1.2; // hauteur d'une brique, en tenons
export const TYPES = [[1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [3, 2], [2, 4], [4, 2], [1, 4], [4, 1]];
const BIG = [6, 7, 4, 5, 3, 8, 9, 1, 2, 0], BIGZ = [6, 4, 8, 7, 5, 3, 9, 1, 2, 0], BIGX = [7, 5, 9, 6, 4, 3, 8, 2, 1, 0];
export const K = { N: 0, OR: 1, BOMBE: 2, PRISME: 3, DUR: 4 };
/** g : le monde chargé. st : 0 cachée, 1 visible, 2 partie. */
export const g = { W: 0, D: 0, H: 0, n: 0, left: 0, occ: null, top: null, x: null, z: null, y: null, ty: null, col: null, kind: null, st: null, vis: 0, dirty: true, pal: [], onShow: null, onHide: null, onBare: null };

export function build(V, o) {
  const { W, D, H, v } = V, R = rng(o.seed || 1), occ = new Int32Array(W * D * H), max = v.reduce((a, c) => a + (c ? 1 : 0), 0);
  const X = new Int16Array(max), Y = new Int16Array(max), Z = new Int16Array(max), T = new Uint8Array(max), C = new Uint8Array(max), KD = new Uint8Array(max); let n = 0;
  const fits = (x, y, z, w, d, c) => { if (x + w > W || z + d > D) return false; for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) { const i = x + a + W * (z + b + D * y); if (v[i] !== c || occ[i]) return false; } return true; };
  for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const i = x + W * (z + D * y), c = v[i]; if (!c || occ[i]) continue;
    const L = R() < .22 ? BIG : y & 1 ? BIGX : BIGZ, sk = R() < .3 ? 1 + (R() * 5 | 0) : 0; let t = 0;
    for (let k = sk; k < L.length; k++) if (fits(x, y, z, TYPES[L[k]][0], TYPES[L[k]][1], c)) { t = L[k]; break; }
    const [w, d] = TYPES[t]; X[n] = x; Y[n] = y; Z[n] = z; T[n] = t; C[n] = c - 1; n++; for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) occ[x + a + W * (z + b + D * y)] = n;
  }
  Object.assign(g, { W, D, H, n, left: n, occ, x: X.slice(0, n), y: Y.slice(0, n), z: Z.slice(0, n), ty: T.slice(0, n), col: C.slice(0, n), kind: KD.slice(0, n), st: new Uint8Array(n), top: new Int16Array(W * D), pal: o.pal, dirty: true });
  for (let i = 0; i < n; i++) { const r = R(); if (o.pal[g.col[i]].dur) g.kind[i] = K.DUR; else if (r < (o.or ?? .008)) g.kind[i] = K.OR; else if (r < (o.or ?? .008) + (o.bombe ?? 0)) g.kind[i] = K.BOMBE; else if (r > 1 - (o.prisme ?? 0) && g.ty[i] > 2) g.kind[i] = K.PRISME; }
  if (o.gone) for (let i = 0; i < n; i++) if (o.gone(i)) { g.st[i] = 2; g.left--; each(i, j => { occ[j] = 0; }); }
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { let y = H; while (y > 0 && !occ[x + W * (z + D * (y - 1))]) y--; g.top[x + W * z] = y; }
  for (let i = 0; i < n; i++) if (g.st[i] !== 2) g.st[i] = exposed(i) ? 1 : 0;
}
const each = (i, f) => { const [w, d] = TYPES[g.ty[i]], b = g.W * g.D * g.y[i]; for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) f(g.x[i] + p + g.W * (g.z[i] + q) + b); };
function exposed(i) {
  const [w, d] = TYPES[g.ty[i]], { W, D, H, occ } = g, x = g.x[i], y = g.y[i], z = g.z[i], b = W * D * y, A = W * D;
  for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) { if (y + 1 >= H || !occ[x + p + W * (z + q) + b + A]) return true; if (y > 0 && !occ[x + p + W * (z + q) + b - A]) return true; }
  for (let p = 0; p < w; p++) if (z === 0 || z + d >= D || !occ[x + p + W * (z - 1) + b] || !occ[x + p + W * (z + d) + b]) return true;
  for (let q = 0; q < d; q++) if (x === 0 || x + w >= W || !occ[x - 1 + W * (z + q) + b] || !occ[x + w + W * (z + q) + b]) return true;
  return false;
}
export const cx = i => g.x[i] + TYPES[g.ty[i]][0] / 2 - g.W / 2, cz = i => g.z[i] + TYPES[g.ty[i]][1] / 2 - g.D / 2, cy = i => g.y[i] * BH;
export const topAt = (x, z) => { x = Math.floor(x + g.W / 2); z = Math.floor(z + g.D / 2); return x < 0 || z < 0 || x >= g.W || z >= g.D ? -1 : g.top[x + g.W * z]; };
export const inside = (x, z) => Math.abs(x) <= g.W / 2 && Math.abs(z) <= g.D / 2;

/* ---------- retirer une brique ---------- */
const sup = []; let stamp = null, gnd = null, ep = 0, side = null;
/** Repart à zéro et repère les pièces accrochées par le côté (pétales, palmes, ailes) : elles tiendront par là. */
export function resetSupport() { sup.length = 0; stamp = new Int32Array(g.n); gnd = new Int32Array(g.n); ep = 0; const fl = new Uint8Array(g.n); side = new Uint8Array(g.n); for (let i = 0; i < g.n; i++) if (g.st[i] !== 2) sup.push(i); support(L => { for (const i of L) fl[i] = 1; }); side = fl; }
/** Au départ, ce qui flotte vraiment (sans même un appui de côté) tombera à la première vérification. */
export const checkAll = () => { for (let i = 0; i < g.n; i++) if (side[i] && g.st[i] !== 2) sup.push(i); };
/** Voisines de côté d'une brique. */
function rim(i, f) { const [w, d] = TYPES[g.ty[i]], { W, D, occ } = g, x = g.x[i], z = g.z[i], b = W * D * g.y[i]; for (let p = 0; p < w; p++) { if (z > 0) f(occ[x + p + W * (z - 1) + b]); if (z + d < D) f(occ[x + p + W * (z + d) + b]); } for (let q = 0; q < d; q++) { if (x > 0) f(occ[x - 1 + W * (z + q) + b]); if (x + w < W) f(occ[x + w + W * (z + q) + b]); } }
/** Sort une brique de la grille, dévoile ses voisines et note celles qui perdent leur appui. */
export function take(i) {
  const [w, d] = TYPES[g.ty[i]], { W, D, H, occ, top, st } = g, x = g.x[i], y = g.y[i], z = g.z[i], A = W * D, b = A * y; if (st[i] === 1) g.onHide?.(i); st[i] = 2; g.left--; g.dirty = true;
  const see = j => { if (j && st[j - 1] === 0) { st[j - 1] = 1; g.onShow?.(j - 1); } };
  for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) {
    const c = x + p + W * (z + q); occ[c + b] = 0;
    if (y > 0) { const j = occ[c + b - A]; see(j); if (j) sup.push(j - 1); } if (y + 1 < H) { const j = occ[c + b + A]; see(j); if (j) sup.push(j - 1); }
    if (top[c] === y + 1) { let t = y; while (t > 0 && !occ[c + A * (t - 1)]) t--; top[c] = t; if (!t) g.onBare?.(x + p, z + q); }
  }
  rim(i, j => { see(j); if (j && side[j - 1]) sup.push(j - 1); });
}
/** Cherche les groupes qui ne tiennent plus à rien et les passe à fall(liste). */
const stack = [], seen = [];
export function support(fall) {
  if (!sup.length) return; ep++; const { W, D, H, occ, st } = g, A = W * D;
  while (sup.length) {
    const s = sup.pop(); if (st[s] === 2 || gnd[s] === ep || stamp[s] === ep) continue; stack.length = seen.length = 0; stack.push(s); stamp[s] = ep; let ok = false;
    while (stack.length) {
      const i = stack.pop(); seen.push(i); const y = g.y[i]; if (y === 0 || gnd[i] === ep) { ok = true; break; } const [w, d] = TYPES[g.ty[i]], b = g.x[i] + W * g.z[i] + A * y;
      if (y + 1 < H) for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) { const j = occ[b + p + W * q + A] - 1; if (j >= 0 && stamp[j] !== ep) { stamp[j] = ep; stack.push(j); } }
      for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) { const j = occ[b + p + W * q - A] - 1; if (j >= 0) { if (gnd[j] === ep) ok = true; if (stamp[j] !== ep) { stamp[j] = ep; stack.push(j); } } }
      if (!ok && side[i]) rim(i, j => { if (j--) { if (gnd[j] === ep) ok = true; if (stamp[j] !== ep) { stamp[j] = ep; stack.push(j); } } });
      if (ok) break;
    }
    if (ok) { for (const i of seen) gnd[i] = ep; for (const i of stack) gnd[i] = ep; } else fall(seen.slice());
  }
}

/* ---------- parcours ---------- */
const mark = { a: null, e: 0 }; export const newMark = () => { mark.a = new Int32Array(g.n); mark.e = 0; };
/** Briques du dessus dans un disque, sur « depth » couches. */
export function disc(px, pz, r, depth, f) {
  const { W, D, occ, top } = g, ox = px + W / 2, oz = pz + D / 2, A = W * D; mark.e++;
  const x0 = Math.max(0, Math.floor(ox - r)), x1 = Math.min(W - 1, Math.floor(ox + r)), z0 = Math.max(0, Math.floor(oz - r)), z1 = Math.min(D - 1, Math.floor(oz + r));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const dx = x + .5 - ox, dz = z + .5 - oz, d2 = dx * dx + dz * dz; if (d2 > r * r) continue; const t = top[x + W * z]; for (let y = t - 1; y >= Math.max(0, t - depth); y--) { const i = occ[x + W * z + A * y] - 1; if (i < 0 || mark.a[i] === mark.e) continue; mark.a[i] = mark.e; f(i, Math.sqrt(d2)); } }
}
/** Briques dans une boule. */
export function ball(px, py, pz, r, f) {
  const { W, D, H, occ, top } = g, ox = px + W / 2, oz = pz + D / 2, A = W * D, R2 = r * r; mark.e++; const out = [];
  const x0 = Math.max(0, Math.floor(ox - r)), x1 = Math.min(W - 1, Math.floor(ox + r)), z0 = Math.max(0, Math.floor(oz - r)), z1 = Math.min(D - 1, Math.floor(oz + r)), y0 = Math.max(0, Math.floor((py - r) / BH)), y1 = Math.min(H - 1, Math.floor((py + r) / BH));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const dx = x + .5 - ox, dz = z + .5 - oz, d2 = dx * dx + dz * dz; if (d2 > R2) continue; for (let y = Math.min(y1, top[x + W * z] - 1); y >= y0; y--) { const i = occ[x + W * z + A * y] - 1; if (i < 0 || mark.a[i] === mark.e) continue; const dy = (y + .5) * BH - py; if (d2 + dy * dy > R2) continue; mark.a[i] = mark.e; out.push(i, Math.sqrt(d2 + dy * dy)); } }
  for (let k = 0; k < out.length; k += 2) if (g.st[out[k]] !== 2) f(out[k], out[k + 1]); return out.length / 2;
}
/** Rayon contre la grille, case par case. Renvoie la brique touchée (i), le point, la face (nx, ny, nz) et la distance t ; i = -1 pour le sol. */
export function ray(o, d, max = 160) {
  const { W, D, H, occ } = g, A = W * D, ox = o.x + W / 2, oy = o.y / BH, oz = o.z + D / 2, dx = d.x || 1e-9, dy = d.y / BH || 1e-9, dz = d.z || 1e-9; let t = 0, ax = -1;
  const lo = (p, v, n) => v > 0 ? -p / v : (n - p) / v, hi = (p, v, n) => v > 0 ? (n - p) / v : -p / v, a = lo(ox, dx, W), b = lo(oy, dy, H), c = lo(oz, dz, D), t0 = Math.max(0, a, b, c), t1 = Math.min(max, hi(ox, dx, W), hi(oy, dy, H), hi(oz, dz, D));
  if (t0 < t1) {
    if (t0 > 0) ax = t0 === a ? 0 : t0 === b ? 1 : 2; t = t0; let x = Math.min(W - 1, Math.max(0, Math.floor(ox + dx * (t + 1e-6)))), y = Math.min(H - 1, Math.max(0, Math.floor(oy + dy * (t + 1e-6)))), z = Math.min(D - 1, Math.max(0, Math.floor(oz + dz * (t + 1e-6)))); const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz); let tx = ((sx > 0 ? x + 1 : x) - ox) / dx, ty = ((sy > 0 ? y + 1 : y) - oy) / dy, tz = ((sz > 0 ? z + 1 : z) - oz) / dz;
    for (let k = 0; k < 500 && t < t1; k++) { const i = occ[x + W * (z + D * y)] - 1; if (i >= 0) return { i, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, t, nx: ax === 0 ? -sx : 0, ny: ax === 1 ? -sy : 0, nz: ax === 2 ? -sz : 0 }; if (tx < ty && tx < tz) { x += sx; t = tx; tx += sx / dx; ax = 0; if (x < 0 || x >= W) break; } else if (ty < tz) { y += sy; t = ty; ty += sy / dy; ax = 1; if (y < 0 || y >= H) break; } else { z += sz; t = tz; tz += sz / dz; ax = 2; if (z < 0 || z >= D) break; } }
  }
  if (d.y < 0) { const q = -o.y / d.y; if (q < max) return { i: -1, x: o.x + d.x * q, y: 0, z: o.z + d.z * q, t: q, nx: 0, ny: 1, nz: 0 }; } return null;
}
/** Hauteur du premier dessus de brique sous le point (y compris sous une voûte). -1 si le point est dans une brique. */
export function under(x, z, y) { const { W, D, H, occ } = g, a = Math.floor(x + W / 2), b = Math.floor(z + D / 2); if (a < 0 || b < 0 || a >= W || b >= D) return -99; let k = Math.min(H - 1, Math.floor(y / BH)); const c = a + W * b, A = W * D; if (k < 0) return 0; if (occ[c + A * k]) return -1; while (k > 0 && !occ[c + A * (k - 1)]) k--; return k * BH; }
/** Le corps du joueur (rayon r, hauteur h) tient-il en x, z ? gy : sol le plus haut atteignable à moins de step au-dessus des pieds. */
export function stand(x, z, y, r, h, step) {
  const { W, D, H, occ } = g, A = W * D, x0 = Math.max(0, Math.floor(x - r + W / 2)), x1 = Math.min(W - 1, Math.floor(x + r + W / 2)), z0 = Math.max(0, Math.floor(z - r + D / 2)), z1 = Math.min(D - 1, Math.floor(z + r + D / 2)), c = Math.min(H, Math.max(0, Math.floor((y + step) / BH + 1e-4))); let gy = 0;
  for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) { const q = a + W * b; let k = c; while (k > 0 && !occ[q + A * (k - 1)]) k--; if (k * BH > gy) gy = k * BH; }
  const base = Math.max(y, gy) + h; for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) { const q = a + W * b; for (let k = c; k < H && k * BH < base; k++) if (occ[q + A * k]) return { gy, ok: false }; } return { gy, ok: true };
}
/** Brique restante la plus proche d'un point. */
export function nearest(px, pz, avoid) { let b = -1, m = 1e9; for (let i = 0; i < g.n; i++) if (g.st[i] === 1) { const dx = cx(i) - px, dz = cz(i) - pz, q = dx * dx + dz * dz + (avoid ? avoid(i) : 0); if (q < m) { m = q; b = i; } } return b; }
