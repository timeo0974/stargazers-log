// Les outils : un geste chacun. Et la règle commune : comment un bloc saute, compte et en entraîne d'autres.
import { G, save, clamp, damp, lerp, rand, smooth, later, emit, on } from './state.js';
import { g, K, BH, TYPES, cx, cy, cz, take, support, ball, disc, ray, nearest, topAt, slotOf, eachVisible } from './grid.js';
import { launch, releaseRef, target } from './loose.js';
import { wave, shake, chips, ring, glow, bolt, cam, zones, zoneOf, zoneClean, zoneMid, colorOf, rayAt, view, U, eye, pan } from './gfx.js';
import { TOOLS, tool, lv, evo, sk, eq, FX, niveau } from './progres.js';
import { mdl } from './models.js';
import { swing, muzzle } from './hands.js';
import { me, push } from './player.js';
import { SND, buzz, vib } from './audio.js';

export const cd = {}, cdOf = id => { const t = tool(id); return !t.cd ? 0 : t.cd * FX.attente() * (id === 'trou' ? .93 ** lv('trou', 1) : 1); };

/* ---------- un bloc saute ---------- */
let pend = new Uint8Array(0), niv = 0; const WQ = []; export const stats = { n: 0, z: 0 }, C = { seisme: 0, pluie: 0, foudre: 0, dozer: 0, radar: 0, fev: 0 };
export function resetPlay() { endActs(); if (G.fev > 0) emit('fievre', false); pend = new Uint8Array(g.n); WQ.length = 0; for (const k in cd) delete cd[k]; stats.n = stats.z = 0; for (const k in C) C[k] = 0; niv = niveau(); G.fev = 0; G.combo = G.comboT = G.comboMax = 0; stopTool(); bots.length = 0; }
const hide = () => { for (const m of [mdl.main, ...mdl.billes, ...mdl.tornades, mdl.trou, ...mdl.sticks]) m.visible = false; };
export function gain(v) { if (G.mode === 'title') return 0; v *= FX.or(); save.coins += v; save.total += v; return v; }
/** Presque vide : les derniers blocs d'une parcelle partent en chaîne. */
export const presque = s => s.left > 0 && s.left <= Math.max(14, s.n * .025);
/** Fait sauter le bloc i. o : pow (puissance), force (passe outre la dureté), mode/ref (aspirée), soft, life. */
export function smash(i, vx, vy, vz, o = {}) {
  if (g.st[i] === 2) return false; let k = g.kind[i]; const x = cx(i), y = cy(i) + .6, z = cz(i), jeu = G.mode !== 'title'; // une explosion qui finit pendant la fête compte aussi
  if (k === K.DUR && (o.pow || 1) < 2 && !o.force && !sk('dur')) { if (!o.mute && (G.t - (smash.tk || 0) > .09)) { smash.tk = G.t; SND.tink(pan(x, z)); chips(x, y + .6, z, 3, [1, .9, .5], 7, 6); buzz(4); emit('hard'); } return false; }
  if (jeu && k === K.COEUR && !o.fall && !cogne(i, x, y, z, o)) return false;
  if (jeu && k === K.N && sk('filon') && Math.random() < sk('filon') / 400) k = K.OR;
  take(i); if (!o.bot) { G.combo++; G.comboT = FX.serie(); if (G.combo > G.comboMax) G.comboMax = G.combo; } stats.n++; if (jeu) save.n++; const v = gain((k === K.OR ? 20 : 1) * (o.bot ? 1 : FX.mult()));
  const s = 1 / Math.sqrt(TYPES[g.ty[i]][0] * TYPES[g.ty[i]][1] * .25 + .75); launch(i, x, y, z, vx * s, vy * (.6 + s * .4), vz * s, o.spin ?? 9, o.life ?? rand(.5, .95), o.mode || 0, o.ref || null);
  SND.pop(G.combo, pan(x, z), o.soft ?? 1); if (!o.bot) buzz(o.bz ?? 7); if (!o.few || Math.random() < .3) chips(x, y, z, o.few ? 1 : 2, colorOf(i), 7, 8);
  if (k === K.OR) { SND.gold(pan(x, z)); ring(x, y, z, 5, 0xffd23f, .5); glow(x, y + 1, z, 5, 0xffb020, .22); chips(x, y, z, 12, [1, .65, .08], 10, 13); if (!o.bot) vib('or'); emit('gold', { x, y, z, v }); }
  else if (k === K.BOMBE) later(.09, (x, z) => boom(x, y, z, 6.4, { k: .8 }), x, z); else if (k === K.PRISME) prism(g.col[i], x, y, z);
  if (!jeu) return true; const S = slotOf(i); if (presque(S)) { const k = S.k; later(.055, (x, z) => { if (S.k === k) chain(S, x, z); }, x, z); }
  if (!o.fall && !o.bot) { const q = Math.random; if (!o.mute && q() < sk('ricochet') * .03) later(.06, (x, z) => rico(x, y, z, 0), x, z); if (k === K.N && sk('explosif') && q() < sk('explosif') / 700) later(.12, (x, z) => boom(x, y, z, 4.6, { k: .55 }), x, z); if (sk('couleur') && q() < sk('couleur') / 3000) prism(g.col[i], x, y, z); }
  return true;
}
/** Un cœur résiste : il faut cinq coups, de plus en plus forts. On l'oublie cinq secondes, il se referme. */
const TOC = { i: -1, n: 0, t: 0 };
function cogne(i, x, y, z, o) {
  if (TOC.i !== i || G.t - TOC.t > 5) { TOC.i = i; TOC.n = 0; TOC.t = -1; } if (G.t - TOC.t < .3) return false; TOC.t = G.t; TOC.n += o.force ? 5 : (o.pow || 1) >= 2 ? 2 : 1; const n = TOC.n; if (n >= 5) { TOC.i = -1; return true; }
  SND.fele(n, pan(x, z)); ring(x, y, z, 2.5 + n * 1.4, 0xffd87a, .35); glow(x, y, z, 5 + n * 3, 0xffc860, .3); chips(x, y + .5, z, 5 + n * 4, [1, .75, .25], 8 + n * 2, 10); shake(.06 + n * .05); G.hit = Math.max(G.hit, .02 + n * .009); U.uF.value.set(x, z, 2.4 + n * .5, .3 + n * .1); vib('coup'); emit('cogne', n); return false;
}
/** Les derniers blocs d'une parcelle, de proche en proche. */
function chain(S, x, z) { if (!S.p) return; const i = nearest(x, z, i => slotOf(i) === S, 11); if (i >= 0) smash(i, rand(-4, 4), rand(14, 20), rand(-4, 4), { force: 1 }); }
function rico(x, y, z, n) { let b = -1, m = 9; ball(x, y, z, 2.6, (i, d) => { if (d < m && g.kind[i] !== K.DUR) { m = d; b = i; } }); if (b >= 0) { const X = cx(b), Y = cy(b) + .6, Z = cz(b); smash(b, (X - x) * 3, rand(12, 17), (Z - z) * 3, { mute: 1 }); if (n < 9 && Math.random() < .62) later(.055, (x, z) => rico(x, Y, z, n + 1), X, Z); } }
/** Planifie un bloc dans le futur proche (ondes, éboulements). */
const soon = (i, t, vx, vy, vz, o) => { if (pend[i]) return; pend[i] = 1; WQ.push({ i, t: G.t + t, vx, vy, vz, o }); };
/** Range bille, tornade et compagnie. */
export function endActs() { for (const a of ACT) { a.dead = true; a.L?.stop?.(.4); if (a.ref) a.ref.dead = true; if (cd[a.id] > 1e8) cd[a.id] = cdOf(a.id); } ACT.length = 0; hide(); }
/* La fenêtre glisse : une parcelle s'en va, le reste change de coordonnées. */
const perd = i => { if (g.st[i] !== 2) { take(i); save.n++; gain(1); } };
on('leave', S => { for (let k = WQ.length - 1; k >= 0; k--) if (slotOf(WQ[k].i) === S) { const i = WQ[k].i; WQ[k] = WQ[WQ.length - 1]; WQ.pop(); perd(i); } support(L => L.forEach(perd)); pend.fill(0, S.s * g.CAP, (S.s + 1) * g.CAP); for (const b of bots) if (b.i >= 0 && slotOf(b.i) === S) b.i = -1; });
on('shift', d => { const S = new Set(), f = o => { if (!o || S.has(o)) return; S.add(o); o.x -= d.x; o.z -= d.z; }; for (const a of ACT) { f(a); f(a.ref); f(a.m); if (Array.isArray(a.S)) for (const s of a.S) { f(s); f(s.m); } } f(ref); f(P.h); f(P.lh); for (const b of bots) f(b); });
export const busy = () => WQ.length > 0 || ACT.length > 0;
function runWQ() { for (let k = WQ.length - 1; k >= 0; k--) { const w = WQ[k]; if (w.t > G.t) continue; WQ[k] = WQ[WQ.length - 1]; WQ.pop(); pend[w.i] = 0; smash(w.i, w.vx, w.vy, w.vz, w.o); } }
/** Ce qui ne tient plus à rien s'éboule, du bas vers le haut. */
function collapse(L) { L = L.filter(i => !pend[i]); if (!L.length) return; let ym = 99, X = 0, Z = 0; for (const i of L) { ym = Math.min(ym, g.y[i]); X += cx(i); Z += cz(i); } X /= L.length; Z /= L.length; for (const i of L) { const dx = cx(i) - X, dz = cz(i) - Z; soon(i, (g.y[i] - ym) * .028 + Math.hypot(dx, dz) * .008 + rand(.05), dx * .5 + rand(-1.5, 1.5), rand(-1, 3), dz * .5 + rand(-1.5, 1.5), { force: 1, fall: 1, few: 1, soft: .7, life: rand(.7, 1.3), spin: 5 }); } if (L.length > 24) { SND.crumble(L.length); shake(clamp(L.length / 300, .15, .6)); vib('coup'); emit('collapse', L.length); } }

