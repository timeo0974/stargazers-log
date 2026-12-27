// Le Grand Monde : 604 millions de parcelles, jamais stockées. Chacune est calculée à partir de sa seule adresse, toujours à l'identique.
// Région = 3 × 3 parcelles qui partagent un décor (biome) et parfois un grand monument. Le monde se referme sur lui-même : pas de bord.
import { rng } from './state.js';
import { TYPES, BH, K } from './grid.js';
import { OBJ, SIL } from './objets.js';
export const PW = 48, PD = 32, WH = 48, NPX = 24576, NPZ = 24576, RW = PW * 3, RD = PD * 3, SOUS = 3; // SOUS : strates de couleur sous le décor
export const wrap = (v, n) => ((v % n) + n) % n;
/** Blocs dans tout le monde : moyenne mesurée sur un grand échantillon de parcelles (tests/count.mjs) fois le nombre de parcelles. */
export const TOTAL = 2168 * NPX * NPZ;

/* ---------- couleurs, communes à tout le monde ---------- */
export const C = { rouge: '#cf3a2a', orange: '#ec8226', jaune: '#f6c840', vert: '#4d9140', clair: '#9cc646', bleu: '#3a70c4', ciel: '#74bbdc', nuit: '#34469a', rose: '#ea7fa6', violet: '#9358bd', blanc: '#f3e6c4', gris: '#bdb39a', sombre: '#74695a', noir: '#40372f', brun: '#a05c2a', sable: '#ecc87a', pierre: '#cabf9f', glace: '#b4dfe0', lave: '#ee5419', eau: '#3d97cf', acier: '#808890', roche: '#6a5f52', coeur: '#ffc85a', tnt: '#ff2a1a' }; // coeur, tnt : seulement dans les monuments de l'histoire
export const PAL = Object.entries(C).map(([k, c]) => ({ k, c, dur: k === 'acier' || k === 'roche' ? 1 : 0, kind: k === 'coeur' ? K.COEUR : k === 'tnt' ? K.BOMBE : 0 })), ID = Object.fromEntries(PAL.map((p, i) => [p.k, i + 1]));

/* ---------- atelier de sculpture ---------- */
const S = 1.2; // une couche fait 1,2 unité de haut
/** Bloc de voxels W × D × H dont le coin est en ox, oz : on y sculpte en coordonnées de région, ce qui dépasse est coupé. */
function sculpt(W, D, H, ox = 0, oz = 0) {
  const v = new Uint8Array(W * D * H), F = Math.floor, V = {
    W, D, H, v, set(x, y, z, c) { x = F(x) - ox; y = F(y); z = F(z) - oz; if (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D) return; v[x + W * (z + D * y)] = c ? ID[c] : 0; },
    keep(x, y, z) { x = F(x) - ox; y = F(y); z = F(z) - oz; const q = x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D ? 0 : v[x + W * (z + D * y)]; return q ? PAL[q - 1].k : null; },
    box(x, y, z, w, h, d, c) { const f = typeof c === 'function'; for (let b = 0; b < h; b++) for (let e = 0; e < d; e++) for (let a = 0; a < w; a++) V.set(x + a, y + b, z + e, f ? c(a, b, e) : c); return V; },
    walls(x, y, z, w, h, d, c) { return V.box(x, y, z, w, h, d, (a, b, e) => a === 0 || e === 0 || a === w - 1 || e === d - 1 ? (typeof c === 'function' ? c(a, b, e) : c) : V.keep(x + a, y + b, z + e)); },
    /** Ellipsoïde : centre en éclats (x, z) et en couches (y). */
    ell(x, y, z, rx, ry, rz, c) { for (let b = F(y - ry / S); b <= y + ry / S; b++) for (let e = F(z - rz); e <= z + rz; e++) for (let a = F(x - rx); a <= x + rx; a++) { const p = (a + .5 - x) / rx, q = (b + .5 - y) * S / ry, s = (e + .5 - z) / rz; if (p * p + q * q + s * s <= 1) V.set(a, b, e, typeof c === 'function' ? c(p, q, s) : c); } return V; },
    cyl(x, y, z, r, h, c, r2 = r) { for (let b = 0; b < h; b++) { const k = r + (r2 - r) * b / Math.max(1, h - 1); for (let e = F(z - k); e <= z + k; e++) for (let a = F(x - k); a <= x + k; a++) { const d = Math.hypot(a + .5 - x, e + .5 - z); if (d <= k) V.set(a, y + b, e, typeof c === 'function' ? c(d / k, b, Math.atan2(e + .5 - z, a + .5 - x)) : c); } } return V; },
  }; return V;
}
function noise(seed) { const R = rng(seed), P = Array.from({ length: 512 }, () => R()), h = (x, z) => P[(P[(x & 255)] * 256 + (z & 255)) & 511 | 0], s = t => t * t * (3 - 2 * t); return (x, z) => { const a = Math.floor(x), b = Math.floor(z), u = s(x - a), w = s(z - b); return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - w) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * w; }; }
const n1 = noise(9), n2 = noise(21), n3 = noise(77), hash = (a, b, c = 0) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x7F4A7C15 | 0, 0xC2B2AE35) ^ Math.imul(c + 1, 0x27D4EB2F); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); h = Math.imul(h ^ h >>> 12, 0x297A2D39); return (h ^ h >>> 15) >>> 0; };
const pick = (R, a) => a[R() * a.length | 0], VIF = ['rouge', 'jaune', 'bleu', 'vert', 'blanc'], POP = ['rouge', 'jaune', 'bleu', 'orange', 'rose', 'ciel', 'blanc'];

