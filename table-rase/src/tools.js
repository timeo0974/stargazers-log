// Les outils : un geste chacun. Et la règle commune : comment une brique saute, compte et en entraîne d'autres.
import { G, save, clamp, damp, lerp, rand, smooth, later, emit } from './state.js';
import { g, K, BH, TYPES, cx, cy, cz, take, support, ball, disc, ray, nearest, topAt, inside } from './grid.js';
import { launch, releaseRef, target } from './loose.js';
import { wave, shake, chips, ring, glow, cam, zones, zoneOf, zoneClean, zoneMid, colorOf, rayAt, view, U, eye, pan } from './gfx.js';
import { mdl } from './models.js';
import { swing, muzzle } from './hands.js';
import { me, push } from './player.js';
import { SND, buzz } from './audio.js';

/* ---------- catalogue ---------- */
export const TOOLS = [
  { id: 'main', name: 'La main', cost: 0, hint: 'Garde % pour arracher les briques', up: [{ n: 'Doigts', c: 50, m: 6 }, { n: 'Ricochet', c: 70, m: 6 }] },
  { id: 'pelle', name: 'La pelle', cost: 450, hint: 'Garde % et avance : la pelle creuse une tranchée', up: [{ n: 'Largeur', c: 160, m: 7 }, { n: 'Profondeur', c: 260, m: 5 }] },
  { id: 'marteau', name: 'Le marteau', cost: 2000, hint: 'Garde % pour marteler sans arrêt', up: [{ n: 'Rayon', c: 420, m: 7 }, { n: 'Répliques', c: 800, m: 4 }] },
  { id: 'aspirateur', name: 'L’aspirateur', cost: 5000, hint: 'Garde % : tout vole vers toi, même de loin', up: [{ n: 'Buse', c: 1000, m: 7 }, { n: 'Débit', c: 1200, m: 7 }] },
  { id: 'bille', name: 'La bille géante', cost: 9500, cd: 8, hint: 'Lance la bille, garde % pour la guider du regard', up: [{ n: 'Taille', c: 2000, m: 6 }, { n: 'Élan', c: 2000, m: 6 }] },
  { id: 'dynamite', name: 'La dynamite', cost: 14000, cd: 11, hint: 'Lance tes bâtons, ils sautent à la suite', up: [{ n: 'Souffle', c: 3600, m: 6 }, { n: 'Bâtons', c: 3200, m: 5 }] },
  { id: 'tornade', name: 'La tornade', cost: 18500, cd: 18, hint: 'Lance-la, garde % pour la guider du regard', up: [{ n: 'Rayon', c: 6500, m: 6 }, { n: 'Durée', c: 6500, m: 6 }] },
  { id: 'trou', name: 'Le trou noir', cost: 23000, cd: 36, hint: 'Vise loin, lance, et regarde', up: [{ n: 'Appétit', c: 14000, m: 6 }, { n: 'Recharge', c: 12000, m: 6 }] },
];
export const tool = id => TOOLS.find(t => t.id === id), own = id => !!save.tools[id], lv = (id, k) => save.tools[id]?.[k] || 0;
export const upCost = (t, k) => { const u = t.up[k], l = lv(t.id, k); return l >= u.m ? null : Math.round(u.c * 1.85 ** l / 5) * 5; };
export const BOT = [1200, 3600, 10000, 24000, 48000], botCost = () => save.robots < 5 ? BOT[save.robots] : null, botVCost = () => save.robotV < 6 ? Math.round(800 * 1.9 ** save.robotV / 10) * 10 : null;
export const cd = {}; export const cdOf = id => { const t = tool(id); return !t.cd ? 0 : id === 'trou' ? t.cd * .86 ** lv('trou', 1) : t.cd; };