/* ---------- explosion ---------- */
export function boom(x, y, z, r, o = {}) {
  const k = o.k || 1; ball(x, y, z, r, (i, d) => { const dx = cx(i) - x, dy = cy(i) + .6 - y, dz = cz(i) - z, l = Math.hypot(dx, dy, dz) || 1, f = (1.15 - d / r) * 26 * k + 4; soon(i, d * .011, dx / l * f, Math.abs(dy) / l * f * .5 + rand(8, 18) * k, dz / l * f, { pow: 2, few: 1, bz: 0, life: rand(.55, 1.2), spin: 14 }); });
  wave(x, z, 1.5 * k); ring(x, y, z, r * 1.9, 0xffffff, .5); const gr = Math.min(r, 10); glow(x, y + 1, z, gr * 1.7, 0xff9838, .26); glow(x, y + 1, z, gr * .8, 0xffffff, .12); chips(x, y, z, 26 * k, [1, .45, .08], 20, 18); { const d = Math.hypot(x - me.x, y - me.y, z - me.z), n = clamp(1.25 - d / 70, .3, 1); shake((.62 * k + .15) * n); cam.kick = k * n; if (o.push && d < r * 2) push(x, z, 24 * (1.1 - d / r / 2)); } G.hit = Math.max(G.hit, .035 * k); SND.boom(.75 * k, pan(x, z)); vib(k > .7 ? 'boom' : 'coup'); emit('boom');
}
/** Un cœur s'ouvre : la paille autour de lui s'ouvre en douceur, du centre vers le bord. */
export function eclot(x, y, z, r) { ball(x, y, z, r, (i, d) => { if (g.kind[i] === K.COEUR) return; const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1; soon(i, .12 + d * .055, dx / l * rand(4, 9), rand(12, 20), dz / l * rand(4, 9), { pow: 2, force: 1, few: 1, bz: 0, spin: 9, life: rand(.7, 1.3) }); }); wave(x, z, 1.4); ring(x, y, z, r * 3.2, 0xffd87a, .9); ring(x, y, z, r * 1.8, 0xffffff, .6); glow(x, y + 1, z, 22, 0xffc860, .7); chips(x, y, z, 40, [1, .7, .2], 16, 20); shake(.3); G.hit = Math.max(G.hit, .06); vib('niveau'); }
/** Tout ce qui est dans la boîte s'en va en une vague qui monte. */
export function vague(x0, x1, z0, z1, y0) { let n = 0; for (const s of g.S) if (s.p) for (let i = s.s * g.CAP, e = i + s.n; i < e; i++) { if (g.st[i] === 2 || g.y[i] < y0) continue; const X = cx(i), Z = cz(i); if (X < x0 || X > x1 || Z < z0 || Z > z1) continue; n++; soon(i, .1 + (g.y[i] - y0) * .075 + rand(.12), (X - (x0 + x1) / 2) * .8 + rand(-3, 3), rand(9, 18), (Z - (z0 + z1) / 2) * .8 + rand(-3, 3), { force: 1, few: 1, bz: 5, spin: 7, life: rand(.9, 1.8) }); } return n; }
/** Prisme : tous les blocs visibles de sa couleur s'en vont, en vague. */
function prism(c, x, y, z) { const L = []; eachVisible(j => { if (g.col[j] === c && g.kind[j] < 2) { const d = Math.hypot(cx(j) - x, cz(j) - z); if (d < 48) L.push([d, j]); } }); L.sort((a, b) => a[0] - b[0]); for (const [d, j] of L.slice(0, 420)) soon(j, .12 + d * .018, rand(-3, 3), rand(12, 19), rand(-3, 3), { pow: 2, few: 1, bz: 5, life: rand(.4, .8) }); ring(x, y, z, 40, 0xffffff, 1.1, .8); glow(x, y + 1, z, 16, 0xffffff, .4); wave(x, z, 1); SND.tool(); vib('or'); emit('prism', Math.min(420, L.length)); }