/* ---------- décors ---------- */
/** Pose des objets au hasard dans chaque parcelle de la région, sans chevauchement ni débordement. f(R) donne [rayon, nom, ...paramètres]. */
function semer(r, R, nb, f, libre = () => true) {
  for (let q = 0; q < 9; q++) { const X = q % 3 * PW, Z = (q / 3 | 0) * PD, n = nb[0] + (R() * (nb[1] - nb[0] + 1) | 0); for (let k = 0; k < n; k++) { const [rad, nom, ...a] = f(R); for (let t = 0; t < 7; t++) { const m = rad + 1, x = X + m + R() * Math.max(0, PW - 2 * m), z = Z + m + R() * Math.max(0, PD - 2 * m); if (!libre(x, z, rad) || r.o.some(o => Math.hypot(o.x - x, o.z - z) < (o.rl ?? o.rad) + rad)) continue; poser(r, nom, x, z, rad, a); break; } } }
}
const poser = (r, k, x, z, rad, a = [], o = {}) => { x = Math.round(x); z = Math.round(z); r.o.push({ k, x, z, rad, a, y: o.y ?? SOUS + haut(r, x, z), s: hash(r.seed, x, z), ...o }); };
const lac = (r, u, v) => { let m = 9; for (const [a, b, p, q] of r.lacs || []) m = Math.min(m, ((u - a) / p) ** 2 + ((v - b) / q) ** 2); return m; };
/** st : strates du dessous. h : hauteur du sol. c : couleur en y sur n couches. plan : les objets. ciel : couleurs de l'horizon et du zénith. */
export const BIO = {
  tapis: { nom: 'Le Tapis', ciel: ['#ffd84a', '#ff9d2e'], dessin: 'soleil', st: ['orange', 'jaune', 'orange'], h: (r, u, v, X, Z) => n1(X * .055, Z * .055) > .62 ? 2 : 1, c: (r, u, v, y, n, X, Z) => VIF[Math.floor(n1(X * .13 + 3, Z * .13) * 9.7) % 5],
    plan(r, R) { semer(r, R, [3, 4], R => { const q = R(); if (q < .45) { const p = 4 + R() * 4 | 0; return [p + .5, 'tas', p, 4 + (R() * 5 | 0), VIF]; } if (q < .62) { const k = .6 + R() * .5; return [10.5 * k, 'canard', k]; } return q < .86 ? [6, 'auto', pick(R, POP), R() * 2 | 0] : [9, 'bus', pick(R, POP), R() * 2 | 0]; }); } },
  jardin: { nom: 'Le Jardin', ciel: ['#bfe9ff', '#5cc0f2'], dessin: 'chat', st: ['eau', 'jaune', 'eau'], h: (r, u, v, X, Z) => { const l = lac(r, u, v); return l < 1 ? 1 : l < 1.35 ? 2 : 2 + (n2(X * .05, Z * .05) * 3 | 0); }, c: (r, u, v, y, n, X, Z) => { const l = lac(r, u, v); return l < 1 ? 'eau' : l < 1.35 ? 'sable' : y < n - 1 ? 'brun' : n2(X * .22 + 9, Z * .22) > .5 ? 'vert' : 'clair'; },
    plan(r, R) { r.lacs = [[34 + R() * 20, 28 + R() * 10, 13 + R() * 5, 9 + R() * 4], [98 + R() * 16, 62 + R() * 10, 12 + R() * 6, 8 + R() * 5]]; for (const [a, b] of r.lacs) poser(r, 'canard', a, b, 11, [.8 + R() * .3], { y: SOUS + 1 }); semer(r, R, [6, 8], R => { const q = R(), k = .85 + R() * .4; return q < .26 ? [5.6 * k, 'arbre', k] : q < .42 ? [5 * k, 'sapin', k] : [3.4, 'fleur', pick(R, ['rouge', 'rose', 'violet', 'blanc', 'orange']), 4 + (R() * 4 | 0)]; }, (x, z) => lac(r, x, z) > 1.7); } },
  ville: { nom: 'La Ville', ciel: ['#ffb7a1', '#f0605a'], dessin: 'baleine', st: ['rouge', 'orange', 'jaune'], plat: 1, h: (r, u, v) => u % PW < 8 || v % PD < 8 ? 1 : 2, c: (r, u, v, y, n) => { const a = u % PW, b = v % PD; return n === 1 ? ((a === 4 && b >= 8 && b % 6 < 3) || (b === 4 && a >= 8 && a % 6 < 3) ? 'blanc' : 'sombre') : y < 1 ? 'sombre' : r.parc?.has((u / PW | 0) + 3 * (v / PD | 0)) && a > 9 && b > 9 && a < 46 && b < 30 ? 'clair' : 'gris'; },
    plan(r, R) { r.parc = new Set(); if (R() < .8) r.parc.add(R() * 9 | 0); const F = ['rouge', 'jaune', 'ciel', 'orange', 'rose', 'blanc', 'bleu', 'vert', 'violet'], tall = R() * 9 | 0; for (let q = 0; q < 9; q++) { const X = q % 3 * PW, Z = (q / 3 | 0) * PD, y = SOUS + 2; if (r.parc.has(q)) { for (const [a, b] of [[15, 15], [38, 15], [27, 24], [15, 25], [39, 25]]) poser(r, 'arbre', X + a, Z + b, 5, [.7 + R() * .2], { y }); continue; }
      let x = 10; while (x < 40) { const w = Math.min(47 - x, 7 + (R() * 6 | 0)); if (w < 7) break; const two = R() < .35, n = Math.min(12, q === tall ? 9 + (R() * 4 | 0) : 3 + (R() * 7 | 0)); if (two) for (const z of [10, 21]) poser(r, 'immeuble', X + x, Z + z, 14, [w, 9, 3 + (R() * 5 | 0), pick(R, F)], { y }); else poser(r, 'immeuble', X + x, Z + 10 + (R() * 3 | 0), 22, [w, 12 + (R() * 7 | 0), n, pick(R, F)], { y }); x += w + 2 + (R() * 3 | 0); }
      for (let k = 0; k < 3; k++) if (R() < .75) { const ry = R() < .5; poser(r, R() < .25 && !ry ? 'bus' : 'auto', ry ? X + 4 : X + 16 + R() * 22, ry ? Z + 14 + R() * 10 : Z + 4, 9, [pick(R, POP), +ry], { y: SOUS + 1 }); } } } },
  chateau: { nom: 'Le Château', ciel: ['#c7b6ff', '#7f63e6'], dessin: 'renard', st: ['jaune', 'rouge', 'violet'], h: (r, u, v, X, Z) => { const k = Math.max(Math.abs(u - 72) - 23, Math.abs(v - 44.5) - 18); return k > 0 && k < 5 ? 1 : k <= 0 ? 3 : 2 + n1(X * .06, Z * .06) * 3.2; }, c: (r, u, v, y, n, X, Z) => { const k = Math.max(Math.abs(u - 72) - 23, Math.abs(v - 44.5) - 18); return k > 0 && k < 5 ? 'eau' : y < n - 1 ? 'brun' : n1(X * .2, Z * .2 + 7) > .5 ? 'vert' : 'clair'; },
    plan(r, R) { poser(r, 'chateau', 72, 44, 40, [], { y: SOUS + 3, rl: 0 }); poser(r, 'dragon', 74, 79, 24, [], { rl: 0 }); semer(r, R, [3, 5], R => { const k = .85 + R() * .45; return R() < .6 ? [5 * k, 'sapin', k] : [5.6 * k, 'arbre', k]; }, (x, z, p) => Math.max(Math.abs(x - 72) - 29, Math.abs(z - 44) - 24) > p && !(Math.abs(x - 74) < 24 + p && Math.abs(z - 79) < 12 + p)); } },
  volcan: { nom: 'Le Volcan', ciel: ['#7ff0d8', '#12b5a6'], dessin: 'pieuvre', st: ['violet', 'nuit', 'ciel'], dv: (r, u, v, X, Z) => Math.hypot((u - 72) / 1.2, v - 48) + (n3(X * .12, Z * .12) - .5) * 7, h(r, u, v, X, Z) { const k = this.dv(r, u, v, X, Z); return k > 33 ? 1 + (n3(X * .15 + 40, Z * .1) > .62 ? 1 : 0) : k > 28 ? 2 : k > 23 ? 3 : 3 + Math.min(26, (23 - k) ** 1.32 * .72); },
    c(r, u, v, y, n, X, Z) { const q = this.dv(r, u, v, X, Z); return q > 33 ? (y ? 'ciel' : 'eau') : q > 27 ? 'sable' : q > 19 ? (n3(X * .2, Z * .2) > .5 ? 'vert' : 'clair') : y < n - 2 ? (q < 5 ? 'lave' : y < 3 ? 'roche' : 'brun') : (Math.sin(Math.atan2(v - 48, u - 72) * 5 + q * .35) > .72 && q < 17 ? 'lave' : n3(X * .3, Z * .3) > .55 ? 'sombre' : 'noir'); },
    plan(r, R) { poser(r, 'cratere', 72, 48, 6, [], { y: SOUS + 19 }); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + R() * .4, q = 26 + R() * 3; poser(r, 'palmier', 72 + Math.cos(a) * q * 1.2, 48 + Math.sin(a) * q, 9, [7 + (R() * 3 | 0)]); } poser(r, 'bateau', 20 + R() * 8, 14 + R() * 5, 12, [], { y: SOUS + 1 }); poser(r, 'baleine', 118 + R() * 8, 14 + R() * 4, 19, [], { y: SOUS }); poser(r, 'baleine', 20 + R() * 6, 80, 19, [], { y: SOUS }); if (R() < .6) poser(r, 'bateau', 122, 82, 12, [], { y: SOUS + 1 }); } },
  lune: { nom: 'La Lune', ciel: ['#3c2f8f', '#120d3a'], nuit: 1, dessin: 'terre', st: ['rouge', 'glace', 'violet'], h: (r, u, v, X, Z) => { let h = 3 + n2(X * .07, Z * .07) * 4; for (const [a, b, p] of r.cr) { const q = Math.hypot(u - a, v - b) / p; if (q < 1) h = 1 + q * q * 3; else if (q < 1.35) h += (1.35 - q) * 9; } return h; }, c: (r, u, v, y, n, X, Z) => { for (const [a, b, p] of r.cr) { const q = Math.hypot(u - a, v - b) / p; if (q < .9) return y < n - 1 ? 'sombre' : 'violet'; if (q < 1.3 && y >= n - 1) return 'blanc'; } return y < n - 2 ? 'sombre' : n2(X * .16, Z * .16) > .55 ? 'gris' : 'blanc'; },
    plan(r, R) { r.cr = [[24, 22, 12], [116, 70, 14], [92, 16, 8], [20, 76, 10], [130, 26, 9], [64, 84, 7]]; if (R() < .75) poser(r, 'fusee', 70, 46, 12); const lib = (x, z) => r.cr.every(([a, b, p]) => Math.hypot(x - a, z - b) > p * 1.45); for (const [a, b] of [r.cr[0], r.cr[1], r.cr[3]]) poser(r, 'martien', a, b, 6, [], { y: SOUS + 1 }); semer(r, R, [1, 3], R => { const q = R(); if (q < .4) { const p = 5 + R() * 3 | 0; return [p + 1, 'dome', p, 'glace']; } return q < .7 ? [6.5, 'rover'] : [5, 'martien']; }, lib); } },
  neige: { nom: 'La Banquise', ciel: ['#e8f6ff', '#8fbdf0'], dessin: 'pingouin', st: ['ciel', 'bleu', 'ciel'], h: (r, u, v, X, Z) => { const l = lac(r, u, v); return l < 1 ? 2 : 2 + n3(X * .045, Z * .045) ** 2 * 15; }, c: (r, u, v, y, n, X, Z) => lac(r, u, v) < 1 ? 'glace' : y < n - 1 ? (n > 8 && y > n - 4 ? 'pierre' : 'ciel') : n > 3 && n3(X * .2, Z * .2) > .62 ? 'glace' : 'blanc',
    plan(r, R) { r.lacs = [[40 + R() * 60, 40 + R() * 20, 17, 11]]; semer(r, R, [4, 6], R => { const q = R(), k = .85 + R() * .5; if (q < .55) return [5 * k, 'sapin', k, ['vert', 'blanc'], 'blanc']; if (q < .8) return [5, 'bonhomme', .8 + R() * .3]; return [8, 'igloo', 6]; }, (x, z) => lac(r, x, z) > 1.8); } },
  bonbon: { nom: 'La Confiserie', ciel: ['#ffd3ea', '#ff7fb8'], dessin: 'cupcake', st: ['violet', 'rose', 'blanc'], h: (r, u, v, X, Z) => 2 + n1(X * .06 + 50, Z * .06) * 4, c: (r, u, v, y, n, X, Z) => { const q = Math.floor(n1(X * .1, Z * .1 + 30) * 9); return y < n - 1 ? 'brun' : q % 3 === 0 ? 'blanc' : q % 3 === 1 ? 'rose' : 'violet'; },
    plan(r, R) { semer(r, R, [3, 5], R => { const q = R(); if (q < .45) { const p = 3.4 + R() * 1.8; return [p + 1, 'sucette', p, 6 + (R() * 6 | 0), pick(R, ['rouge', 'violet', 'vert', 'orange', 'ciel'])]; } if (q < .72) { const p = 6 + (R() * 4 | 0); return [p + 1, 'gateau', p, 3 + (R() * 2 | 0)]; } const k = .75 + R() * .4; return [6 * k, 'cornet', k, [pick(R, ['rose', 'blanc', 'clair']), pick(R, ['brun', 'violet', 'jaune'])]]; }); } },
};
/* ---------- les monuments de l'histoire, dans les neuf régions du départ ----------
   r : région autour du départ. o : [objet, x, z, rayon dégagé, sol, ...paramètres]. h : cœurs [x, z, couche au-dessus du sol]. b : ronds dégagés en plus [x, z, rayon]. En éclats dans la région. */