/* ---------- une brique saute ---------- */
const mult = () => 1 + Math.min(G.combo / 250, 2); export { mult };
let pend = new Uint8Array(0); const WQ = []; export const stats = { n: 0, t: 0, z: 0 };
export function resetPlay() { pend = new Uint8Array(g.n); WQ.length = 0; for (const k in cd) delete cd[k]; ACT.length = 0; stats.n = stats.t = stats.z = 0; G.combo = G.comboT = G.comboMax = 0; stopTool(); for (const s of mdl.sticks) s.visible = false; for (const k of ['main', 'bille', 'tornade', 'trou']) mdl[k].visible = false; bots.length = 0; }
export function gain(v) { v = Math.round(v); if (G.mode !== 'play') return; save.coins += v; save.total += v; }
/** Fait sauter la brique i. o : pow (puissance), force (passe outre la dureté), mode/ref (aspirée), soft, life. */
export function smash(i, vx, vy, vz, o = {}) {
  if (g.st[i] === 2) return false; const k = g.kind[i], x = cx(i), y = cy(i) + .6, z = cz(i);
  if (k === K.DUR && (o.pow || 1) < 2 && !o.force) { if (!o.mute && (G.t - (smash.tk || 0) > .09)) { smash.tk = G.t; SND.tink(pan(x, z)); chips(x, y + .6, z, 3, [1, .9, .5], 7, 6); emit('hard'); } return false; }
  take(i); if (!o.bot) { G.combo++; G.comboT = .95; } if (G.combo > G.comboMax) G.comboMax = G.combo; stats.n++; gain((k === K.OR ? 25 : 1) * mult());
  const s = 1 / Math.sqrt(TYPES[g.ty[i]][0] * TYPES[g.ty[i]][1] * .25 + .75); launch(i, x, y, z, vx * s, vy * (.6 + s * .4), vz * s, o.spin ?? 9, o.life ?? rand(.5, .95), o.mode || 0, o.ref || null);
  SND.pop(G.combo, pan(x, z), o.soft ?? 1); buzz(o.bz ?? 7); if (!o.few || Math.random() < .3) chips(x, y, z, o.few ? 1 : 2, colorOf(i), 7, 8);
  if (k === K.OR) { SND.gold(pan(x, z)); ring(x, y, z, 5, 0xffd23f, .5); glow(x, y + 1, z, 5, 0xffb020, .22); chips(x, y, z, 12, [1, .65, .08], 10, 13); emit('gold', { x, y, z, v: Math.round(25 * mult()) }); }
  else if (k === K.BOMBE) later(.09, () => boom(x, y, z, 6.4, { k: .8 })); else if (k === K.PRISME) prism(i, x, y, z);
  if (G.few) later(.055, () => chain(x, z)); else if (!o.fall && !o.mute) { const p = lv('main', 1) * .05; if (o.rico && Math.random() < p) later(.06, () => rico(x, y, z, 0)); }
  return true;
}
/** Fin de monde : les dernières briques partent en chaîne, de proche en proche. */
function chain(x, z) { const i = nearest(x, z); if (i < 0) return; const dx = cx(i) - x, dz = cz(i) - z; if (dx * dx + dz * dz < 100) smash(i, rand(-4, 4), rand(14, 20), rand(-4, 4), { force: 1 }); }
function rico(x, y, z, n) { let b = -1, m = 9; ball(x, y, z, 2.6, (i, d) => { if (d < m && g.kind[i] !== K.DUR) { m = d; b = i; } }); if (b >= 0) { const X = cx(b), Y = cy(b) + .6, Z = cz(b); smash(b, (X - x) * 3, rand(12, 17), (Z - z) * 3, { mute: 1 }); if (n < 7 && Math.random() < .35 + lv('main', 1) * .08) later(.055, () => rico(X, Y, Z, n + 1)); } }
/** Planifie une brique dans le futur proche (ondes, éboulements). */
const soon = (i, t, vx, vy, vz, o) => { if (pend[i]) return; pend[i] = 1; WQ.push({ i, t: G.t + t, vx, vy, vz, o }); };
/** Range bille, tornade et compagnie quand le monde est fini. */
export function endActs() { for (const a of ACT) { a.dead = true; a.L?.stop?.(.4); if (a.ref) a.ref.dead = true; } ACT.length = 0; for (const k of ['bille', 'tornade', 'trou', 'main']) mdl[k].visible = false; for (const s of mdl.sticks) s.visible = false; }
export const busy = () => WQ.length > 0 || ACT.length > 0;
function runWQ() { for (let k = WQ.length - 1; k >= 0; k--) { const w = WQ[k]; if (w.t > G.t) continue; WQ[k] = WQ[WQ.length - 1]; WQ.pop(); pend[w.i] = 0; smash(w.i, w.vx, w.vy, w.vz, w.o); } }
/** Ce qui ne tient plus à rien s'éboule, du bas vers le haut. */
function collapse(L) { L = L.filter(i => !pend[i]); if (!L.length) return; let ym = 99, X = 0, Z = 0; for (const i of L) { ym = Math.min(ym, g.y[i]); X += cx(i); Z += cz(i); } X /= L.length; Z /= L.length; for (const i of L) { const dx = cx(i) - X, dz = cz(i) - Z; soon(i, (g.y[i] - ym) * .028 + Math.hypot(dx, dz) * .008 + rand(.05), dx * .5 + rand(-1.5, 1.5), rand(-1, 3), dz * .5 + rand(-1.5, 1.5), { force: 1, fall: 1, few: 1, soft: .7, life: rand(.7, 1.3), spin: 5 }); } if (L.length > 24) { SND.crumble(L.length); shake(clamp(L.length / 300, .15, .6)); buzz(25, 0); emit('collapse', L.length); } }