/* ---------- gestes ---------- */
export const P = { down: false, sx: 0, sy: 0, h: null, lh: null, dx: 0, dz: -1, still: 0, t: 0 }; const ACT = [];
let loopS = null, ref = null, hov = null; const O = { x: 0, y: 0, z: 0 }, N = { x: 0, y: 0, z: 0 };
/** Portée de chaque outil, en éclats. */
export const REACH = { main: 10.5, pelle: 11.5, marteau: 13, aspirateur: 24, bille: 80, dynamite: 75, tornade: 85, trou: 110 }; const NEAR = { main: 1, pelle: 1, marteau: 1, aspirateur: 1 }, reach = id => REACH[id] * (NEAR[id] ? FX.portee() : 1);
/** Rien dans le viseur : la main se rabat sur la botte la plus proche devant soi. Tant qu'il en reste une à portée, garder appuyé finit par l'arracher ; bien viser va plus vite (vite : sans attendre). */
let dv = { t: -1, i: -1, id: '' };
function devant(o, d, R) {
  const l = Math.hypot(d.x, d.z); if (l < .2 || d.y > .75) return null; if (dv.t !== G.t || dv.id !== save.cur || dv.i >= 0 && g.st[dv.i] !== 1) { const fx = d.x / l, fz = d.z / l, dur = sk('dur'); let b = -1, m = 1e9; ball(o.x, o.y - 1, o.z, R, i => { if (g.st[i] !== 1 || g.kind[i] === K.DUR && !dur) return; const x = cx(i) - o.x, y = cy(i) + .6 - o.y, z = cz(i) - o.z, f = x * fx + z * fz, a = Math.abs(x * fz - z * fx); if (f < 1.4 || a > f * .9 + .8) return; const e = f + a * .7 + Math.abs(y - d.y / l * f) * .25; if (e < m) { m = e; b = i; } }); dv = { t: G.t, i: b, id: save.cur }; }
  const b = dv.i; return b < 0 ? null : { i: b, x: cx(b), y: cy(b) + .7, z: cz(b), t: Math.hypot(cx(b) - o.x, cy(b) - o.y, cz(b) - o.z), nx: 0, ny: 1, nz: 0 };
}
/** Ce que vise le rayon o→d. De près, un petit coup de pouce attrape le bloc la plus proche du viseur. */
function aim(o, d, vite) {
  if (G.mode === 'title') return ray(o, d, 400); const id = save.cur, R = reach(id), h = ray(o, d, R); if (h && h.i >= 0) return h;
  if (NEAR[id]) { const q = Math.min(h ? h.t : R, R) * .72; let b = -1, m = 1e9, T = 0; ball(o.x + d.x * q, o.y + d.y * q, o.z + d.z * q, R * .42, i => { if (g.st[i] !== 1) return; const x = cx(i) - o.x, y = cy(i) + .6 - o.y, z = cz(i) - o.z, t = x * d.x + y * d.y + z * d.z; if (t < .4 || t > R) return; const e = Math.hypot(x - d.x * t, y - d.y * t, z - d.z * t); if (e < 1.3 + t * .24 && e + t * .1 < m) { m = e + t * .1; b = i; T = t; } }); if (b >= 0) return { i: b, x: cx(b), y: cy(b) + .7, z: cz(b), t: T, nx: 0, ny: 1, nz: 0 }; return (vite || G.vide > .2) && devant(o, d, Math.min(R, 13)) || h; }
  const q = h ? h.t : 34, x = clamp(o.x + d.x * q, -g.W / 2 + 4, g.W / 2 - 4), z = clamp(o.z + d.z * q, -g.D / 2 + 4, g.D / 2 - 4); return { i: -1, x, y: Math.max(0, topAt(x, z)) * BH, z, t: 34, nx: 0, ny: 1, nz: 0 };
}
const hit = (sx, sy) => { const r = rayAt(sx, sy); return aim(r.origin, r.direction, true); };
/** Pour le viseur : y a-t-il un bloc à portée ? */
export const inReach = (sx, sy) => { const h = hit(sx, sy); return !!h && h.i >= 0 && (NEAR[save.cur] ? 1 : 2); };
export function stopTool() { P.down = false; loopS?.stop(); loopS = null; if (ref) { const r = ref; ref = null; later(.35, () => { r.dead = true; }); r.f *= 1.6; } }
/** Prise franche : le bloc touché, puis tout ce qui entoure le doigt. */
function pinch(h, r, f) { let n = 0; if (h.i >= 0) n += f(h.i, 0) ? 1 : 0; ball(h.x, h.y - .3, h.z, r, (i, d) => { if (f(i, d)) n++; }); if (!n && h.i < 0) { let b = -1, m = 9; ball(h.x, .5, h.z, 2.3, (i, d) => { if (d < m) { m = d; b = i; } }); if (b >= 0) f(b, m); } return n; }
const T1 = f => () => f() * FX.taille(), size = { main: T1(() => .35 + lv('main', 0) * .14), pelle: T1(() => 2.8 + lv('pelle', 0) * .3), marteau: T1(() => 3.3 + lv('marteau', 0) * .24), aspirateur: T1(() => 4 + lv('aspirateur', 0) * .28), bille: T1(() => 2.2 + lv('bille', 0) * .2), dynamite: T1(() => 5.4 + lv('dynamite', 0) * .4), tornade: T1(() => 4 + lv('tornade', 0) * .36), trou: T1(() => 8 + lv('trou', 0) * .7) };
/** Coup critique : de temps en temps, un coup bien plus large. */
const crit = (x, y, z) => { if (!sk('critique') || Math.random() > sk('critique') * .05) return 1; ring(x, y, z, 6, 0xffcb05, .35); vib('coup'); SND.smp('impactBell_heavy_001', .16, 1.9); return 1.8; };
/** Creuse une pelletée de largeur w en h, dans la direction dx, dz. */
function dig(h, dx, dz, w) {
  const dep = 1 + lv('pelle', 1), wall = !h.ny, y0 = h.i >= 0 ? Math.max(0, Math.floor((h.y - h.ny * .3) / BH + 1e-3)) : 0, lo = Math.max(0, wall ? y0 - 1 : y0 - dep + 1), hi = Math.min(g.H - 1, wall ? y0 + dep : y0 + 1), { W, D, occ } = g; let n = 0;
  for (let a = -w / 2; a <= w / 2; a += .5) for (let b = -.7; b <= .9 + w * .4; b += .65) { const c = Math.abs(a) / w * 1.8, X = Math.floor(h.x - dz * a + dx * (b - c) + W / 2), Z = Math.floor(h.z + dx * a + dz * (b - c) + D / 2); if (X < 0 || Z < 0 || X >= W || Z >= D) continue; for (let y = hi; y >= lo; y--) { const i = occ[X + W * (Z + D * y)] - 1; if (i >= 0 && smash(i, dx * rand(7, 15) - dz * a * 1.7, rand(8, 15), dz * rand(7, 15) + dx * a * 1.7, { few: 1, life: rand(.55, 1) })) n++; } } return n;
}
export { size };
const DO = {
  main: { stroke(h, dx, dz) { const ti = G.mode === 'title', r = ti ? 2.9 : size.main() * crit(h.x, h.y, h.z); if (!ti) { if (G.t - (this.w || 0) > .12) { this.w = G.t; swing('main'); } }
    const f = i => { const a = rand(-6, 6); return smash(i, dx * 4 + eye.rx * a, ti ? rand(5, 12) : rand(9, 15), ti ? rand(8, 20) : dz * 4 + eye.rz * a, { life: rand(.4, .8) }); }; let n = pinch(h, r, f); if (!ti && evo('main')) for (const s of [-1, 1]) { const q = r + 1.5; ball(h.x + eye.rx * s * q, h.y - .3, h.z + eye.rz * s * q, r + .35, i => { if (f(i)) n++; }); } if (!ti) { U.uF.value.set(h.x, h.z, r + 1.6, .2); if (!n && G.t - (this.v || 0) > .22) { this.v = G.t; SND.whoosh(.06, 1.9); } } }, get still() { return .19 * .94 ** lv('main', 1) * FX.cadence(); }, get step() { return 1.6 * .95 ** lv('main', 1); } },
  pelle: { stroke(h, dx, dz) { // une pelletée : plus la pelle est large, plus elle mord loin devant
    const w = size.pelle() * crit(h.x, h.y, h.z); if (G.t - (this.w || 0) > .2) { this.w = G.t; swing('pelle'); SND.whoosh(.07, 1.3); } const n = dig(h, dx, dz, w); if (evo('pelle')) for (let q = 1; q <= 3; q++) later(q * .07, (x, z) => dig({ ...h, x, z }, dx, dz, w), h.x + dx * (1.6 + w * .4) * q, h.z + dz * (1.6 + w * .4) * q);
    U.uF.value.set(h.x + dx * 2, h.z + dz * 2, w * .6, .3); if (n > 5 && G.t - (this.t || 0) > .12) { this.t = G.t; SND.smp('footstep_snow_00' + (Math.random() < .5 ? 0 : 1), .45, rand(.8, 1), pan(h.x, h.z)); shake(.2); vib('pelle'); } }, get still() { return .36 * FX.cadence(); }, step: 2.4 },
  marteau: { down() { this.t = 0; this.tick(0); }, tick(dt) { // frappe tout de suite, puis en rythme
    this.t -= dt; if (this.t <= 0 && P.down) { this.t = .48 * FX.cadence() * (evo('marteau') ? .42 : 1); const h = P.h ? { ...P.h } : null; swing('marteau'); SND.whoosh(.16, 1.5); if (h) later(evo('marteau') ? .05 : .1, (x, z) => this.slam({ ...h, x, z }), h.x, h.z); } },
    slam(h0) { const h = P.down && P.h && save.cur === 'marteau' ? P.h : h0, r = size.marteau() * crit(h.x, h.y, h.z), x = h.x + h.nx * r * .15, z = h.z + h.nz * r * .15, y = h.i >= 0 ? h.y : 0; let n = 0;
      ball(x, y + r * .12 * h.ny, z, r * 1.06, (i, d) => { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1, f = (1.1 - d / r) * 16 + 5; n++; soon(i, d * .008, dx / l * f, rand(9, 19) * (1.15 - d / r * .5), dz / l * f, { pow: 2, few: 1, bz: 0, spin: 13 }); });
      wave(x, z, 1.25); ring(x, y, z, r * 1.7, 0xffffff, .42); chips(x, y, z, 14, [1, 1, 1], 14, 12); shake(evo('marteau') ? .3 : .46); cam.kick = evo('marteau') ? .5 : 1; G.hit = evo('marteau') ? .015 : .045; SND.hammer(n ? 1 : .6, pan(x, z)); vib('marteau');
      for (let q = 1; q <= lv('marteau', 1); q++) later(q * .13, (x, z) => { const R = r + q * 1.35; wave(x, z, .7); ring(x, y, z, R * 1.25, 0xffcb05, .4, .7); SND.thud(.8, pan(x, z)); shake(.22); disc(x, z, R, 1, (i, d) => { if (d > R - 1.9) { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1; soon(i, rand(.05), dx / l * 9, rand(10, 16), dz / l * 9, { pow: 2, few: 1, bz: 0 }); } }); }, x, z); } },
  aspirateur: { down() { loopS = SND.loop(900, 1.1, .5, 0, 180); ref = { x: 0, y: 0, z: 0, eat: 1.5, f: 150, sw: .9, drag: 2.6, n: 0, on() { SND.coin(10); } }; muzzle(ref); this.b = 0; }, up() { SND.whoosh(.12, .7); const n = ref?.n || 0; if (n < 40 || !evo('aspirateur')) return; const m = muzzle(), h = P.h || { x: eye.x + eye.fx * 18, y: eye.y, z: eye.z + eye.fz * 18 }, r = 4.5 + Math.min(4.5, n / 70); swing('bille'); SND.whoosh(.5, .6); SND.thud(1); vib('marteau'); for (let k = 0; k < 26; k++) chips(m.x + (h.x - m.x) * k / 26, m.y + (h.y - m.y) * k / 26, m.z + (h.z - m.z) * k / 26, 1, [1, .7, .1], 3, 3); const fx = eye.fx, fz = eye.fz, l = Math.hypot(fx, fz) || 1; for (let q = 0; q < 3; q++) later(.16 + q * .11, (x, z) => boom(x, Math.max(h.y, topAt(x, z) * BH - 1), z, r * (1 - q * .12), { k: 1.1 - q * .2 }), h.x + fx / l * r * 1.5 * (q + .5), h.z + fz / l * r * 1.5 * (q + .5)); }, tick(dt) {
    if (!P.down || !ref) return; buzz(9, 85); muzzle(ref); swing('aspirateur'); shake(.05); const h = P.h; if (!h) { loopS?.set(1); return; } const r = size.aspirateur(); this.b = Math.min(160, this.b + (130 + lv('aspirateur', 1) * 26) * (1 + lv('aspirateur', 0) * .06) * FX.taille() * dt); const L = []; ball(h.x, h.y, h.z, r, (i, d) => { if (g.st[i] === 1 && (g.kind[i] !== K.DUR || sk('dur'))) L.push([d, i]); }); if (h.i >= 0 && !L.length && g.kind[h.i] === K.DUR) smash(h.i, 0, 0, 0); L.sort((a, b) => a[0] - b[0]); const n = Math.min(L.length, this.b | 0); this.b -= n; if (!L.length) this.b = 0; loopS?.set(1 + Math.min(.5, L.length / 90)); for (let q = 0; q < n; q++) smash(L[q][1], rand(-3, 3), rand(3, 7), rand(-3, 3), { mode: 2, ref, few: 1, soft: .55, bz: 5 });
    U.uF.value.set(h.x, h.z, r, .4 + Math.sin(G.t * 40) * .07); } },
  bille: { down() { if (cd.bille > 0) return no(); const r = size.bille(), k = r + 1.6; cd.bille = 1e9; swing('bille'); vib('marteau'); for (const [q, w] of evo('bille') ? [[0, 0], [1, -.32], [2, .32]] : [[0, 0]]) { const c = Math.cos(w), s = Math.sin(w), fx = eye.fx * c - eye.fz * s, fz = eye.fz * c + eye.fx * s; ACT.push({ k: 'bille', id: 'bille', q, x: clamp(eye.x + fx * k, -g.W / 2 + r, g.W / 2 - r), z: clamp(eye.z + fz * k, -g.D / 2 + r, g.D / 2 - r), y: Math.max(r, eye.y + eye.fy * 2), vy: 7 + eye.fy * 16, vx: fx * 36, vz: fz * 36, r: q ? r * .8 : r, t: 5 + lv('bille', 1) * .55 }); } SND.whoosh(.4, .7); SND.thud(.5); shake(.3); } },
  dynamite: { down(h) { if (cd.dynamite > 0) return no(); const mx = 3 + lv('dynamite', 1); let a = ACT.find(q => q.k === 'dyn'); if (a && (a.go || a.S.length >= mx)) return; if (!a) ACT.push(a = { k: 'dyn', id: 'dynamite', x: 0, z: 0, S: [], t: 0 }); swing('dynamite'); const m = muzzle(), d = Math.hypot(h.x - m.x, h.z - m.z), f = .22 + d * .009; a.S.push({ x: h.x, z: h.z, y: Math.max(h.y, 0), o: G.t, f, m, u: 1.5 + d * .13 }); a.t = 1 + f; SND.whoosh(.2, 1.3); SND.click(); buzz(12, 0); if (a.S.length >= mx) a.t = .45 + f; emit('sticks', mx - a.S.length); } },
  tornade: { down(h) { if (cd.tornade > 0) return no(); if (ACT.some(q => q.k === 'tor')) return; cd.tornade = 1e9; swing('tornade'); for (let q = 0; q <= +evo('tornade'); q++) ACT.push({ k: 'tor', id: 'tornade', q, x: h.x + q * 7, z: h.z, vx: 0, vz: 0, t: 5 + lv('tornade', 1) * .45, a: 0, b: 0, lx: 0, lz: 0, L: SND.loop(420, .8, .9, .7) }); SND.whoosh(.4, .6); } },
  trou: { down(h) { if (cd.trou > 0) return no(); cd.trou = 1e9; swing('trou'); const y = Math.max(0, topAt(h.x, h.z)) * BH + 5.5; ACT.push({ k: 'trou', id: 'trou', x: h.x, z: h.z, y, m: muzzle(), t: 0, d: 0, ref: { x: h.x, y, z: h.z, eat: 2.4, f: 95, sw: 3.2, drag: 1.5, on() { } }, L: SND.loop(150, 1.4, 1.1, .35, 46) }); SND.sub(40, .6); SND.whoosh(.3, .8); } },
};
const no = () => { SND.nope(); vib('non'); emit('wait'); };
const DD = { x: 0, y: 0, z: 0 }; /** Direction horizontale du regard (ou du doigt), pour savoir où pousser les blocs. */
const flat = d => { const l = Math.hypot(d.x, d.z) || 1; P.dx = d.x / l; P.dz = d.z / l; };
export function press(sx, sy) { const r = rayAt(sx, sy), h = aim(r.origin, r.direction, true), id = G.mode === 'title' ? 'main' : save.cur; if (!h && G.mode === 'title') return; Object.assign(DD, { x: r.direction.x, y: r.direction.y, z: r.direction.z }); flat(DD); G.vide = 0; Object.assign(P, { down: true, sx, sy, h, still: 0, t: 0, lh: h }); const d = DO[id]; d.down?.(h); if (h) d.stroke?.(h, P.dx, P.dz); else if (NEAR[id] && id !== 'aspirateur' && id !== 'marteau') { swing(id); SND.whoosh(.08, 1.6); } }
export function drag(sx, sy) { P.sx = sx; P.sy = sy; }
export function release() { if (!P.down) return; DO[G.mode === 'title' ? 'main' : save.cur].up?.(); stopTool(); }
export const hover = (sx, sy) => { hov = sx === null ? null : { sx, sy }; };