export const MON = [
  { r: [0, 0], o: [['lanterne', 72, 40, 7, 'orange']], h: [[72, 40, 3]], b: [[72, 55, 8.5]] },
  { r: [1, 0], o: [['cage', 13, 74, 6.5, 'clair', 'ciel'], ['cage', 35, 74, 6.5, 'clair', 'rose'], ['cage', 24, 86, 6.5, 'clair', 'violet']], h: [[13, 74, 5], [35, 74, 5], [24, 86, 5]] },
  { r: [0, -1], o: [['clocher', 74, 80, 11, 'gris']], h: [[74, 80, 23]] },
  { r: [-1, -1], o: [['givre', 105, 75, 5, 'blanc', .9], ['givre', 113, 87, 5, 'blanc', .8], ['givre', 121, 73, 5, 'blanc', 1], ['givre', 128, 87, 5, 'blanc', .9, 1], ['givre', 136, 76, 5, 'blanc', .8]], h: [[128, 87, 3]] },
  { r: [-1, 1], o: [['manege', 120, 16, 14.5, 'violet']], h: [[113, 15, 6], [127, 15, 6], [119, 8, 6], [120, 23, 6]] },
  { r: [0, 1], o: [['four', 24, 16, 13.5, 'sable']], h: [[24, 16, 3]] },
  { r: [1, -1], o: [['etoile', 9, 43, 4, 'gris', 6], ['etoile', 24, 38, 4, 'gris', 9], ['etoile', 39, 43, 4, 'gris', 6], ['etoile', 16, 57, 4, 'gris', 4], ['etoile', 33, 57, 4, 'gris', 4]], h: [[9, 43, 9], [24, 38, 12], [39, 43, 9], [16, 57, 7], [33, 57, 7]] },
  { r: [-1, 0], o: [['souffleur', 63, 80, 12, 'clair']], h: [[84, 80, 4], [68, 76, 2], [68, 83, 2]], b: [[84, 80, 9]] },
];
const NOMS = Object.keys(BIO), DEB = [['neige', 'ville', 'lune'], ['chateau', 'tapis', 'jardin'], ['bonbon', 'volcan', 'ville']]; // autour du départ : un échantillon de tout
export const HOME = [NPX / 2 + 1, NPZ / 2 + 1]; // parcelle centrale de la région de départ
const regs = new Map();
/** Décor et objets de la région rx, rz. */
export function region(rx, rz) {
  const key = rx * 8192 + rz; let r = regs.get(key); if (r) return r; const ax = rx - (NPX / 6 | 0), az = rz - (NPZ / 6 | 0), seed = hash(rx, rz, 5), R = rng(seed), bio = DEB[az + 1]?.[ax + 1] || NOMS[hash(rx, rz, 11) % NOMS.length]; r = { rx, rz, bio, B: BIO[bio], seed, o: [] }; r.B.plan(r, R); monument(r, ax, az); if (regs.size > 700) regs.delete(regs.keys().next().value); regs.set(key, r); return r;
}
/** Fait de la place et pose le monument de l'histoire. r.neuf : parcelles qui ne sont plus comme avant l'histoire. */
function monument(r, ax, az) {
  const m = MON.find(m => m.r[0] === ax && m.r[1] === az); if (!m) return; r.neuf = new Set(); const note = (x, z, a, b = a) => { for (let j = Math.floor((z - b) / PD); j <= (z + b) / PD; j++) for (let i = Math.floor((x - a) / PW); i <= (x + a) / PW; i++) if (i >= 0 && j >= 0 && i < 3 && j < 3) r.neuf.add(i + 3 * j); };
  const C = m.o.map(([, x, z, p]) => [x, z, p]); if (m.b) C.push(...m.b); r.o = r.o.filter(o => { let [x, z, p] = [o.x, o.z, o.rad]; if (o.k === 'immeuble') { x += o.a[0] / 2; z += o.a[1] / 2; p = Math.hypot(o.a[0], o.a[1]) / 2; } if (!C.some(([a, b, q]) => Math.hypot(a - x, b - z) < p + q)) return true; note(o.x, o.z, o.rad); return false; });
  for (const [k, x, z, p, sol, ...a] of m.o) { const y = SOUS + haut(r, x, z); r.o.push({ k: 'socle', x, z, rad: p, a: [p, sol], y, s: 1 }, { k, x, z, rad: k === 'souffleur' ? 29 : p, a, y, s: hash(r.seed, x, z) }); note(x, z, k === 'souffleur' ? 29 : p); } if (m.b) { const o = r.o.at(-1), s = r.o.at(-2).a[1]; for (const [x, z, p] of m.b) { r.o.splice(-1, 0, { k: 'socle', x, z, rad: p, a: [p, s], y: o.y, s: 1 }); note(x, z, p); } }
}
/** Les cœurs de l'histoire, chapitre par chapitre : position absolue en éclats, hauteur du bloc en couches. */
export const coeurs = () => coeurs.L ||= MON.map((m, c) => { const rx = (NPX / 6 | 0) + m.r[0], rz = (NPZ / 6 | 0) + m.r[1], r = region(rx, rz), O = m.o.map(o => r.o.find(q => q.k === o[0] && q.x === o[1] && q.z === o[2])); return m.h.map(([x, z, y], i) => ({ id: c + '.' + i, c, i, x: rx * RW + x, z: rz * RD + z, y: O.reduce((a, b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a).y + y })); });
/** Adresses des parcelles que l'histoire a changées : une partie d'avant l'histoire doit les reprendre à neuf. */
export const changees = () => MON.flatMap(m => { const rx = (NPX / 6 | 0) + m.r[0], rz = (NPZ / 6 | 0) + m.r[1]; return [...region(rx, rz).neuf].map(q => key(rx * 3 + q % 3, rz * 3 + (q / 3 | 0))); });
/** Couches de terrain (sans les strates) en u, v dans la région. Aux frontières, tous les décors rejoignent la même hauteur. */
function haut(r, u, v) { const X = r.rx * RW + u, Z = r.rz * RD + v, h = r.B.h(r, u, v, X, Z); if (r.B.plat) return h; const e = Math.min(u, RW - 1 - u, v, RD - 1 - v); if (e >= 9) return Math.max(1, Math.round(h)); const k = e / 9, b = 1 + n1(X * .05, Z * .05) * 1.6; return Math.max(1, Math.round(b + (h - b) * k * k * (3 - 2 * k))); }
export const regionOf = (px, pz) => region(px / 3 | 0, pz / 3 | 0), key = (px, pz) => px + ',' + pz;
/** Dessin caché sous une parcelle : celui du décor une fois sur trois, sinon une mosaïque. */
export const DESSINS = [...NOMS.map(n => ({ dessin: BIO[n].dessin })), ...[0, 1, 2, 3, 4].map(motif => ({ dessin: 'motif', motif }))];
export const dessinOf = (px, pz) => hash(px, pz, 3) % 3 === 0 || (px === HOME[0] && pz === HOME[1]) ? NOMS.indexOf(regionOf(px, pz).bio) : NOMS.length + hash(px, pz, 4) % 5;

/* ---------- une parcelle en blocs ---------- */
const BIG = [6, 7, 4, 5, 3, 8, 9, 1, 2, 0], BIGZ = [6, 4, 8, 7, 5, 3, 9, 1, 2, 0], BIGX = [7, 5, 9, 6, 4, 3, 8, 2, 1, 0];
/** Découpe des voxels en blocs, puis repère ce qui est caché, ce qui tient par le côté, et retire ce qui flotte. Avance par petits pas (yield). */
function* tile(V, seed, or, bombe, prisme) {
  const { W, D, H, v } = V, A = W * D, R = rng(seed), occ = new Int32Array(A * H), M = 12000, X = new Uint8Array(M), Y = new Uint8Array(M), Z = new Uint8Array(M), T = new Uint8Array(M), CO = new Uint8Array(M); let n = 0;
  const fits = (x, y, z, w, d, c) => { if (x + w > W || z + d > D) return false; for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) { const i = x + a + W * (z + b + D * y); if (v[i] !== c || occ[i]) return false; } return true; };
  for (let y = 0; y < H; y++) { let any = 0; for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const i = x + W * (z + D * y), c = v[i]; if (!c) continue; any = 1; if (occ[i] || n >= M) continue; const L = R() < .22 ? BIG : y & 1 ? BIGX : BIGZ, sk = R() < .3 ? 1 + (R() * 5 | 0) : 0; let t = 0; for (let k = sk; k < L.length; k++) if (fits(x, y, z, TYPES[L[k]][0], TYPES[L[k]][1], c)) { t = L[k]; break; }
    const [w, d] = TYPES[t]; X[n] = x; Y[n] = y; Z[n] = z; T[n] = t; CO[n] = c - 1; n++; for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) occ[x + a + W * (z + b + D * y)] = n; } if (!any && y > SOUS) break; if (y % 4 === 3) yield; }
  // appuis : 1 relié au sol par empilement, 2 accroché par le côté (pétale, aile, ou bord de parcelle)
  const g = new Uint8Array(n), q = [], up = (i, f) => { const [w, d] = TYPES[T[i]], b = X[i] + W * Z[i] + A * Y[i]; for (let e = 0; e < d; e++) for (let a = 0; a < w; a++) { const c = b + a + W * e; if (Y[i] + 1 < H && occ[c + A]) f(occ[c + A] - 1); if (Y[i] > 0 && occ[c - A]) f(occ[c - A] - 1); } };
  const cote = (i, f) => { const [w, d] = TYPES[T[i]], x = X[i], z = Z[i], b = A * Y[i]; let bord = 0; for (let a = 0; a < w; a++) { if (z > 0) f(occ[x + a + W * (z - 1) + b]); else bord = 1; if (z + d < D) f(occ[x + a + W * (z + d) + b]); else bord = 1; } for (let e = 0; e < d; e++) { if (x > 0) f(occ[x - 1 + W * (z + e) + b]); else bord = 1; if (x + w < W) f(occ[x + w + W * (z + e) + b]); else bord = 1; } return bord; };
  for (let i = 0; i < n && !Y[i]; i++) { g[i] = 1; q.push(i); } while (q.length) up(q.pop(), j => { if (!g[j]) { g[j] = 1; q.push(j); } }); yield;
  for (let i = 0; i < n; i++) if (!g[i]) { let t = 0; const b = cote(i, j => { if (j && g[j - 1]) t = 1; }); if (t || b) { g[i] = 2; q.push(i); while (q.length) { const k = q.pop(), f = j => { if (!g[j]) { g[j] = 2; q.push(j); } }; up(k, f); cote(k, j => { if (j) f(j - 1); }); } } }
  let m = 0; const lost = g.indexOf(0); if (lost >= 0) { const to = new Int32Array(n + 1); for (let i = 0; i < n; i++) if (g[i]) { X[m] = X[i]; Y[m] = Y[i]; Z[m] = Z[i]; T[m] = T[i]; CO[m] = CO[i]; g[m] = g[i]; to[i + 1] = ++m; } for (let i = 0; i < occ.length; i++) if (occ[i]) occ[i] = to[occ[i]]; n = m; } yield;
  const kind = new Uint8Array(n), side = new Uint8Array(n), st = new Uint8Array(n), bord = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = R(), pk = PAL[CO[i]].kind; if (pk) kind[i] = pk; else if (PAL[CO[i]].dur) kind[i] = K.DUR; else if (r < or) kind[i] = K.OR; else if (r < or + bombe) kind[i] = K.BOMBE; else if (r > 1 - prisme && T[i] > 2) kind[i] = K.PRISME; side[i] = g[i] === 2 ? 1 : 0;
    let see = 0; const [w, d] = TYPES[T[i]], b = X[i] + W * Z[i] + A * Y[i]; for (let e = 0; e < d && !see; e++) for (let a = 0; a < w; a++) { const c = b + a + W * e; if (Y[i] + 1 >= H || !occ[c + A] || (Y[i] > 0 && !occ[c - A])) { see = 1; break; } } if (cote(i, j => { if (!j) see = 1; })) bord[i] = 1; st[i] = see;
  }
  return { n, x: X.slice(0, n), y: Y.slice(0, n), z: Z.slice(0, n), ty: T.slice(0, n), col: CO.slice(0, n), kind, side, st, bord };
}
export function* genParcel(px, pz) {
  const r = regionOf(px, pz), ox = px % 3 * PW, oz = pz % 3 * PD, V = sculpt(PW, PD, WH, ox, oz), B = r.B, X0 = r.rx * RW, Z0 = r.rz * RD, st = B.st.map(c => ID[c]), A = PW * PD;
  for (let z = 0; z < PD; z++) { for (let x = 0; x < PW; x++) { const u = x + ox, v = z + oz, n = haut(r, u, v), i = x + PW * z; for (let y = 0; y < SOUS; y++) V.v[i + A * y] = st[y]; for (let y = 0; y < n; y++) V.v[i + A * (y + SOUS)] = ID[B.c(r, u, v, y, n, X0 + u, Z0 + v)]; } if (z % 12 === 11) yield; }
  for (const o of r.o) if (o.x + o.rad >= ox && o.x - o.rad <= ox + PW && o.z + o.rad >= oz && o.z - o.rad <= oz + PD) { V.R = rng(o.s); OBJ[o.k](V, o.x, o.z, o.y, ...o.a); yield; }
  const p = yield* tile(V, hash(px, pz, 7), .007, .0024, .0014); p.px = px; p.pz = pz; p.nom = B.nom; return p;
}