/* ---------- explosion ---------- */
export function boom(x, y, z, r, o = {}) {
  const k = o.k || 1; ball(x, y, z, r, (i, d) => { const dx = cx(i) - x, dy = cy(i) + .6 - y, dz = cz(i) - z, l = Math.hypot(dx, dy, dz) || 1, f = (1.15 - d / r) * 26 * k + 4; soon(i, d * .011, dx / l * f, Math.abs(dy) / l * f * .5 + rand(8, 18) * k, dz / l * f, { pow: 2, few: 1, bz: 0, life: rand(.55, 1.2), spin: 14 }); });
  wave(x, z, 1.5 * k); ring(x, y, z, r * 1.9, 0xffffff, .5); const gr = Math.min(r, 10); glow(x, y + 1, z, gr * 1.7, 0xff9838, .26); glow(x, y + 1, z, gr * .8, 0xffffff, .12); chips(x, y, z, 26 * k, [1, .45, .08], 20, 18); { const d = Math.hypot(x - me.x, y - me.y, z - me.z), n = clamp(1.25 - d / 70, .3, 1); shake((.62 * k + .15) * n); cam.kick = k * n; if (o.push && d < r * 2) push(x, z, 24 * (1.1 - d / r / 2)); } G.hit = Math.max(G.hit, .035 * k); SND.boom(.75 * k, pan(x, z)); buzz(40, 0); emit('boom');
}
/** Prisme : toutes les briques visibles de sa couleur s'en vont, en vague. */
function prism(i, x, y, z) { const c = g.col[i], L = []; for (let j = 0; j < g.n; j++) if (g.st[j] === 1 && g.col[j] === c && g.kind[j] < 2) L.push([Math.hypot(cx(j) - x, cz(j) - z), j]); L.sort((a, b) => a[0] - b[0]); for (const [d, j] of L.slice(0, 420)) soon(j, .12 + d * .018, rand(-3, 3), rand(12, 19), rand(-3, 3), { pow: 2, few: 1, bz: 5, life: rand(.4, .8) }); ring(x, y, z, 40, 0xffffff, 1.1, .8); glow(x, y + 1, z, 16, 0xffffff, .4); wave(x, z, 1); SND.tool(); emit('prism', Math.min(420, L.length)); }

