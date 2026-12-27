// Les outils : un geste chacun. Et la règle commune : comment une brique saute, compte et en entraîne d'autres.
import { G, save, clamp, damp, lerp, rand, smooth, later, emit } from './state.js';
import { g, K, BH, TYPES, cx, cy, cz, take, support, ball, disc, ray, nearest, topAt, inside } from './grid.js';
import { launch, releaseRef, target } from './loose.js';
import { wave, shake, chips, ring, glow, cam, zones, zoneOf, zoneClean, zoneMid, colorOf, rayAt, view, U } from './gfx.js';
import { mdl } from './models.js';
import { SND, buzz } from './audio.js';

/* ---------- catalogue ---------- */
export const TOOLS = [
  { id: 'main', name: 'La main', cost: 0, hint: 'Glisse le doigt sur les briques', up: [{ n: 'Doigts', c: 40, m: 6 }, { n: 'Ricochet', c: 70, m: 6 }] },
  { id: 'pelle', name: 'La pelle', cost: 400, hint: 'Glisse pour pousser une vague de briques', up: [{ n: 'Largeur', c: 160, m: 7 }, { n: 'Profondeur', c: 260, m: 5 }] },
  { id: 'marteau', name: 'Le marteau', cost: 1700, hint: 'Touche pour frapper, garde le doigt pour marteler', up: [{ n: 'Rayon', c: 420, m: 7 }, { n: 'Répliques', c: 800, m: 4 }] },
  { id: 'aspirateur', name: 'L’aspirateur', cost: 4500, hint: 'Garde le doigt posé pour tout avaler', up: [{ n: 'Buse', c: 1000, m: 7 }, { n: 'Débit', c: 1200, m: 7 }] },
  { id: 'bille', name: 'La bille géante', cost: 9000, cd: 5, hint: 'Pose la bille et guide-la du doigt', up: [{ n: 'Taille', c: 2000, m: 6 }, { n: 'Élan', c: 2000, m: 6 }] },
  { id: 'dynamite', name: 'La dynamite', cost: 14000, cd: 7, hint: 'Pose tes bâtons, ils sautent à la suite', up: [{ n: 'Souffle', c: 3600, m: 6 }, { n: 'Bâtons', c: 3200, m: 5 }] },
  { id: 'tornade', name: 'La tornade', cost: 18000, cd: 12, hint: 'Promène la tornade du doigt', up: [{ n: 'Rayon', c: 6500, m: 6 }, { n: 'Durée', c: 6500, m: 6 }] },
  { id: 'trou', name: 'Le trou noir', cost: 22000, cd: 24, hint: 'Touche l’endroit à engloutir', up: [{ n: 'Appétit', c: 14000, m: 6 }, { n: 'Recharge', c: 12000, m: 6 }] },
];
export const tool = id => TOOLS.find(t => t.id === id), own = id => !!save.tools[id], lv = (id, k) => save.tools[id]?.[k] || 0;
export const upCost = (t, k) => { const u = t.up[k], l = lv(t.id, k); return l >= u.m ? null : Math.round(u.c * 1.85 ** l / 5) * 5; };
export const BOT = [1200, 3600, 10000, 24000, 48000], botCost = () => save.robots < 5 ? BOT[save.robots] : null, botVCost = () => save.robotV < 6 ? Math.round(800 * 1.9 ** save.robotV / 10) * 10 : null;
export const cd = {}; export const cdOf = id => { const t = tool(id); return !t.cd ? 0 : id === 'trou' ? t.cd * .86 ** lv('trou', 1) : t.cd; };