/* ---------- une parcelle vue de loin : gros blocs [x, z, largeur, profondeur, bas, haut, couleur, ombre] ---------- */
/** pas : taille des blocs du sol en éclats. Les coordonnées partent du coin de la parcelle. rel : hauteurs réelles si la parcelle est entamée. */
export function farParcel(px, pz, pas, rel) {
  const r = regionOf(px, pz), ox = px % 3 * PW, oz = pz % 3 * PD, out = [], X0 = r.rx * RW, Z0 = r.rz * RD, h = (u, v) => haut(r, Math.min(RW - 1, Math.max(0, Math.floor(u))), Math.min(RD - 1, Math.max(0, Math.floor(v))));
  for (let z = 0; z < PD; z += pas) for (let x = 0; x < PW; x += pas) { const u = Math.floor(ox + x + pas / 2), v = Math.floor(oz + z + pas / 2), n = h(u, v), s = h(u + pas, v + pas * .8) - n; let t = n + SOUS, c = r.B.c(r, u, v, n - 1, n, X0 + u, Z0 + v); if (rel) { let m = 0; for (let b = 0; b < pas; b++) for (let a = 0; a < pas; a++) m += Math.min(t, rel[x + a + PW * (z + b)]); m /= pas * pas; if (m < .4) continue; if (m < SOUS) c = r.B.st[Math.max(0, Math.ceil(m) - 1)]; t = m; } out.push(x, z, pas, pas, 0, t * BH, ID[c] - 1, s > pas * .5 ? .55 : 1); }
  for (const o of r.o) { if (pas > 8 && (o.k === 'fleur' || o.k === 'auto' || o.k === 'rover')) continue; if (o.x + o.rad < ox || o.x - o.rad > ox + PW || o.z + o.rad < oz || o.z - o.rad > oz + PD) continue; const L = SIL[o.k](...o.a), c0 = o.k === 'immeuble' && pas > 8 ? 2 : 99; let q = 0; for (const [cx, cz, w, d, a, b, c, c2] of L) { if (q++ >= c0) break; const x0 = Math.max(0, o.x + cx - w / 2 - ox), x1 = Math.min(PW, o.x + cx + w / 2 - ox), z0 = Math.max(0, o.z + cz - d / 2 - oz), z1 = Math.min(PD, o.z + cz + d / 2 - oz); if (x1 - x0 < .2 || z1 - z0 < .2) continue; if (rel && rel[Math.floor((x0 + x1) / 2) + PW * Math.floor((z0 + z1) / 2)] < o.y + (a + b) / 2) continue; out.push(x0, z0, x1 - x0, z1 - z0, (o.y + a) * BH, (o.y + b) * BH, ID[c] - 1 + (c2 ? 64 * ID[c2] : 0), 1); } }
  return new Float32Array(out);
}