/* ---------- gestes ---------- */
export const P = { down: false, sx: 0, sy: 0, h: null, lh: null, dx: 0, dz: -1, still: 0, t: 0 }; const ACT = [];
let loopS = null, ref = null, hov = null; const O = { x: 0, y: 0, z: 0 }, N = { x: 0, y: 0, z: 0 };
/** Portée de chaque outil, en tenons. */
export const REACH = { main: 10.5, pelle: 11.5, marteau: 13, aspirateur: 24, bille: 80, dynamite: 75, tornade: 85, trou: 110 }; const NEAR = { main: 1, pelle: 1, marteau: 1, aspirateur: 1 };
/** Ce que vise le rayon o→d. De près, un petit coup de pouce attrape la brique la plus proche du viseur. */
function aim(o, d) {
  if (G.mode === 'title') return ray(o, d, 400); const id = save.cur, R = REACH[id], h = ray(o, d, R); if (h && h.i >= 0) return h;
  if (NEAR[id]) { const q = Math.min(h ? h.t : R, R) * .72; let b = -1, m = 1e9, T = 0; ball(o.x + d.x * q, o.y + d.y * q, o.z + d.z * q, R * .42, i => { if (g.st[i] !== 1) return; const x = cx(i) - o.x, y = cy(i) + .6 - o.y, z = cz(i) - o.z, t = x * d.x + y * d.y + z * d.z; if (t < .4 || t > R) return; const e = Math.hypot(x - d.x * t, y - d.y * t, z - d.z * t); if (e < 1.3 + t * .24 && e + t * .1 < m) { m = e + t * .1; b = i; T = t; } }); if (b >= 0) return { i: b, x: cx(b), y: cy(b) + .7, z: cz(b), t: T, nx: 0, ny: 1, nz: 0 }; return h; }
  if (h) return h; const x = clamp(o.x + d.x * 34, -g.W / 2 + 1, g.W / 2 - 1), z = clamp(o.z + d.z * 34, -g.D / 2 + 1, g.D / 2 - 1); return { i: -1, x, y: Math.max(0, topAt(x, z)) * BH, z, t: 34, nx: 0, ny: 1, nz: 0 };
}
const hit = (sx, sy) => { const r = rayAt(sx, sy); return aim(r.origin, r.direction); };
/** Pour le viseur : y a-t-il une brique à portée ? */
export const inReach = (sx, sy) => { const h = hit(sx, sy); return !!h && h.i >= 0 && (NEAR[save.cur] ? 1 : 2); };
export function stopTool() { P.down = false; loopS?.stop(); loopS = null; if (ref) { const r = ref; ref = null; later(.35, () => { r.dead = true; }); r.f *= 1.6; } }
/** Prise franche : la brique touchée, puis tout ce qui entoure le doigt. */
function pinch(h, r, f) { let n = 0; if (h.i >= 0) n += f(h.i, 0) ? 1 : 0; ball(h.x, h.y - .3, h.z, r, (i, d) => { if (f(i, d)) n++; }); if (!n && h.i < 0) { let b = -1, m = 9; ball(h.x, .5, h.z, 2.3, (i, d) => { if (d < m) { m = d; b = i; } }); if (b >= 0) f(b, m); } return n; }
const size = { main: () => .35 + lv('main', 0) * .24, pelle: () => 2.8 + lv('pelle', 0) * .6, marteau: () => 3.5 + lv('marteau', 0) * .4, aspirateur: () => 3.3 + lv('aspirateur', 0) * .5, bille: () => 1.8 + lv('bille', 0) * .3, dynamite: () => 4.6 + lv('dynamite', 0) * .6, tornade: () => 4 + lv('tornade', 0) * .7, trou: () => 8 + lv('trou', 0) * 1.4 };
export { size };
const DO = {
  main: { stroke(h, dx, dz) { const ti = G.mode === 'title', r = ti ? 2.9 : size.main(); if (!ti) { if (G.t - (this.w || 0) > .12) { this.w = G.t; swing('main'); } }
    const n = pinch(h, r, (i, d) => { const a = rand(-6, 6); return smash(i, dx * 4 + eye.rx * a, ti ? rand(5, 12) : rand(9, 15), ti ? rand(8, 20) : dz * 4 + eye.rz * a, { rico: 1, life: rand(.4, .8) }); }); if (!ti) { U.uF.value.set(h.x, h.z, r + 1.6, .2); if (!n && G.t - (this.v || 0) > .22) { this.v = G.t; SND.whoosh(.06, 1.9); } } }, still: .17, step: 1.5 },
  pelle: { stroke(h, dx, dz) { // une pelletée : plus la pelle est large, plus elle mord loin devant
    const w = size.pelle(), dep = 1 + lv('pelle', 1), wall = !h.ny, y0 = h.i >= 0 ? Math.max(0, Math.floor((h.y - h.ny * .3) / BH + 1e-3)) : 0, lo = Math.max(0, wall ? y0 - 1 : y0 - dep + 1), hi = Math.min(g.H - 1, wall ? y0 + dep : y0 + 1), { W, D, occ } = g; let n = 0; if (G.t - (this.w || 0) > .2) { this.w = G.t; swing('pelle'); SND.whoosh(.07, 1.3); }
    for (let a = -w / 2; a <= w / 2; a += .5) for (let b = -.7; b <= .9 + w * .4; b += .65) { const c = Math.abs(a) / w * 1.8, X = Math.floor(h.x - dz * a + dx * (b - c) + W / 2), Z = Math.floor(h.z + dx * a + dz * (b - c) + D / 2); if (X < 0 || Z < 0 || X >= W || Z >= D) continue; for (let y = hi; y >= lo; y--) { const i = occ[X + W * (Z + D * y)] - 1; if (i >= 0 && smash(i, dx * rand(7, 15) - dz * a * 1.7, rand(8, 15), dz * rand(7, 15) + dx * a * 1.7, { few: 1, life: rand(.55, 1) })) n++; } }
    U.uF.value.set(h.x + dx * 2, h.z + dz * 2, w * .6, .3); if (n > 5 && G.t - (this.t || 0) > .12) { this.t = G.t; SND.smp('impactGeneric_light_00' + (Math.random() < .5 ? 0 : 3), .3, rand(.7, .9), pan(h.x, h.z)); shake(.2); } }, still: .34, step: 2.4 },
  marteau: { down() { this.t = 0; this.tick(0); }, tick(dt) { // frappe tout de suite, puis en rythme
    this.t -= dt; if (this.t <= 0 && P.down) { this.t = .46; const h = P.h ? { ...P.h } : null; swing('marteau'); SND.whoosh(.16, 1.5); if (h) later(.1, () => this.slam(h)); } },
    slam(h0) { const h = P.down && P.h ? P.h : h0, r = size.marteau(), x = h.x + h.nx * r * .15, z = h.z + h.nz * r * .15, y = h.i >= 0 ? h.y : 0; let n = 0;
      ball(x, y + r * .12 * h.ny, z, r * 1.06, (i, d) => { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1, f = (1.1 - d / r) * 16 + 5; n++; soon(i, d * .008, dx / l * f, rand(9, 19) * (1.15 - d / r * .5), dz / l * f, { pow: 2, few: 1, bz: 0, spin: 13 }); });
      wave(x, z, 1.25); ring(x, y, z, r * 1.7, 0xffffff, .42); chips(x, y, z, 14, [1, 1, 1], 14, 12); shake(.46); cam.kick = 1; G.hit = .045; SND.hammer(n ? 1 : .6, pan(x, z)); buzz(30, 0);
      for (let q = 1; q <= lv('marteau', 1); q++) later(q * .13, () => { const R = r + q * 1.35; wave(x, z, .7); ring(x, y, z, R * 1.25, 0xffcb05, .4, .7); SND.thud(.8, pan(x, z)); shake(.22); disc(x, z, R, 1, (i, d) => { if (d > R - 1.9) { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1; soon(i, rand(.05), dx / l * 9, rand(10, 16), dz / l * 9, { pow: 2, few: 1, bz: 0 }); } }); }); } },
  aspirateur: { down() { loopS = SND.loop(900, 1.1, .5, 0, 180); ref = { x: 0, y: 0, z: 0, eat: 1.5, f: 150, sw: .9, drag: 2.6, n: 0, on() { SND.coin(10); } }; muzzle(ref); this.b = 0; }, up() { SND.whoosh(.12, .7); }, tick(dt) {
    if (!P.down || !ref) return; muzzle(ref); swing('aspirateur'); shake(.05); const h = P.h; if (!h) { loopS?.set(1); return; } const r = size.aspirateur(); this.b = Math.min(60, this.b + (34 + lv('aspirateur', 1) * 17) * (1 + lv('aspirateur', 0) * .15) * dt); const L = []; ball(h.x, h.y, h.z, r, (i, d) => { if (g.st[i] === 1 && g.kind[i] !== K.DUR) L.push([d, i]); }); if (h.i >= 0 && !L.length && g.kind[h.i] === K.DUR) smash(h.i, 0, 0, 0); L.sort((a, b) => a[0] - b[0]); const n = Math.min(L.length, this.b | 0); this.b -= n; if (!L.length) this.b = 0; loopS?.set(1 + Math.min(.5, L.length / 90)); for (let q = 0; q < n; q++) smash(L[q][1], rand(-3, 3), rand(3, 7), rand(-3, 3), { mode: 2, ref, few: 1, soft: .55, bz: 5 });
    U.uF.value.set(h.x, h.z, r, .4 + Math.sin(G.t * 40) * .07); } },
  bille: { down() { if (cd.bille > 0) return no(); const r = size.bille(), k = r + 1.6; cd.bille = 1e9; swing('bille'); ACT.push({ k: 'bille', x: clamp(eye.x + eye.fx * k, -g.W / 2 + r, g.W / 2 - r), z: clamp(eye.z + eye.fz * k, -g.D / 2 + r, g.D / 2 - r), y: Math.max(r, eye.y + eye.fy * 2), vy: 7 + eye.fy * 16, vx: eye.fx * 36, vz: eye.fz * 36, r, t: 5 + lv('bille', 1) * 1.1 }); SND.whoosh(.4, .7); SND.thud(.5); shake(.3); } },
  dynamite: { down(h) { if (cd.dynamite > 0) return no(); const mx = 3 + lv('dynamite', 1); let a = ACT.find(q => q.k === 'dyn'); if (a && (a.go || a.L.length >= mx)) return; if (!a) ACT.push(a = { k: 'dyn', L: [], t: 0 }); swing('dynamite'); const m = muzzle(), d = Math.hypot(h.x - m.x, h.z - m.z), f = .22 + d * .009; a.L.push({ x: h.x, z: h.z, y: Math.max(h.y, 0), o: G.t, f, m, u: 1.5 + d * .13 }); a.t = 1 + f; SND.whoosh(.2, 1.3); SND.click(); buzz(12, 0); if (a.L.length >= mx) a.t = .45 + f; emit('sticks', mx - a.L.length); } },
  tornade: { down(h) { if (cd.tornade > 0) return no(); if (ACT.some(q => q.k === 'tor')) return; cd.tornade = 1e9; swing('tornade'); ACT.push({ k: 'tor', x: h.x, z: h.z, vx: 0, vz: 0, t: 5 + lv('tornade', 1) * .9, a: 0, b: 0, lx: 0, lz: 0, L: SND.loop(420, .8, .9, .7) }); SND.whoosh(.4, .6); } },
  trou: { down(h) { if (cd.trou > 0) return no(); cd.trou = 1e9; swing('trou'); const y = Math.max(0, topAt(h.x, h.z)) * BH + 5.5; ACT.push({ k: 'trou', x: h.x, z: h.z, y, m: muzzle(), t: 0, d: 0, ref: { x: h.x, y, z: h.z, eat: 2.4, f: 95, sw: 3.2, drag: 1.5, on() { } }, L: SND.loop(150, 1.4, 1.1, .35, 46) }); SND.sub(40, .6); SND.whoosh(.3, .8); } },
};
const no = () => { SND.nope(); emit('wait'); };
const DD = { x: 0, y: 0, z: 0 }; /** Direction horizontale du regard (ou du doigt), pour savoir où pousser les briques. */
const flat = d => { const l = Math.hypot(d.x, d.z) || 1; P.dx = d.x / l; P.dz = d.z / l; };
export function press(sx, sy) { const r = rayAt(sx, sy), h = aim(r.origin, r.direction), id = G.mode === 'title' ? 'main' : save.cur; if (!h && G.mode === 'title') return; Object.assign(DD, { x: r.direction.x, y: r.direction.y, z: r.direction.z }); flat(DD); Object.assign(P, { down: true, sx, sy, h, still: 0, t: 0, lh: h }); const d = DO[id]; d.down?.(h); if (h) d.stroke?.(h, P.dx, P.dz); else if (NEAR[id] && id !== 'aspirateur' && id !== 'marteau') { swing(id); SND.whoosh(.08, 1.6); } }
export function drag(sx, sy) { P.sx = sx; P.sy = sy; }
export function release() { if (!P.down) return; DO[G.mode === 'title' ? 'main' : save.cur].up?.(); stopTool(); }
export const hover = (sx, sy) => { hov = sx === null ? null : { sx, sy }; };