/* ---------- objets autonomes : bille, dynamite, tornade, trou noir ---------- */
const LIVE = {
  bille(a, dt) {
    const m = mdl.billes[a.q]; m.visible = true; buzz(9, 70);
    a.t -= dt; { const L = Math.hypot(a.x - me.x, a.z - me.z); if (L > 44) { a.vx -= (a.x - me.x) / L * 130 * dt; a.vz -= (a.z - me.z) / L * 130 * dt; } } if (P.down && P.h && save.cur === 'bille') { const dx = P.h.x + (a.q === 1 ? -5 : a.q === 2 ? 5 : 0) - a.x, dz = P.h.z - a.z, d = Math.hypot(dx, dz) || 1, f = Math.min(d, 9) * 15; a.vx += dx / d * f * dt; a.vz += dz / d * f * dt; } const q = Math.exp(-.35 * dt); a.vx *= q; a.vz *= q; const v = Math.hypot(a.vx, a.vz), mx = 40; if (v > mx) { a.vx *= mx / v; a.vz *= mx / v; } a.x += a.vx * dt; a.z += a.vz * dt; const bx = g.W / 2 - a.r * .6, bz = g.D / 2 - a.r * .6; let kn = 0; if (Math.abs(a.x) > bx) { a.x = Math.sign(a.x) * bx; kn = Math.abs(a.vx); a.vx *= -.92; } if (Math.abs(a.z) > bz) { a.z = Math.sign(a.z) * bz; kn = Math.max(kn, Math.abs(a.vz)); a.vz *= -.92; } if (kn > 5) { SND.thud(kn / 30, pan(a.x, a.z)); shake(.25); ring(a.x, a.r, a.z, a.r * 2.4, 0xffffff, .3, .6); }
    a.vy -= 60 * dt; a.y += a.vy * dt; if (a.y < a.r) { if (a.vy < -14) { SND.thud(.6); shake(.2); } a.y = a.r; a.vy = 0; } let n = 0; ball(a.x, a.y, a.z, a.r + .5, i => { const dx = cx(i) - a.x, dz = cz(i) - a.z, l = Math.hypot(dx, dz) || 1; if (smash(i, dx / l * 12 + a.vx * .7, rand(8, 17), dz / l * 12 + a.vz * .7, { pow: 2, few: 1, bz: 6 })) n++; }); if (n) { const s = Math.max(.86, 1 - n * .0022); a.vx *= s; a.vz *= s; if (a.vy < 0) a.vy *= .3; shake(.1 + n * .012); }
    const wx = a.vz * dt / a.r, wz = -a.vx * dt / a.r, w = Math.hypot(wx, wz); if (w > 1e-5) { LIVE.ax ||= m.position.clone(); LIVE.q ||= m.quaternion.clone(); LIVE.q.setFromAxisAngle(LIVE.ax.set(wx / w, 0, wz / w), w); m.roll.quaternion.premultiply(LIVE.q); }
    m.position.set(a.x, a.y, a.z); m.scale.setScalar(a.r * (a.t < .3 ? Math.max(.01, a.t / .3) : 1)); if (a.t <= 0) { m.visible = false; glow(a.x, a.y, a.z, a.r * 4, 0x80b0ff, .3); ring(a.x, a.r, a.z, a.r * 3, 0xffffff, .4); chips(a.x, a.y, a.z, 24, [.2, .5, 1], 14, 14); SND.zone(2); if (!ACT.some(b => b !== a && b.k === 'bille')) cd.bille = cdOf('bille'); return true; }
  },
  dyn(a, dt) {
    a.t -= dt; a.S.forEach((s, i) => { const m = mdl.sticks[i]; m.visible = !s.x0; const q = clamp((G.t - s.o) / s.f, 0, 1); if (q >= 1 && !s.s) { s.s = 1; SND.thud(.5, pan(s.x, s.z)); } m.position.set(lerp(s.m.x, s.x, q), lerp(s.m.y, s.y, q) + Math.sin(q * Math.PI) * s.u, lerp(s.m.z, s.z, q)); m.rotation.x = q < 1 ? q * 9 : 0; m.scale.setScalar(.95 + (a.t < .3 && !a.go ? Math.sin(G.t * 60) * .1 : 0)); m.rotation.y = i * 1.3; m.spark.scale.setScalar(1.2 + Math.random() * 1.4); });
    if (a.t <= 0 && !a.go) { a.go = true; cd.dynamite = 1e9; a.S.forEach((s, i) => later(i * .19, () => { const R = size.dynamite(), y = s.y + .6; s.x0 = 1; boom(s.x, y, s.z, R, { k: 1.1, push: 1 }); if (evo('dynamite')) for (let q = 0; q < 4; q++) { const w = q * 1.571 + i; later(.22 + q * .05, (x, z) => boom(x, Math.max(1, topAt(x, z) * BH), z, R * .55, { k: .5 }), s.x + Math.cos(w) * R * 1.25, s.z + Math.sin(w) * R * 1.25); } })); a.e = G.t + a.S.length * .19 + .1; } if (a.go && G.t > a.e) { for (const s of mdl.sticks) s.visible = false; cd.dynamite = cdOf('dynamite'); return true; }
  },
  tor(a, dt) {
    const m = mdl.tornades[a.q], r = size.tornade(); m.visible = true; buzz(14, 100); a.t -= dt; a.a = damp(a.a, a.t < .5 ? 0 : 1, 6, dt); let tx = a.x + Math.cos(G.t * 1.3) * 5, tz = a.z + Math.sin(G.t * 1.7) * 5; if (P.down && P.h && save.cur === 'tornade') { tx = P.h.x + (evo('tornade') ? (a.q * 2 - 1) * eye.rx * r * .8 : 0); tz = P.h.z + (evo('tornade') ? (a.q * 2 - 1) * eye.rz * r * .8 : 0); } const q = 1 - Math.exp(-3.4 * dt), ox = a.x, oz = a.z; a.x = clamp(lerp(a.x, tx, q), -g.W / 2, g.W / 2); a.z = clamp(lerp(a.z, tz, q), -g.D / 2, g.D / 2); if (dt) { a.lx = damp(a.lx, clamp(-(a.x - ox) / dt * .012, -.3, .3), 4, dt); a.lz = damp(a.lz, clamp(-(a.z - oz) / dt * .012, -.3, .3), 4, dt); }
    const y = Math.max(0, topAt(a.x, a.z)) * BH; a.y = damp(a.y ?? y, y, 6, dt); m.position.set(a.x, a.y, a.z); m.scale.set(r / 5.5 * a.a + .01, a.a + .01, r / 5.5 * a.a + .01); for (const u of m.shaders) u.L.value.set(a.lx, a.lz); a.b = Math.min(70, a.b + 150 * (1 + lv('tornade', 0) * .16) * dt); const L = []; if (a.t > .6) disc(a.x, a.z, r, 2, (i, d) => { L.push([d + Math.random() * 2, i]); }); L.sort((c, d) => c[0] - d[0]); const n = Math.min(L.length, a.b | 0); a.b -= n; for (let k = 0; k < n; k++) smash(L[k][1], 0, 5, 0, { pow: 2, mode: 3, ref: a, few: 1, soft: .5, bz: 5 }); U.uF.value.set(a.x, a.z, r * 1.2, .9 * a.a); shake(.14); if (a.t <= 0) { a.dead = true; a.L.stop(.6); m.visible = false; if (!ACT.some(b => b !== a && b.k === 'tor')) cd.tornade = cdOf('tornade'); return true; }
  },
  trou(a, dt) {
    const m = mdl.trou, R = size.trou(), T = 3.4; m.visible = true; a.t += dt; buzz(8 + a.t * 7, 90); const e = a.t < .6 ? smooth(a.t / .6) : a.t > T ? Math.max(0, 1 - (a.t - T) * 5) : 1 + Math.min(.35, (a.ref.n || 0) * .0006); { const q = Math.min(1, a.t / .35); m.position.set(lerp(a.m.x, a.x, q), lerp(a.m.y, a.y, q), lerp(a.m.z, a.z, q)); } m.scale.setScalar(Math.max(.01, 2.1 * e)); m.rotation.y = a.t * .5; a.L.set(1 + a.t * .25); const r = R * smooth(clamp((a.t - .35) / 2, 0, 1)); cam.kick = -.6; shake(.16 + a.t * .06);
    if (a.t > .35 && a.t < T) { let n = 0; const L = []; ball(a.x, 0, a.z, r, i => { L.push(i); }); for (const i of L) { if (n > 34) break; if (Math.random() < .5 || L.length < 20) { const dx = cx(i) - a.x, dz = cz(i) - a.z, d = Math.hypot(dx, dz) || 1; smash(i, -dz / d * 11, rand(4, 9), dx / d * 11, { pow: 2, mode: 2, ref: a.ref, few: 1, soft: .45, bz: 5 }); n++; } } U.uF.value.set(a.x, a.z, R, 1.3); }
    if (a.t > T + .2) { m.visible = false; a.ref.dead = true; a.L.stop(.3); glow(a.x, a.y, a.z, 34, 0xffffff, .4); glow(a.x, a.y, a.z, 20, 0xb070ff, .55); ring(a.x, a.y, a.z, R * 2.2, 0xffffff, .8); wave(a.x, a.z, 2.4); chips(a.x, a.y, a.z, 60, [.75, .5, 1], 30, 24); shake(1); G.hit = .09; SND.boom(1, 0); vib('fin'); cd.trou = cdOf('trou'); if (evo('trou')) { boom(a.x, 2, a.z, R * 1.45, { k: 1.5 }); for (let q = 0; q < 6; q++) later(.15 + q * .07, (x, z) => boom(x, Math.max(1, topAt(x, z) * BH), z, R * .5, { k: .6 }), a.x + Math.cos(q * 1.047) * R * 1.4, a.z + Math.sin(q * 1.047) * R * 1.4); } return true; }
  },
};