/* ---------- titre : le nom du jeu en blocs, que l'on balaye pour commencer ---------- */
const F = { T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'] };
export const TITLE = { nom: 'Table rase', titre: 1, W: 62, D: 44, H: 36, ciel: ['#ffd84a', '#ff9d2e'], rim: '#ffffff' };
export function* genTitle() {
  const V = sculpt(62, 44, 36); V.box(0, 0, 0, 62, 1, 44, 'ciel'); V.box(0, 1, 5, 62, 33, 2, 'blanc'); for (let x = 0; x < 62; x += 6) V.box(x, 34, 5, 3, 2, 2, 'blanc');
  const put = (w, x0, y0, cs) => [...w].forEach((c, i) => F[c].forEach((r, b) => [...r].forEach((q, a) => { if (q === '1') V.box(x0 + i * 12 + a * 2, y0 - b * 2, 7, 2, 2, 2, cs[i % cs.length]); }))); put('TABLE', 1, 31, ['rouge', 'bleu', 'vert', 'orange', 'violet']); put('RASE', 7, 15, ['violet', 'orange', 'rouge', 'bleu']); return yield* tile(V, 2, 0, 0, 0);
}
/** Exécute un calcul par petits pas d'un seul coup. */
export const run = it => { let r; do r = it.next(); while (!r.done); return r.value; };