/* ---------- objets autonomes : bille, dynamite, tornade, trou noir ---------- */
const LIVE = {
  bille(a, dt) {
    const m = mdl.bille; m.visible = true;
    a.t -= dt; if (P.down && P.h && save.cur === 'bille') { const dx = P.h.x - a.x, dz = P.h.z - a.z, d = Math.hypot(dx, dz) || 1, f = Math.min(d, 9) * 15; a.vx += dx / d * f * dt; a.vz += dz / d * f * dt; } const q = Math.exp(-.35 * dt); a.vx *= q; a.vz *= q; const v = Math.hypot(a.vx, a.vz), mx = 40; if (v > mx) { a.vx *= mx / v; a.vz *= mx / v; } a.x += a.vx * dt; a.z += a.vz * dt; const bx = g.W / 2 - a.r * .6, bz = g.D / 2 - a.r * .6; let kn = 0; if (Math.abs(a.x) > bx) { a.x = Math.sign(a.x) * bx; kn = Math.abs(a.vx); a.vx *= -.92; } if (Math.abs(a.z) > bz) { a.z = Math.sign(a.z) * bz; kn = Math.max(kn, Math.abs(a.vz)); a.vz *= -.92; } if (kn > 5) { SND.thud(kn / 30, pan(a.x, a.z)); shake(.25); ring(a.x, a.r, a.z, a.r * 2.4, 0xffffff, .3, .6); }
    a.vy -= 60 * dt; a.y += a.vy * dt; if (a.y < a.r) { if (a.vy < -14) { SND.thud(.6); shake(.2); } a.y = a.r; a.vy = 0; } let n = 0; ball(a.x, a.y, a.z, a.r + .5, i => { const dx = cx(i) - a.x, dz = cz(i) - a.z, l = Math.hypot(dx, dz) || 1; if (smash(i, dx / l * 12 + a.vx * .7, rand(8, 17), dz / l * 12 + a.vz * .7, { pow: 2, few: 1, bz: 6 })) n++; }); if (n) { const s = Math.max(.86, 1 - n * .0022); a.vx *= s; a.vz *= s; if (a.vy < 0) a.vy *= .3; shake(.1 + n * .012); }
    const wx = a.vz * dt / a.r, wz = -a.vx * dt / a.r, w = Math.hypot(wx, wz); if (w > 1e-5) { LIVE.ax ||= m.position.clone(); LIVE.q ||= m.quaternion.clone(); LIVE.q.setFromAxisAngle(LIVE.ax.set(wx / w, 0, wz / w), w); m.roll.quaternion.premultiply(LIVE.q); }
    m.position.set(a.x, a.y, a.z); m.scale.setScalar(a.r * (a.t < .3 ? Math.max(.01, a.t / .3) : 1)); if (a.t <= 0) { m.visible = false; glow(a.x, a.y, a.z, a.r * 4, 0x80b0ff, .3); ring(a.x, a.r, a.z, a.r * 3, 0xffffff, .4); chips(a.x, a.y, a.z, 24, [.2, .5, 1], 14, 14); SND.zone(2); cd.bille = cdOf('bille'); return true; }
  },
  dyn(a, dt) {
    a.t -= dt; a.L.forEach((s, i) => { const m = mdl.sticks[i]; m.visible = !s.x0; const q = clamp((G.t - s.o) / s.f, 0, 1); if (q >= 1 && !s.s) { s.s = 1; SND.thud(.5, pan(s.x, s.z)); } m.position.set(lerp(s.m.x, s.x, q), lerp(s.m.y, s.y, q) + Math.sin(q * Math.PI) * s.u, lerp(s.m.z, s.z, q)); m.rotation.x = q < 1 ? q * 9 : 0; m.scale.setScalar(.95 + (a.t < .3 && !a.go ? Math.sin(G.t * 60) * .1 : 0)); m.rotation.y = i * 1.3; m.spark.scale.setScalar(1.2 + Math.random() * 1.4); });
    if (a.t <= 0 && !a.go) { a.go = true; cd.dynamite = 1e9; a.L.forEach((s, i) => later(i * .19, () => { s.x0 = 1; boom(s.x, s.y + .6, s.z, size.dynamite(), { k: 1.1, push: 1 }); })); a.e = G.t + a.L.length * .19 + .1; } if (a.go && G.t > a.e) { for (const s of mdl.sticks) s.visible = false; cd.dynamite = cdOf('dynamite'); return true; }
  },
  tor(a, dt) {
    const m = mdl.tornade, r = size.tornade(); m.visible = true; a.t -= dt; a.a = damp(a.a, a.t < .5 ? 0 : 1, 6, dt); let tx = a.x + Math.cos(G.t * 1.3) * 5, tz = a.z + Math.sin(G.t * 1.7) * 5; if (P.down && P.h && save.cur === 'tornade') { tx = P.h.x; tz = P.h.z; } const q = 1 - Math.exp(-3.4 * dt), ox = a.x, oz = a.z; a.x = clamp(lerp(a.x, tx, q), -g.W / 2, g.W / 2); a.z = clamp(lerp(a.z, tz, q), -g.D / 2, g.D / 2); if (dt) { a.lx = damp(a.lx, clamp(-(a.x - ox) / dt * .012, -.3, .3), 4, dt); a.lz = damp(a.lz, clamp(-(a.z - oz) / dt * .012, -.3, .3), 4, dt); }
    const y = Math.max(0, topAt(a.x, a.z)) * BH; a.y = damp(a.y ?? y, y, 6, dt); m.position.set(a.x, a.y, a.z); m.scale.set(r / 5.5 * a.a + .01, a.a + .01, r / 5.5 * a.a + .01); for (const u of m.shaders) u.L.value.set(a.lx, a.lz); a.b = Math.min(70, a.b + 170 * (1 + lv('tornade', 0) * .28) * dt); const L = []; if (a.t > .6) disc(a.x, a.z, r, 2, (i, d) => { L.push([d + Math.random() * 2, i]); }); L.sort((c, d) => c[0] - d[0]); const n = Math.min(L.length, a.b | 0); a.b -= n; for (let k = 0; k < n; k++) smash(L[k][1], 0, 5, 0, { pow: 2, mode: 3, ref: a, few: 1, soft: .5, bz: 5 }); U.uF.value.set(a.x, a.z, r * 1.2, .9 * a.a); shake(.14); if (a.t <= 0) { a.dead = true; a.L.stop(.6); m.visible = false; cd.tornade = cdOf('tornade'); return true; }
  },
  trou(a, dt) {
    const m = mdl.trou, R = size.trou(), T = 3.4; m.visible = true; a.t += dt; const e = a.t < .6 ? smooth(a.t / .6) : a.t > T ? Math.max(0, 1 - (a.t - T) * 5) : 1 + Math.min(.35, (a.ref.n || 0) * .0006); { const q = Math.min(1, a.t / .35); m.position.set(lerp(a.m.x, a.x, q), lerp(a.m.y, a.y, q), lerp(a.m.z, a.z, q)); } m.scale.setScalar(Math.max(.01, 2.1 * e)); m.rotation.y = a.t * .5; a.L.set(1 + a.t * .25); const r = R * smooth(clamp((a.t - .35) / 2, 0, 1)); cam.kick = -.6; shake(.16 + a.t * .06);
    if (a.t > .35 && a.t < T) { let n = 0; const L = []; ball(a.x, 0, a.z, r, i => { L.push(i); }); for (const i of L) { if (n > 34) break; if (Math.random() < .5 || L.length < 20) { const dx = cx(i) - a.x, dz = cz(i) - a.z, d = Math.hypot(dx, dz) || 1; smash(i, -dz / d * 11, rand(4, 9), dx / d * 11, { pow: 2, mode: 2, ref: a.ref, few: 1, soft: .45, bz: 5 }); n++; } } U.uF.value.set(a.x, a.z, R, 1.3); }
    if (a.t > T + .2) { m.visible = false; a.ref.dead = true; a.L.stop(.3); glow(a.x, a.y, a.z, 34, 0xffffff, .4); glow(a.x, a.y, a.z, 20, 0xb070ff, .55); ring(a.x, a.y, a.z, R * 2.2, 0xffffff, .8); wave(a.x, a.z, 2.4); chips(a.x, a.y, a.z, 60, [.75, .5, 1], 30, 24); shake(1); G.hit = .09; SND.boom(1, 0); buzz(80, 0); cd.trou = cdOf('trou'); return true; }
  },
};