/* ---------- robots ---------- */
const bots = []; function runBots(dt) {
  if (G.mode !== 'play') { for (const m of mdl.bots) m.visible = false; return; } const [nb] = save.rob; while (bots.length < nb) { const a = bots.length * 2.1; bots.push({ x: me.x + Math.cos(a) * 5, z: me.z + Math.sin(a) * 5, y: me.y + 14, i: -1, r: 0, w: rand(.4) }); }
  bots.forEach((b, n) => {
    const m = mdl.bots[n]; m.visible = true; b.w -= dt; if (Math.hypot(b.x - me.x, b.z - me.z) > 42) { const a = rand(6.28); b.x = me.x + Math.cos(a) * 7; b.z = me.z + Math.sin(a) * 7; b.y = me.y + 14; b.i = -1; }
    if (b.i < 0 || g.st[b.i] === 2) { b.i = -1; if (b.w <= 0) { b.w = .1; b.i = nearest(b.x, b.z, i => g.kind[i] < K.DUR && (i * 7919 + n * 131) % 3 > 0 && !bots.some(q => q !== b && q.i === i), 24); } }
    if (b.i >= 0) { const dx = cx(b.i) - b.x, dz = cz(b.i) - b.z, d = Math.hypot(dx, dz), k = FX.robot(), v = 6 * k; let q = Math.atan2(dx, dz) - b.r; q = Math.atan2(Math.sin(q), Math.cos(q)); b.r += q * Math.min(1, dt * 12); if (d > .8) { const s = Math.min(d, v * dt); b.x += dx / d * s; b.z += dz / d * s; } else if (b.w <= 0) { b.w = .5 / k; b.h = 1; const o = { few: 1, soft: .4, bz: 0, bot: 1 }, x = cx(b.i), y = cy(b.i) + .6, z = cz(b.i); let e = save.rob[2]; smash(b.i, rand(-3, 3), rand(10, 15), rand(-3, 3), o); if (e) ball(x, y, z, 2.4, i => { if (e > 0 && g.kind[i] !== K.DUR && smash(i, rand(-3, 3), rand(10, 15), rand(-3, 3), o)) e--; }); b.i = -1; } }
    b.h = damp(b.h || 0, 0, 9, dt); b.y = damp(b.y, Math.max(0, topAt(b.x, b.z)) * BH, 14, dt); m.position.set(b.x, b.y + Math.abs(Math.sin(G.t * 11 + n)) * .16, b.z); m.rotation.set(b.h * .5, b.r, Math.sin(G.t * 11 + n) * .06); m.scale.setScalar(1.15);
  }); for (let n = bots.length; n < 5; n++) mdl.bots[n].visible = false;
}