/* ---------- une brique saute ---------- */
const mult = () => 1 + Math.min(G.combo / 250, 2); export { mult };
let pend = new Uint8Array(0); const WQ = []; export const stats = { n: 0, t: 0, z: 0 };
export function resetPlay() { pend = new Uint8Array(g.n); WQ.length = 0; for (const k in cd) delete cd[k]; ACT.length = 0; stats.n = stats.t = stats.z = 0; G.combo = G.comboT = G.comboMax = 0; stopTool(); for (const s of mdl.sticks) s.visible = false; for (const k of ['main', 'pelle', 'marteau', 'aspirateur', 'bille', 'tornade', 'trou']) mdl[k].visible = false; bots.length = 0; }
export function gain(v) { v = Math.round(v); if (G.mode !== 'play') return; save.coins += v; save.total += v; }
/** Fait sauter la brique i. o : pow (puissance), force (passe outre la dureté), mode/ref (aspirée), soft, life. */
export function smash(i, vx, vy, vz, o = {}) {
  if (g.st[i] === 2) return false; const k = g.kind[i], x = cx(i), y = cy(i) + .6, z = cz(i);
  if (k === K.DUR && (o.pow || 1) < 2 && !o.force) { if (!o.mute && (G.t - (smash.tk || 0) > .09)) { smash.tk = G.t; SND.tink(x / 40); chips(x, y + .6, z, 3, [1, .9, .5], 7, 6); emit('hard'); } return false; }
  take(i); if (!o.bot) { G.combo++; G.comboT = .95; } if (G.combo > G.comboMax) G.comboMax = G.combo; stats.n++; gain((k === K.OR ? 25 : 1) * mult());
  const s = 1 / Math.sqrt(TYPES[g.ty[i]][0] * TYPES[g.ty[i]][1] * .25 + .75); launch(i, x, y, z, vx * s, vy * (.6 + s * .4), vz * s, o.spin ?? 9, o.life ?? rand(.5, .95), o.mode || 0, o.ref || null);
  SND.pop(G.combo, x / 40, o.soft ?? 1); buzz(o.bz ?? 7); if (!o.few || Math.random() < .3) chips(x, y, z, o.few ? 1 : 2, colorOf(i), 7, 8);
  if (k === K.OR) { SND.gold(x / 40); ring(x, y, z, 5, 0xffd23f, .5); glow(x, y + 1, z, 5, 0xffb020, .22); chips(x, y, z, 12, [1, .65, .08], 10, 13); emit('gold', { x, y, z, v: Math.round(25 * mult()) }); }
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
export function endActs() { for (const a of ACT) { a.dead = true; a.L?.stop?.(.4); if (a.ref) a.ref.dead = true; } ACT.length = 0; for (const k of ['bille', 'tornade', 'trou', 'main', 'pelle', 'marteau', 'aspirateur']) mdl[k].visible = false; for (const s of mdl.sticks) s.visible = false; }
export const busy = () => WQ.length > 0 || ACT.length > 0;
function runWQ() { for (let k = WQ.length - 1; k >= 0; k--) { const w = WQ[k]; if (w.t > G.t) continue; WQ[k] = WQ[WQ.length - 1]; WQ.pop(); pend[w.i] = 0; smash(w.i, w.vx, w.vy, w.vz, w.o); } }
/** Ce qui ne tient plus à rien s'éboule, du bas vers le haut. */
function collapse(L) { L = L.filter(i => !pend[i]); if (!L.length) return; let ym = 99, X = 0, Z = 0; for (const i of L) { ym = Math.min(ym, g.y[i]); X += cx(i); Z += cz(i); } X /= L.length; Z /= L.length; for (const i of L) { const dx = cx(i) - X, dz = cz(i) - Z; soon(i, (g.y[i] - ym) * .028 + Math.hypot(dx, dz) * .008 + rand(.05), dx * .5 + rand(-1.5, 1.5), rand(-1, 3), dz * .5 + rand(-1.5, 1.5), { force: 1, fall: 1, few: 1, soft: .7, life: rand(.7, 1.3), spin: 5 }); } if (L.length > 24) { SND.crumble(L.length); shake(clamp(L.length / 300, .15, .6)); buzz(25, 0); emit('collapse', L.length); } }

/* ---------- explosion ---------- */
export function boom(x, y, z, r, o = {}) {
  const k = o.k || 1; ball(x, y, z, r, (i, d) => { const dx = cx(i) - x, dy = cy(i) + .6 - y, dz = cz(i) - z, l = Math.hypot(dx, dy, dz) || 1, f = (1.15 - d / r) * 26 * k + 4; soon(i, d * .011, dx / l * f, Math.abs(dy) / l * f * .5 + rand(8, 18) * k, dz / l * f, { pow: 2, few: 1, bz: 0, life: rand(.55, 1.2), spin: 14 }); });
  wave(x, z, 1.5 * k); ring(x, y, z, r * 1.9, 0xffffff, .5); const gr = Math.min(r, 10); glow(x, y + 1, z, gr * 2.2, 0xff9838, .3); glow(x, y + 1, z, gr, 0xffffff, .14); chips(x, y, z, 26 * k, [1, .45, .08], 20, 18); shake(.62 * k + .15); cam.kick = k; G.hit = Math.max(G.hit, .035 * k); SND.boom(.75 * k, x / 40); buzz(40, 0); emit('boom');
}
/** Prisme : toutes les briques visibles de sa couleur s'en vont, en vague. */
function prism(i, x, y, z) { const c = g.col[i], L = []; for (let j = 0; j < g.n; j++) if (g.st[j] === 1 && g.col[j] === c && g.kind[j] < 2) L.push([Math.hypot(cx(j) - x, cz(j) - z), j]); L.sort((a, b) => a[0] - b[0]); for (const [d, j] of L.slice(0, 420)) soon(j, .12 + d * .018, rand(-3, 3), rand(12, 19), rand(-3, 3), { pow: 2, few: 1, bz: 5, life: rand(.4, .8) }); ring(x, y, z, 40, 0xffffff, 1.1, .8); glow(x, y + 1, z, 16, 0xffffff, .4); wave(x, z, 1); SND.tool(); emit('prism', Math.min(420, L.length)); }

/* ---------- gestes ---------- */
export const P = { down: false, sx: 0, sy: 0, lx: 0, ly: 0, h: null, dx: 0, dz: -1, still: 0, t: 0, fresh: false }; const ACT = [];
let loopS = null, ref = null, hov = null; const hit = (sx, sy) => { const r = rayAt(sx, sy); return ray(r.origin, r.direction); };
export function stopTool() { P.down = false; loopS?.stop(); loopS = null; if (ref) { const r = ref; ref = null; later(.35, () => { r.dead = true; }); r.f *= 1.6; } }
/** Prise franche : la brique touchée, puis tout ce qui entoure le doigt. */
function pinch(h, r, f) { let n = 0; if (h.i >= 0) n += f(h.i, 0) ? 1 : 0; ball(h.x, h.y - .3, h.z, r, (i, d) => { if (f(i, d)) n++; }); if (!n && h.i < 0) { let b = -1, m = 9; ball(h.x, .5, h.z, 2.3, (i, d) => { if (d < m) { m = d; b = i; } }); if (b >= 0) f(b, m); } return n; }
const size = { main: () => .55 + lv('main', 0) * .36, pelle: () => 4 + lv('pelle', 0) * .95, marteau: () => 4.7 + lv('marteau', 0) * .5, aspirateur: () => 4.6 + lv('aspirateur', 0) * .75, bille: () => 2.2 + lv('bille', 0) * .36, dynamite: () => 5.6 + lv('dynamite', 0) * .75, tornade: () => 5 + lv('tornade', 0) * .8, trou: () => 10 + lv('trou', 0) * 1.6 };
export { size };
const DO = {
  main: { stroke(h, dx, dz) { const r = G.mode === 'title' ? 2.6 : size.main(); pinch(h, r, (i, d) => smash(i, dx * 7 + rand(-3.5, 3.5), rand(11, 17), dz * 7 + rand(-3.5, 3.5), { rico: 1, life: rand(.35, .75) })); U.uF.value.set(h.x, h.z, r + 1.6, .22); }, still: .1 },
  pelle: { stroke(h, dx, dz) {
    const w = size.pelle(), dep = 1 + lv('pelle', 1), y0 = h.i >= 0 ? g.y[h.i] : 0, { W, D, occ, H } = g; let n = 0; if (!P.moved) return;
    for (let a = -w / 2; a <= w / 2; a += .5) for (let b = -.6; b <= .7; b += .65) { const c = Math.abs(a) / w * 1.8, X = Math.floor(h.x - dz * a + dx * (b - c) + W / 2), Z = Math.floor(h.z + dx * a + dz * (b - c) + D / 2); if (X < 0 || Z < 0 || X >= W || Z >= D) continue; for (let y = Math.min(H - 1, y0 + 1); y >= Math.max(0, y0 - dep + 1); y--) { const i = occ[X + W * (Z + D * y)] - 1; if (i >= 0 && smash(i, dx * rand(11, 21) - dz * a * .5, rand(7, 14), dz * rand(11, 21) + dx * a * .5, { few: 1, life: rand(.55, 1) })) n++; } }
    if (n > 5 && G.t - (this.t || 0) > .12) { this.t = G.t; SND.smp('impactGeneric_light_00' + (Math.random() < .5 ? 0 : 3), .3, rand(.7, .9), h.x / 40); shake(.12); } } },
  marteau: { down() { this.t = 0; this.tick(0); }, tick(dt) { // frappe tout de suite, puis en rythme
    this.t -= dt; if (this.t <= 0 && P.down && P.h) { this.t = .4; const s = this.s = { t: 0, h: { ...P.h } }; SND.whoosh(.16, 1.5); later(.1, () => this.slam(s.h)); } },
    slam(h0) { const h = P.down && P.h ? P.h : h0, r = size.marteau(), x = h.x, z = h.z, y = h.i >= 0 ? h.y : 0; this.hit = G.t; let n = 0;
      ball(x, y + r * .42, z, r * 1.06, (i, d) => { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1, f = (1.1 - d / r) * 16 + 5; n++; soon(i, d * .008, dx / l * f, rand(9, 19) * (1.15 - d / r * .5), dz / l * f, { pow: 2, few: 1, bz: 0, spin: 13 }); });
      wave(x, z, 1.25); ring(x, y, z, r * 1.7, 0xffffff, .42); chips(x, y, z, 14, [1, 1, 1], 14, 12); shake(.42); cam.kick = .7; G.hit = .045; SND.hammer(n ? 1 : .6, x / 40); buzz(30, 0);
      for (let q = 1; q <= lv('marteau', 1); q++) later(q * .13, () => { const R = r + q * 1.35; wave(x, z, .7); ring(x, y, z, R * 1.25, 0xffcb05, .4, .7); SND.thud(.8, x / 40); shake(.22); disc(x, z, R, 1, (i, d) => { if (d > R - 1.9) { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1; soon(i, rand(.05), dx / l * 9, rand(10, 16), dz / l * 9, { pow: 2, few: 1, bz: 0 }); } }); }); } },
  aspirateur: { down(h) { loopS = SND.loop(900, 1.1, .5, 0, 180); ref = { x: h.x, y: h.y + 4, z: h.z, eat: 1.7, f: 130, sw: 1.5, drag: 2.4, n: 0, on() { SND.coin(10); } }; this.b = 0; }, up() { SND.whoosh(.12, .7); }, tick(dt) {
    if (!P.down || !P.h || !ref) return; const h = P.h, r = size.aspirateur(), k = 1 - Math.exp(-14 * dt); ref.x = lerp(ref.x, h.x, k); ref.z = lerp(ref.z, h.z, k); ref.y = lerp(ref.y, Math.max(0, topAt(h.x, h.z)) * BH + 4.4, k); this.b = Math.min(60, this.b + (95 + lv('aspirateur', 1) * 40) * (1 + lv('aspirateur', 0) * .2) * dt); const L = []; disc(h.x, h.z, r, 1, (i, d) => { if (g.kind[i] !== K.DUR) L.push([d, i]); }); if (h.i >= 0 && !L.some(q => q[1] === h.i) && g.kind[h.i] !== K.DUR) L.push([0, h.i]); L.sort((a, b) => a[0] - b[0]); let n = Math.min(L.length, this.b | 0); this.b -= n; if (!L.length) this.b = 0; loopS?.set(1 + Math.min(.5, L.length / 90)); for (let q = 0; q < n; q++) { const i = L[q][1]; smash(i, rand(-3, 3), rand(3, 7), rand(-3, 3), { mode: 2, ref, few: 1, soft: .55, bz: 5 }); }
    U.uF.value.set(h.x, h.z, r, .55 + Math.sin(G.t * 40) * .08); shake(.06); } },
  bille: { down(h) { if (cd.bille > 0) return no(); const r = size.bille(); cd.bille = 1e9; ACT.push({ k: 'bille', x: h.x, z: h.z, y: 26, vy: -10, vx: 0, vz: 0, r, t: 5 + lv('bille', 1) * 1.1, fall: true }); SND.whoosh(.3, .8); } },
  dynamite: { down(h) { if (cd.dynamite > 0) return no(); let a = ACT.find(q => q.k === 'dyn'); if (!a) ACT.push(a = { k: 'dyn', L: [], t: 0 }); if (a.go || a.L.length >= 3 + lv('dynamite', 1)) return; a.L.push({ x: h.x, z: h.z, y: Math.max(h.y, 0), o: G.t }); a.t = 1; SND.thud(.5); SND.click(); buzz(12, 0); if (a.L.length >= 3 + lv('dynamite', 1)) a.t = .45; emit('sticks', 3 + lv('dynamite', 1) - a.L.length); } },
  tornade: { down(h) { if (cd.tornade > 0) return no(); if (ACT.some(q => q.k === 'tor')) return; cd.tornade = 1e9; ACT.push({ k: 'tor', x: h.x, z: h.z, vx: 0, vz: 0, t: 5 + lv('tornade', 1) * .9, a: 0, b: 0, lx: 0, lz: 0, L: SND.loop(420, .8, .9, .7) }); SND.whoosh(.4, .6); } },
  trou: { down(h) { if (cd.trou > 0) return no(); cd.trou = 1e9; const y = Math.max(0, topAt(h.x, h.z)) * BH + 8; ACT.push({ k: 'trou', x: h.x, z: h.z, y, t: 0, d: 0, ref: { x: h.x, y, z: h.z, eat: 2.4, f: 95, sw: 3.2, drag: 1.5, on() { } }, L: SND.loop(150, 1.4, 1.1, .35, 46) }); SND.sub(40, .6); } },
};
const no = () => { SND.nope(); emit('wait'); };
export function press(sx, sy) { const h = hit(sx, sy); if (!h) return; Object.assign(P, { down: true, sx, sy, lx: sx, ly: sy, h, still: 0, t: 0, moved: false, fresh: true }); const id = G.mode === 'title' ? 'main' : save.cur, d = DO[id]; d.down?.(h); d.stroke?.(h, 0, 0); }
export function drag(sx, sy) { P.sx = sx; P.sy = sy; }
export function release() { if (!P.down) return; DO[G.mode === 'title' ? 'main' : save.cur].up?.(); stopTool(); }
export const hover = (sx, sy) => { hov = sx === null ? null : { sx, sy }; };

/* ---------- objets autonomes : bille, dynamite, tornade, trou noir ---------- */
const LIVE = {
  bille(a, dt) {
    const m = mdl.bille; m.visible = true; const top = Math.max(0, topAt(a.x, a.z)) * BH, on = inside(a.x, a.z);
    if (a.fall) { a.vy -= 60 * dt; a.y += a.vy * dt; if (a.y < top + a.r) { a.fall = false; wave(a.x, a.z, 1.3); shake(.5); ring(a.x, top, a.z, a.r * 3, 0xffffff, .4); SND.hammer(.9, a.x / 40); buzz(30, 0); G.hit = .04; const c = Math.hypot(a.x, a.z) || 1, q = P.down ? 0 : 16; a.vx = -a.x / c * q; a.vz = -a.z / c * q; } }
    else {
      a.t -= dt; if (P.down && P.h && save.cur === 'bille') { const dx = P.h.x - a.x, dz = P.h.z - a.z, d = Math.hypot(dx, dz) || 1, f = Math.min(d, 9) * 15; a.vx += dx / d * f * dt; a.vz += dz / d * f * dt; } const q = Math.exp(-.35 * dt); a.vx *= q; a.vz *= q; const v = Math.hypot(a.vx, a.vz), mx = 40; if (v > mx) { a.vx *= mx / v; a.vz *= mx / v; } a.x += a.vx * dt; a.z += a.vz * dt; const bx = g.W / 2 - a.r * .6, bz = g.D / 2 - a.r * .6; let kn = 0; if (Math.abs(a.x) > bx) { a.x = Math.sign(a.x) * bx; kn = Math.abs(a.vx); a.vx *= -.92; } if (Math.abs(a.z) > bz) { a.z = Math.sign(a.z) * bz; kn = Math.max(kn, Math.abs(a.vz)); a.vz *= -.92; } if (kn > 5) { SND.thud(kn / 30, a.x / 40); shake(.25); ring(a.x, a.r, a.z, a.r * 2.4, 0xffffff, .3, .6); }
      a.vy -= 60 * dt; a.y += a.vy * dt; if (a.y < a.r) { if (a.vy < -14) { SND.thud(.6); shake(.2); } a.y = a.r; a.vy = 0; } let n = 0; ball(a.x, a.y, a.z, a.r + .5, i => { const dx = cx(i) - a.x, dz = cz(i) - a.z, l = Math.hypot(dx, dz) || 1; if (smash(i, dx / l * 12 + a.vx * .7, rand(8, 17), dz / l * 12 + a.vz * .7, { pow: 2, few: 1, bz: 6 })) n++; }); if (n) { const s = Math.max(.86, 1 - n * .0022); a.vx *= s; a.vz *= s; if (a.vy < 0) a.vy *= .3; shake(.1 + n * .012); }
      const wx = a.vz * dt / a.r, wz = -a.vx * dt / a.r, w = Math.hypot(wx, wz); if (w > 1e-5) { LIVE.ax ||= m.position.clone(); LIVE.q ||= m.quaternion.clone(); LIVE.q.setFromAxisAngle(LIVE.ax.set(wx / w, 0, wz / w), w); m.roll.quaternion.premultiply(LIVE.q); }
    }
    m.position.set(a.x, a.y, a.z); m.scale.setScalar(a.r * (a.t < .3 ? Math.max(.01, a.t / .3) : 1)); if (a.t <= 0) { m.visible = false; glow(a.x, a.y, a.z, a.r * 4, 0x80b0ff, .3); ring(a.x, a.r, a.z, a.r * 3, 0xffffff, .4); chips(a.x, a.y, a.z, 24, [.2, .5, 1], 14, 14); SND.zone(2); cd.bille = cdOf('bille'); return true; }
  },
  dyn(a, dt) {
    a.t -= dt; a.L.forEach((s, i) => { const m = mdl.sticks[i]; m.visible = !s.x0; const q = clamp((G.t - s.o) / .16, 0, 1); m.position.set(s.x, s.y + (1 - q) * 5, s.z); m.scale.setScalar(1.25 + (a.t < .3 && !a.go ? Math.sin(G.t * 60) * .1 : 0)); m.rotation.y = i * 1.3; m.spark.scale.setScalar(1.2 + Math.random() * 1.4); });
    if (a.t <= 0 && !a.go) { a.go = true; cd.dynamite = 1e9; a.L.forEach((s, i) => later(i * .19, () => { s.x0 = 1; boom(s.x, s.y + .6, s.z, size.dynamite(), { k: 1.1 }); })); a.e = G.t + a.L.length * .19 + .1; } if (a.go && G.t > a.e) { for (const s of mdl.sticks) s.visible = false; cd.dynamite = cdOf('dynamite'); return true; }
  },
  tor(a, dt) {
    const m = mdl.tornade, r = size.tornade(); m.visible = true; a.t -= dt; a.a = damp(a.a, a.t < .5 ? 0 : 1, 6, dt); let tx = a.x + Math.cos(G.t * 1.3) * 5, tz = a.z + Math.sin(G.t * 1.7) * 5; if (P.down && P.h && save.cur === 'tornade') { tx = P.h.x; tz = P.h.z; } const q = 1 - Math.exp(-3.4 * dt), ox = a.x, oz = a.z; a.x = clamp(lerp(a.x, tx, q), -g.W / 2, g.W / 2); a.z = clamp(lerp(a.z, tz, q), -g.D / 2, g.D / 2); if (dt) { a.lx = damp(a.lx, clamp(-(a.x - ox) / dt * .012, -.3, .3), 4, dt); a.lz = damp(a.lz, clamp(-(a.z - oz) / dt * .012, -.3, .3), 4, dt); }
    const y = Math.max(0, topAt(a.x, a.z)) * BH; a.y = damp(a.y ?? y, y, 6, dt); m.position.set(a.x, a.y, a.z); m.scale.set(r / 5.5 * a.a + .01, a.a + .01, r / 5.5 * a.a + .01); for (const u of m.shaders) u.L.value.set(a.lx, a.lz); a.b = Math.min(70, a.b + 260 * (1 + lv('tornade', 0) * .28) * dt); const L = []; if (a.t > .6) disc(a.x, a.z, r, 2, (i, d) => { L.push([d + Math.random() * 2, i]); }); L.sort((c, d) => c[0] - d[0]); const n = Math.min(L.length, a.b | 0); a.b -= n; for (let k = 0; k < n; k++) smash(L[k][1], 0, 5, 0, { pow: 2, mode: 3, ref: a, few: 1, soft: .5, bz: 5 }); U.uF.value.set(a.x, a.z, r * 1.2, .9 * a.a); shake(.14); if (a.t <= 0) { a.dead = true; a.L.stop(.6); m.visible = false; cd.tornade = cdOf('tornade'); return true; }
  },
  trou(a, dt) {
    const m = mdl.trou, R = size.trou(), T = 3.4; m.visible = true; a.t += dt; const e = a.t < .6 ? smooth(a.t / .6) : a.t > T ? Math.max(0, 1 - (a.t - T) * 5) : 1 + Math.min(.35, (a.ref.n || 0) * .0006); m.position.set(a.x, a.y, a.z); m.scale.setScalar(Math.max(.01, 2.1 * e)); m.rotation.y = a.t * .5; a.L.set(1 + a.t * .25); const r = R * smooth(clamp((a.t - .35) / 2, 0, 1)); cam.kick = -.6; shake(.16 + a.t * .06);
    if (a.t > .35 && a.t < T) { let n = 0; const L = []; ball(a.x, 0, a.z, r, i => { L.push(i); }); for (const i of L) { if (n > 34) break; if (Math.random() < .5 || L.length < 20) { const dx = cx(i) - a.x, dz = cz(i) - a.z, d = Math.hypot(dx, dz) || 1; smash(i, -dz / d * 11, rand(4, 9), dx / d * 11, { pow: 2, mode: 2, ref: a.ref, few: 1, soft: .45, bz: 5 }); n++; } } U.uF.value.set(a.x, a.z, R, 1.3); }
    if (a.t > T + .2) { m.visible = false; a.ref.dead = true; a.L.stop(.3); glow(a.x, a.y, a.z, 60, 0xffffff, .5); glow(a.x, a.y, a.z, 26, 0xb070ff, .6); ring(a.x, a.y, a.z, R * 2.2, 0xffffff, .8); wave(a.x, a.z, 2.4); chips(a.x, a.y, a.z, 60, [.75, .5, 1], 30, 24); shake(1); G.hit = .09; SND.boom(1, 0); buzz(80, 0); cd.trou = cdOf('trou'); return true; }
  },
};

/* ---------- robots ---------- */
const bots = []; function runBots(dt) {
  while (bots.length < save.robots && G.mode === 'play') { const a = bots.length * 2.1; bots.push({ x: Math.cos(a) * 4, z: Math.sin(a) * 4, y: 12, i: -1, r: 0, w: rand(.4) }); }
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
  if (P.down && dt > 0) {
    P.t += dt; const ex = P.sx - P.lx, ey = P.sy - P.ly, L = Math.hypot(ex, ey), n = Math.min(36, Math.ceil(L / 8));
    if (n) { P.still = 0; for (let k = 1; k <= n; k++) { const h = hit(P.lx + ex * k / n, P.ly + ey * k / n); if (!h) continue; const dx = h.x - P.h.x, dz = h.z - P.h.z, d = Math.hypot(dx, dz); if (d > .02) { const q = Math.min(1, d * .8); P.dx = lerp(P.dx, dx / d, q); P.dz = lerp(P.dz, dz / d, q); const l = Math.hypot(P.dx, P.dz) || 1; P.dx /= l; P.dz /= l; } if (L > 2.5) P.moved = true; P.h = h; T.stroke?.(h, P.dx, P.dz); } P.lx = P.sx; P.ly = P.sy; }
    else { const h = hit(P.sx, P.sy); if (h) { const mv = Math.hypot(h.x - P.h.x, h.z - P.h.z) > .4 && cam.auto; P.h = h; P.still += dt; if (T.still && P.still > T.still) { P.still = 0; T.stroke(h, 0, 0); } else if (mv) T.stroke?.(h, P.dx, P.dz); } }
  }
  T.tick?.(dt); for (let k = ACT.length - 1; k >= 0; k--) if (LIVE[ACT[k].k](ACT[k], dt)) ACT.splice(k, 1); runBots(dt); support(collapse); pose(dt, id);
}
/** Place l'outil visible sous le doigt (ou la souris). */
let sw = 0; function pose(dt, id) {
  const r = G.rdt, h = P.down ? P.h : hov && G.mode !== 'win' ? hit(hov.sx, hov.sy) : null, s = clamp(cam.d / 84, .5, 1.6); for (const k of ['main', 'pelle', 'marteau', 'aspirateur']) { const m = mdl[k], on = k === id && h && G.mode !== 'intro'; if (!on && m.visible) { m.k = (m.k || 0) - r * 7; if (m.k <= 0) m.visible = false; } else if (on) { if (!m.visible) { m.visible = true; m.k = .3; m.position.set(h.x, h.y, h.z); } m.k = Math.min(1, m.k + r * 9); } m.scale.setScalar(Math.max(.01, s * (m.k || .01))); }
  if (!h) return; const m = mdl[id]; if (!m || !['main', 'pelle', 'marteau', 'aspirateur'].includes(id)) return; const q = 1 - Math.exp(-(P.down ? 38 : 16) * r), y = h.y; m.position.x = lerp(m.position.x, h.x, q); m.position.z = lerp(m.position.z, h.z, q); m.position.y = lerp(m.position.y, y + (P.down ? 0 : 1.4), q);
  if (id === 'main') { m.rotation.x = Math.sin(G.t * 34) * (P.down ? .09 : 0); m.rotation.z = damp(m.rotation.z, P.down ? -P.dx * .25 : 0, 10, r); }
  else if (id === 'pelle') { const a = Math.atan2(-P.dx, -P.dz); let d = a - m.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); m.rotation.y += d * Math.min(1, r * 14); m.blade.scale.x = size.pelle() / s; m.rotation.x = 0; }
  else if (id === 'marteau') { const T = DO.marteau, k = size.marteau() / 4.7; m.scale.multiplyScalar(.75 + k * .3); const t = T.s ? (T.s.t += dt) : 9; let a = P.down ? .75 : .5; if (P.down && t < .1) a = lerp(1.15, 0, (t / .1) ** 2); else if (G.t - (T.hit || -9) < .07) a = 0; sw = t < .1 ? a : damp(sw, a, 14, r); m.arm.rotation.x = sw; }
  else { m.position.y = lerp(m.position.y, (P.down ? Math.max(0, topAt(h.x, h.z)) * BH + 2.6 : y + 3), q); m.rotation.set(Math.sin(G.t * 31) * (P.down ? .05 : 0), 0, Math.cos(G.t * 27) * (P.down ? .05 : 0)); }
}