/* ---------- robots ---------- */
const bots = []; function runBots(dt) {
  while (bots.length < save.robots && G.mode === 'play') { const a = bots.length * 2.1; bots.push({ x: clamp(me.x + Math.cos(a) * 5, -g.W / 2 + 1, g.W / 2 - 1), z: clamp(me.z + Math.sin(a) * 5, -g.D / 2 + 1, g.D / 2 - 1), y: 12, i: -1, r: 0, w: rand(.4) }); }
  bots.forEach((b, n) => {
    const m = mdl.bots[n]; m.visible = G.mode === 'play'; b.w -= dt; if (b.i < 0 || g.st[b.i] === 2) { b.i = -1; if (b.w <= 0) { b.w = .1; b.i = nearest(b.x, b.z, i => (g.kind[i] === K.DUR ? 1e6 : 0) + (bots.some(q => q !== b && q.i === i) ? 900 : 0) + ((i * 7919 + n * 131) % 17)); if (b.i >= 0 && g.kind[b.i] === K.DUR) b.i = -1; } }
    if (b.i >= 0) { const dx = cx(b.i) - b.x, dz = cz(b.i) - b.z, d = Math.hypot(dx, dz), v = 7 + save.robotV * 2.4; let q = Math.atan2(dx, dz) - b.r; q = Math.atan2(Math.sin(q), Math.cos(q)); b.r += q * Math.min(1, dt * 12); if (d > .8) { const s = Math.min(d, v * dt); b.x += dx / d * s; b.z += dz / d * s; } else if (b.w <= 0) { b.w = .42 * .82 ** save.robotV; b.h = 1; smash(b.i, rand(-3, 3), rand(10, 15), rand(-3, 3), { few: 1, soft: .4, bz: 0, bot: 1 }); b.i = -1; } }
    b.h = damp(b.h || 0, 0, 9, dt); b.y = damp(b.y, Math.max(0, topAt(b.x, b.z)) * BH, 14, dt); m.position.set(b.x, b.y + Math.abs(Math.sin(G.t * 11 + n)) * .16, b.z); m.rotation.set(b.h * .5, b.r, Math.sin(G.t * 11 + n) * .06); m.scale.setScalar(1.15);
  }); for (let n = bots.length; n < 5; n++) mdl.bots[n].visible = false;
}