/* ---------- ce que les compétences déclenchent toutes seules ---------- */
function seisme() { const { x, z, y } = me, R = 11; SND.sub(38, .9); SND.smp('ground_slam-3', .8, .7); vib('boom'); shake(.8); for (const k of [0, 1, 2]) later(k * .12, (x, z) => { wave(x, z, 1.6); ring(x, y, z, 14 + k * 9, 0xe3262e, .6, .8); }, x, z); disc(x, z, R, 2, (i, d) => { if (d > 1.6) { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1; soon(i, .1 + d * .03, dx / l * 6, rand(13, 21), dz / l * 6, { pow: 2, few: 1, bz: 0 }); } }); emit('mot', 'Séisme'); }
function pluie() { const v = gain(1500 * FX.mult()); SND.win(); vib('niveau'); for (let k = 0; k < 9; k++) later(k * .11, (x, z) => { for (let q = 0; q < 4; q++) chips(x + rand(-9, 9), me.y + rand(12, 20), z + rand(-9, 9), 5, [1, .68, .06], 5, 2); SND.coin(k * 4); }, me.x + eye.fx * 9, me.z + eye.fz * 9); emit('mot', 'Pluie d’or'); emit('gold', { x: me.x + eye.fx * 9, y: me.eye, z: me.z + eye.fz * 9, v }); }
function foudre() { const a = rand(6.28), r = rand(3, 13), i = nearest(me.x + eye.fx * 8 + Math.cos(a) * r, me.z + eye.fz * 8 + Math.sin(a) * r, null, 12); if (i < 0) return; const x = cx(i), y = cy(i) + .6, z = cz(i); bolt(x, y, z); boom(x, y, z, 4.2, { k: .7 }); }
on('land', v => { const r = sk('impact'); if (!r || v < 15 || G.mode !== 'play') return; const { x, z } = me, R = 1.5 + r * 1.5; let n = 0; disc(x, z, R, 2, (i, d) => { const dx = cx(i) - x, dz = cz(i) - z, l = Math.hypot(dx, dz) || 1; n++; soon(i, d * .012, dx / l * 9, rand(9, 16), dz / l * 9, { pow: 2, few: 1, bz: 0 }); }); if (n) { wave(x, z, 1); ring(x, me.y, z, R * 2, 0x4fb3f0, .4); SND.hammer(.6, 0); shake(.35); vib('marteau'); } });
function passifs(dt) {
  if (G.combo > 0) { C.seisme += dt; C.pluie += dt; }
  if (sk('seisme') && C.seisme > 20) { C.seisme = 0; seisme(); } if (sk('pluie') && C.pluie > 45) { C.pluie = 0; pluie(); } if (sk('foudre') && G.combo > 30 && (C.foudre -= dt) < 0) { C.foudre = 8 - sk('foudre') * 2; foudre(); }
  if (G.fev > 0 && (G.fev -= dt) <= 0) { G.fev = 0; emit('fievre', false); } if (sk('fievre') && !G.fev && G.combo >= 1500 && G.t > C.fev) { G.fev = 8; C.fev = G.t + 25; SND.tool(); vib('niveau'); shake(.3); emit('fievre', true); emit('mot', 'Fièvre'); }
  if (sk('bulldozer') && me.on && (C.dozer -= dt) < 0 && me.amp > .55) { C.dozer = .07; const l = Math.hypot(me.vx, me.vz) || 1, dx = me.vx / l, dz = me.vz / l; ball(me.x + dx * 1.5, me.y + 2.2, me.z + dz * 1.5, 1.75, i => { smash(i, dx * 14 + rand(-3, 3), rand(9, 15), dz * 14 + rand(-3, 3), { few: 1, pow: 2 }); }); }
  if (eq('radar') && (C.radar -= dt) < 0) { C.radar = 2.6; const R = 15 + eq('radar') * 15; let n = 0; eachVisible(i => { if (g.kind[i] === K.OR && n < 5 && Math.hypot(cx(i) - me.x, cz(i) - me.z) < R) { n++; glow(cx(i), cy(i) + 1.4, cz(i), 6, 0xffb020, 1.1); ring(cx(i), cy(i) + 1, cz(i), 4, 0xffd23f, 1.1); } }); }
  if (niveau() > niv) { niv = niveau(); emit('niveau', niv); }
}

