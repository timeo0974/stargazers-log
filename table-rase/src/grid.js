// La fenêtre chargée autour du joueur : des briques à tenons sur une grille. Une brique est cachée, visible, ou partie.
// Le monde est bien plus grand : la fenêtre glisse de parcelle en parcelle, et toutes les positions restent comptées depuis son centre.
export const BH = 1.2; // hauteur d'une brique, en tenons
export const TYPES = [[1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [3, 2], [2, 4], [4, 2], [1, 4], [4, 1]];
export const K = { N: 0, OR: 1, BOMBE: 2, PRISME: 3, DUR: 4 };
/** g : la fenêtre. n : nombre de places pour des briques. st : 0 cachée, 1 visible, 2 partie. S : les emplacements de parcelles, de CAP briques chacun. ax, az : décalage entre fenêtre et monde. */
export const g = { W: 0, D: 0, H: 0, n: 0, CAP: 0, S: [], nx: 1, nz: 1, pw: 0, pd: 0, occ: null, top: null, x: null, z: null, y: null, ty: null, col: null, kind: null, st: null, dirty: true, pal: [], onShow: null, onHide: null, onBare: null, onTake: null };
let stamp = null, gnd = null, ep = 0, side = null, bd = null; const mark = { a: null, e: 0 };

/** Réserve une fenêtre de nx × nz parcelles de pw × pd tenons, hautes de H couches. */
export function alloc(nx, nz, pw, pd, H, CAP, pal) {
  const W = nx * pw, D = nz * pd, N = nx * nz * CAP, A = T => new T(N); Object.assign(g, { W, D, H, nx, nz, pw, pd, CAP, n: N, pal, occ: new Int32Array(W * D * H), top: new Uint8Array(W * D), x: A(Int16Array), y: A(Uint8Array), z: A(Int16Array), ty: A(Uint8Array), col: A(Uint8Array), kind: A(Uint8Array), st: A(Uint8Array).fill(2), dirty: true, S: Array.from({ length: nx * nz }, (_, s) => ({ s, p: null, ix: 0, iz: 0, left: 0, n: 0, mod: false })) });
  stamp = A(Int32Array); gnd = A(Int32Array); side = A(Uint8Array); bd = A(Uint8Array); mark.a = A(Int32Array); mark.e = ep = 0; sup.length = 0;
}
export const slotOf = i => g.S[i / g.CAP | 0];
/** Installe la parcelle p (voir tile) dans l'emplacement s, en ix, iz de la fenêtre. gone(k) : la k-ième brique est déjà partie. */
export function install(s, p, ix, iz, gone) {
  const o = s.s * g.CAP, n = Math.min(p.n, g.CAP), dx = ix * g.pw, dz = iz * g.pd; Object.assign(s, { p, ix, iz, n, left: n, mod: !!gone });
  for (const [k, a] of [['y', g.y], ['ty', g.ty], ['col', g.col], ['kind', g.kind], ['st', g.st]]) a.set(n < p.n ? p[k].subarray(0, n) : p[k], o); side.set(p.side.subarray(0, n), o); bd.set(p.bord.subarray(0, n), o); g.st.fill(2, o + n, o + g.CAP); s.hi = 0; for (let k = 0; k < n; k++) { g.x[o + k] = p.x[k] + dx; g.z[o + k] = p.z[k] + dz; stamp[o + k] = gnd[o + k] = mark.a[o + k] = 0; if (p.y[k] >= s.hi) s.hi = p.y[k] + 1; }
  if (gone) for (let k = 0; k < n; k++) if (gone(k)) { g.st[o + k] = 2; s.left--; }
}
/** Écrit les briques d'une parcelle dans la grille. */
function write(s) {
  const { W, D, occ, top, CAP, st } = g, A = W * D;
  for (let i = s.s * CAP, e = i + s.n; i < e; i++) { if (st[i] === 2) continue; const [w, d] = TYPES[g.ty[i]], y = g.y[i], b = g.x[i] + W * g.z[i]; for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) { const c = b + p + W * q; occ[c + A * y] = i + 1; if (top[c] <= y) top[c] = y + 1; } }
}
/** Fait glisser la fenêtre de dx, dz tenons (un nombre entier de parcelles) : la grille est décalée d'un bloc, les parcelles gardées suivent. */
export function slide(dx, dz) {
  const { W, occ, top, CAP } = g, off = dx + W * dz; if (off > 0) { occ.copyWithin(0, off); top.copyWithin(0, off); } else { occ.copyWithin(-off, 0); top.copyWithin(-off, 0); }
  for (const s of g.S) if (s.p) { const o = s.s * CAP; for (let k = o; k < o + s.n; k++) { g.x[k] -= dx; g.z[k] -= dz; } s.ix -= dx / g.pw; s.iz -= dz / g.pd; }
}
/** Pose dans la grille les parcelles qui viennent d'être installées, puis refait la visibilité là où elles touchent les autres. */
export function settle(fresh) {
  const { W, D, H, occ, top, pw, pd, CAP, st } = g, A = W * D;
  for (const s of fresh) { const x = s.ix * pw, z = s.iz * pd; for (let q = 0; q < pd; q++) { const c = x + W * (z + q); top.fill(0, c, c + pw); for (let y = 0; y < H; y++) occ.fill(0, c + A * y, c + A * y + pw); } }
  for (const s of fresh) write(s);
  for (const s of g.S) if (s.p) { const f = fresh.includes(s); if (!f && !fresh.some(q => Math.abs(q.ix - s.ix) + Math.abs(q.iz - s.iz) === 1)) continue; const all = f && s.mod; for (let i = s.s * CAP, e = i + s.n; i < e; i++) { if (st[i] === 2 || !(all || bd[i])) continue; const v = exposed(i) ? 1 : 0; if (f) st[i] = v; else if (st[i] !== v) { st[i] = v; if (v) g.onShow?.(i); else g.onHide?.(i); } } }
  g.dirty = true;
}
/** Joue f sur chaque brique visible. */
export const eachVisible = f => { for (const s of g.S) if (s.p) for (let i = s.s * g.CAP, e = i + s.n; i < e; i++) if (g.st[i] === 1) f(i); };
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
const sup = [];
/** Voisines de côté d'une brique. */
function rim(i, f) { const [w, d] = TYPES[g.ty[i]], { W, D, occ } = g, x = g.x[i], z = g.z[i], b = W * D * g.y[i]; for (let p = 0; p < w; p++) { if (z > 0) f(occ[x + p + W * (z - 1) + b]); if (z + d < D) f(occ[x + p + W * (z + d) + b]); } for (let q = 0; q < d; q++) { if (x > 0) f(occ[x - 1 + W * (z + q) + b]); if (x + w < W) f(occ[x + w + W * (z + q) + b]); } }
/** Sort une brique de la grille, dévoile ses voisines et note celles qui perdent leur appui. */
export function take(i) {
  const [w, d] = TYPES[g.ty[i]], { W, D, H, occ, top, st } = g, x = g.x[i], y = g.y[i], z = g.z[i], A = W * D, b = A * y; if (st[i] === 1) g.onHide?.(i); st[i] = 2; g.dirty = true; { const s = slotOf(i); s.left--; s.mod = true; g.onTake?.(i, s); }
  const see = j => { if (j && st[j - 1] === 0) { st[j - 1] = 1; g.onShow?.(j - 1); } };
  for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) {
    const c = x + p + W * (z + q); occ[c + b] = 0;
    if (y > 0) { const j = occ[c + b - A]; see(j); if (j) sup.push(j - 1); } if (y + 1 < H) { const j = occ[c + b + A]; see(j); if (j) sup.push(j - 1); }
    if (top[c] === y + 1) { let t = y; while (t > 0 && !occ[c + A * (t - 1)]) t--; top[c] = t; if (!t) g.onBare?.(x + p, z + q); }
  }
  rim(i, j => { see(j); if (j && side[j - 1]) sup.push(j - 1); });
}
/** Cherche les groupes qui ne tiennent plus à rien et les passe à fall(liste). */
const stack = [], seen = [], edge = i => { const [w, d] = TYPES[g.ty[i]]; return g.x[i] === 0 || g.z[i] === 0 || g.x[i] + w >= g.W || g.z[i] + d >= g.D; }; // au bord de la fenêtre, on suppose que ça tient
export function support(fall) {
  if (!sup.length) return; ep++; const { W, D, H, occ, st } = g, A = W * D;
  while (sup.length) {
    const s = sup.pop(); if (st[s] === 2 || gnd[s] === ep || stamp[s] === ep) continue; stack.length = seen.length = 0; stack.push(s); stamp[s] = ep; let ok = false;
    while (stack.length) {
      const i = stack.pop(); seen.push(i); const y = g.y[i]; if (y === 0 || gnd[i] === ep) { ok = true; break; } const [w, d] = TYPES[g.ty[i]], b = g.x[i] + W * g.z[i] + A * y;
      if (y + 1 < H) for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) { const j = occ[b + p + W * q + A] - 1; if (j >= 0 && stamp[j] !== ep) { stamp[j] = ep; stack.push(j); } }
      for (let q = 0; q < d; q++) for (let p = 0; p < w; p++) { const j = occ[b + p + W * q - A] - 1; if (j >= 0) { if (gnd[j] === ep) ok = true; if (stamp[j] !== ep) { stamp[j] = ep; stack.push(j); } } }
      if (!ok && side[i] && edge(i)) ok = true; else if (!ok && side[i]) rim(i, j => { if (j--) { if (gnd[j] === ep) ok = true; if (stamp[j] !== ep) { stamp[j] = ep; stack.push(j); } } });
      if (ok) break;
    }
    if (ok) { for (const i of seen) gnd[i] = ep; for (const i of stack) gnd[i] = ep; } else fall(seen.slice());
  }
}

/* ---------- parcours ---------- */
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
/** Brique restante la plus proche d'un point : on élargit un carré autour de lui en lisant la carte des hauteurs. ok(i) : la retenir ? max : distance. */
export function nearest(px, pz, ok, max = 90) {
  const { W, D, occ, top } = g, A = W * D, X = Math.floor(px + W / 2), Z = Math.floor(pz + D / 2); let b = -1, m = 1e9; const see = (x, z) => { if (x < 0 || z < 0 || x >= W || z >= D) return; const t = top[x + W * z]; if (!t) return; const i = occ[x + W * (z + D * (t - 1))] - 1; if (i < 0 || (ok && !ok(i))) return; const dx = cx(i) - px, dz = cz(i) - pz, q = dx * dx + dz * dz; if (q < m) { m = q; b = i; } };
  for (let r = 0; r <= max; r++) { if (b >= 0 && r > Math.sqrt(m) + 2) break; if (!r) { see(X, Z); continue; } for (let k = -r; k <= r; k++) { see(X + k, Z - r); see(X + k, Z + r); } for (let k = 1 - r; k < r; k++) { see(X - r, Z + k); see(X + r, Z + k); } } return b;
}