/* ---------- carreaux propres ---------- */
g.onBare = (x, z) => { const k = zoneOf(x, z); if (--zones.left[k]) return; zoneClean(k); stats.z++; if (G.mode === 'title') return; const [a, b] = zoneMid(k), v = Math.round(12 + g.n / 260); gain(v); SND.zone(stats.z); ring(a, .1, b, zones.s, 0xffffff, .6, .7); emit('zone', { x: a, z: b, v }); };

/* ---------- à chaque image ---------- */
export function update(dt) {
  runWQ(); if (G.comboT > 0 && (G.comboT -= dt) <= 0) { emit('combo', G.combo); G.combo = 0; } for (const k in cd) if (cd[k] > 0 && cd[k] < 1e8) { cd[k] -= dt; if (cd[k] <= 0) emit('ready', k); } if (G.mode === 'play') stats.t += G.rdt;
  U.uF.value.w *= Math.exp(-12 * dt); const id = G.mode === 'title' ? 'main' : save.cur, T = DO[id];
  if (P.down && dt > 0) { // entre deux images, on échantillonne tout l'arc balayé par le regard ou le doigt
    P.t += dt; const r = rayAt(P.sx, P.sy), a = DD.x, b = DD.y, c = DD.z, e = r.direction, w = Math.acos(clamp(a * e.x + b * e.y + c * e.z, -1, 1)), n = clamp(Math.ceil(w / (G.mode === 'title' ? .014 : .05)), 1, 14); O.x = r.origin.x; O.y = r.origin.y; O.z = r.origin.z; const ex = e.x, ey = e.y, ez = e.z; P.still += dt; let got = null;
    for (let k = 1; k <= n; k++) { const q = k / n; N.x = lerp(a, ex, q); N.y = lerp(b, ey, q); N.z = lerp(c, ez, q); const l = Math.hypot(N.x, N.y, N.z); N.x /= l; N.y /= l; N.z /= l; const h = aim(O, N); if (!h) continue; got = P.h = h; if (!T.stroke) continue; flat(N); const o = P.lh, mv = o ? Math.hypot(h.x - o.x, h.y - o.y, h.z - o.z) : 9; if (mv > T.step || P.still > T.still) { P.still = 0; P.lh = h; T.stroke(h, P.dx, P.dz); } }
    if (!got) { P.h = null; if (T.stroke && P.still > T.still * 1.6) { P.still = 0; swing(id); } } DD.x = ex; DD.y = ey; DD.z = ez;
  }
  T.tick?.(dt); for (let k = ACT.length - 1; k >= 0; k--) if (LIVE[ACT[k].k](ACT[k], dt)) ACT.splice(k, 1); runBots(dt); support(collapse); pose(dt);
}
/** Écran-titre : le gant suit le doigt (ou la souris) sur le mur. */
function pose(dt) {
  const r = G.rdt, m = mdl.main, h = G.mode !== 'title' ? null : P.down ? P.h : hov ? hit(hov.sx, hov.sy) : null; if (!h) { m.visible = false; return; } if (!m.visible) { m.visible = true; m.position.set(h.x, h.y, h.z + 2); } const q = 1 - Math.exp(-(P.down ? 38 : 14) * r); m.scale.setScalar(1.15); m.position.x = lerp(m.position.x, h.x, q); m.position.y = lerp(m.position.y, h.y, q); m.position.z = lerp(m.position.z, h.z + (P.down ? .2 : 2), q); m.rotation.set(.5 + Math.sin(G.t * 34) * (P.down ? .09 : 0), 0, 0);
}
/** L'objet à lancer est-il en main ? */
export const ready = id => !(cd[id] > 0) && !(id === 'dynamite' && ACT.some(a => a.k === 'dyn' && (a.go || a.L.length >= 3 + lv('dynamite', 1))));