/* ---------- carreaux propres ---------- */
g.onBare = (x, z) => { const k = zoneOf(x, z); if (--zones.left[k]) return; zoneClean(k); stats.z++; if (G.mode === 'title') return; const [a, b] = zoneMid(k), v = gain(25 * FX.propre()); SND.zone(stats.z); vib('or'); ring(a, .1, b, zones.s, 0xffffff, .6, .7); emit('zone', { x: a, z: b, v }); };

/* ---------- à chaque image ---------- */
export function update(dt) {
  runWQ(); if (G.mode === 'play' && G.comboT > 0 && (G.comboT -= dt) <= 0) { emit('combo', G.combo); G.combo = 0; } for (const k in cd) if (cd[k] > 0 && cd[k] < 1e8) { cd[k] -= dt; if (cd[k] <= 0) { buzz(12, 0); emit('ready', k); } } if (G.mode === 'play') { save.t += G.rdt; passifs(dt); }
  U.uF.value.w *= Math.exp(-12 * dt); const id = G.mode === 'title' ? 'main' : save.cur, T = DO[id];
  if (P.down && dt > 0) { // entre deux images, on échantillonne tout l'arc balayé par le regard ou le doigt
    P.t += dt; const r = rayAt(P.sx, P.sy), a = DD.x, b = DD.y, c = DD.z, e = r.direction, w = Math.acos(clamp(a * e.x + b * e.y + c * e.z, -1, 1)), n = clamp(Math.ceil(w / (G.mode === 'title' ? .014 : .05)), 1, 14); O.x = r.origin.x; O.y = r.origin.y; O.z = r.origin.z; const ex = e.x, ey = e.y, ez = e.z; P.still += dt; let got = null;
    for (let k = 1; k <= n; k++) { const q = k / n; N.x = lerp(a, ex, q); N.y = lerp(b, ey, q); N.z = lerp(c, ez, q); const l = Math.hypot(N.x, N.y, N.z); N.x /= l; N.y /= l; N.z /= l; const h = aim(O, N); if (!h) continue; got = P.h = h; if (!T.stroke) continue; flat(N); const o = P.lh, mv = o ? Math.hypot(h.x - o.x, h.y - o.y, h.z - o.z) : 9; if (mv > T.step || P.still > T.still) { P.still = 0; P.lh = h; T.stroke(h, P.dx, P.dz); } }
    G.vide = got && got.i >= 0 ? 0 : (G.vide || 0) + dt; if (!got) { P.h = null; if (T.stroke && P.still > T.still * 1.6) { P.still = 0; swing(id); } } DD.x = ex; DD.y = ey; DD.z = ez;
  }
  T.tick?.(dt); for (let k = ACT.length - 1; k >= 0; k--) if (LIVE[ACT[k].k](ACT[k], dt)) ACT.splice(k, 1); runBots(dt); support(collapse); pose(dt);
}
/** Écran-titre : le gant suit le doigt (ou la souris) sur le mur. */
function pose(dt) {
  const r = G.rdt, m = mdl.main, h = G.mode !== 'title' ? null : P.down ? P.h : hov ? hit(hov.sx, hov.sy) : null; if (!h) { m.visible = false; return; } if (!m.visible) { m.visible = true; m.position.set(h.x, h.y, h.z + 2); } const q = 1 - Math.exp(-(P.down ? 38 : 14) * r); m.scale.setScalar(1.15); m.position.x = lerp(m.position.x, h.x, q); m.position.y = lerp(m.position.y, h.y, q); m.position.z = lerp(m.position.z, h.z + (P.down ? .2 : 2), q); m.rotation.set(.5 + Math.sin(G.t * 34) * (P.down ? .09 : 0), 0, 0);
}
/** L'objet à lancer est-il en main ? */
export const ready = id => !(cd[id] > 0) && !(id === 'dynamite' && ACT.some(a => a.k === 'dyn' && (a.go || a.S.length >= 3 + lv('dynamite', 1))));
