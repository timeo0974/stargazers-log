// TABLE RASE : chef d'orchestre. Chargement des mondes, commandes, boucle.
import { G, save, load, store, pack, unpack, clamp, damp, on, emit, later, runLater, clearLater, rand } from './state.js';
import { g, build, resetSupport, checkAll, newMark, nearest, cx, cz, cy, topAt, BH } from './grid.js';
import * as X from './gfx.js';
import { cam, view, U, Q, floorU } from './gfx.js';
import * as T from './tools.js';
import * as UI from './ui.js';
import * as P1 from './player.js';
import { me } from './player.js';
import { initHands, updHands } from './hands.js';
import { L, launch, updLoose, clearLoose } from './loose.js';
import { initModels } from './models.js';
import { WORLDS, TITLE, endless, makeWorld } from './worlds.js';
import { SND } from './audio.js';
const qs = new URLSearchParams(location.search); G.manual = qs.has('test'); const app = document.getElementById('app'), cv = document.getElementById('cv'), $ = id => document.getElementById(id);

/* ---------- mondes ---------- */
const defOf = i => WORLDS[i] || endless(save.inf || 0);
function enter(d, idx, gone) { clearLater(); clearLoose(); const V = makeWorld(d); build(V, { seed: d.seed, or: d.or, bombe: d.bombe, prisme: d.prisme, pal: Object.values(d.pal), gone }); resetSupport(); newMark(); T.resetPlay(); X.clearFX(); X.buildScene(d); X.beam(0, 0, 0, false); G.def = d; G.idx = idx; G.slow = 1; G.hit = 0; U.uHi.value = 0; G.few = false; winT = 0; lost = 0; }
export function go(i, fresh) {
  const d = defOf(i), s = save.worlds[d.id]; save.world = i; let gone = null; if (s?.gone && !s.done && !fresh) try { gone = unpack(s.gone); } catch { } enter(d, i, gone); if (!g.left) { enter(d, i, null); gone = null; } const again = !!s?.done; if (gone) { T.stats.t = s.t || 0; G.comboMax = s.combo || 0; } G.replay = again;
  cam.yaw = cam.tyaw = .25; cam.tp = .8; cam.pitch = 1; cam.tx = cam.x = 0; cam.tz = cam.z = 0; cam.y = 0; cam.d = X.fitDist(g.W, g.D, 1.12); cam.td = cam.d * .94; cam.fp = cam.tfp = 0; P1.spawn(); if (gone && s.me) { me.x = clamp(s.me[0], -g.W / 2 + 2, g.W / 2 - 2); me.z = clamp(s.me[1], -g.D / 2 + 2, g.D / 2 - 2); me.yaw = s.me[2]; me.y = Math.max(0, topAt(me.x, me.z)) * BH; me.eye = me.y + P1.EYE; }
  U.uBuild.value = 0; G.mode = 'intro'; introT = gone ? 1.7 : 3.1; stick(0, 0); UI.setWorldUI(d); UI.mode('intro'); UI.refresh(); if (!gone) UI.banner(d.name, `${g.n.toLocaleString('fr-FR')} briques à faire disparaître`, 2.3); SND.whoosh(.3, .7);
}
let introT = 0, winT = 0, lost = 0, rainT = 0, chkT = 0, saveT = 0, started = false;
function begin() { G.mode = 'play'; cam.fp = cam.tfp = 1; U.uBuild.value = 99; checkAll(); UI.mode('play'); UI.hint(); }
/** Titre : debout devant un mur qui porte le nom du jeu. */
function wall() { const t = Math.tan(X.fpFov() * Math.PI / 360), d = Math.max(32.5 / (t * view.w / view.h), 25 / t); Object.assign(me, { x: 0, z: -g.D / 2 + 8 + d, yaw: 0, on: true, vx: 0, vy: 0, vz: 0, amp: 0, hop: null, ix: 0, iz: 0 }); me.eye = view.port ? 17 : 12; me.y = me.eye; me.pitch = Math.atan2((view.port ? 15 : 17.5) - me.eye, d); }
function title() { enter(TITLE, -1, null); G.mode = 'title'; UI.mode('title'); floorU.uAll.value = 9; cam.fp = cam.tfp = 1; wall(); U.uBuild.value = 0; }
function start() { if (started) return; started = true; SND.init(); SND.click(); if (g.left > g.n * .1) { for (const x of [-18, 0, 18]) T.boom(x, 12, -g.D / 2 + 4, 17, { k: 1.1 }); T.boom(0, 28, -g.D / 2 + 4, 22, { k: 1 }); } later(1.5, () => go(save.world || 0)); setTimeout(() => $('title').hidden = true, 60); }
function snap() { if (G.mode !== 'play' && G.mode !== 'intro') return; const s = save.worlds[G.def.id] || {}; if (s.done && G.replay && !g.left) return; save.worlds[G.def.id] = { ...s, left: s.done ? 0 : g.left, n: g.n, t: T.stats.t, combo: Math.max(s.combo || 0, G.comboMax), gone: s.done ? undefined : pack(g.n, i => g.st[i] === 2), me: [+me.x.toFixed(1), +me.z.toFixed(1), +me.yaw.toFixed(2)] }; }
const saveNow = () => { snap(); store(); };
function win() {
  G.mode = 'win'; T.stopTool(); T.endActs(); stick(0, 0); X.beam(0, 0, 0, false); G.slow = .22; winT = .001; const d = G.def, s = save.worlds[d.id] || {}, first = !s.done, bonus = Math.round((first ? 1 : .35) * (90 + g.n * .22)); save.coins += bonus; save.total += bonus; save.worlds[d.id] = { done: true, left: 0, n: g.n, t: T.stats.t, best: Math.min(s.best || 1e9, T.stats.t), combo: Math.max(s.combo || 0, G.comboMax) }; G.res = { n: g.n, t: T.stats.t, combo: G.comboMax, bonus, next: G.idx < 5 ? 'Monde suivant' : 'Un monde de plus' }; if (G.idx > 5) { delete save.worlds[d.id]; save.inf = (save.inf || 0) + 1; } save.world = Math.min(6, G.idx + 1); store(); UI.mode('win'); UI.showFind(false);
}
/** Fin : la caméra quitte les yeux du joueur et s'envole pour montrer le dessin entier. */
function winSeq(r) {
  const a = winT; winT += r; const at = t => a < t && winT >= t; if (at(.55)) { cam.tx = cam.x = 0; cam.tz = cam.z = view.port ? -g.D * .02 : g.D * .05; cam.y = 0; cam.tyaw = cam.yaw = 0; cam.tp = 1.22; cam.pitch = 1; cam.td = X.fitDist(g.W, g.D, view.port ? 1.1 : 1.5); cam.d = cam.td * .8; cam.k = 4; cam.sp = .62; cam.tfp = 0; SND.whoosh(.4, .55); }
  if (at(.95)) { G.slow = 1; floorU.uAll.value = .001; SND.win(); X.shake(.4); for (let k = 0; k < 4; k++) for (let q = 0; q < 34; q++) later(k * .13 + q * .012, () => { const sx = k & 1 ? 1 : -1, sz = k > 1 ? 1 : -1, v = g.W * .32; launch(rand(g.n) | 0, sx * g.W * .46, 1, sz * g.D * .44, -sx * rand(.1, 1) * v, rand(24, 42), -sz * rand(.1, 1) * v * .6, 12, rand(1.1, 1.9)); }); navigator.vibrate && save.set.vib && navigator.vibrate([30, 40, 30, 40, 120]); }
  if (winT > 1.1 && winT < 4.8 && Math.random() < r * 9) { const c = [[1, .05, .06], [1, .6, .01], [.02, .2, .8], [.05, .45, .1], [1, 1, 1]][Math.random() * 5 | 0]; X.chips(rand(-g.W / 2, g.W / 2), 0, rand(-g.D / 2, g.D / 2), 16, c, 16, 34); SND.pop(winT * 26 | 0, 0, .7); } if (at(2.7)) UI.winUI(G.def, G.res);
}

/* ---------- commandes tactiles : pouce gauche pour marcher, pouce droit pour regarder, gros bouton pour casser ---------- */
const SENS = () => .0058 * (390 / Math.min(view.w, view.h, 560)) * (save.set.look || 1), PT = new Map(), dead = () => G.pause || G.mode === 'win'; let useId = null;
function stick(x, y) { me.ix = x; me.iz = y; $('knob').style.transform = `translate(${x * 2.1}rem,${y * 2.1}rem)`; if (x || y) save.seen.walk = 1; }
const turn = (dx, dy, k = 1) => { me.want = undefined; P1.look(dx * SENS() * k, dy * SENS() * k); if (Math.abs(dx) + Math.abs(dy) > 2) save.seen.look = (save.seen.look || 0) + 1; };
const skip = () => { if (G.mode === 'intro' && introT < 2.4) { U.uBuild.value = 99; introT = Math.min(introT, .8); cam.tfp = 1; cam.sp = 1.4; } };
const inStick = (x, y) => G.mode === 'play' && x < view.w * (view.port ? .46 : .36) && y > view.h * (view.port ? .52 : .34);
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); SND.init(); if (dead()) return; if (G.mode === 'intro') { skip(); return; } try { cv.setPointerCapture(e.pointerId); } catch { } const x = e.clientX, y = e.clientY;
  if (e.pointerType === 'mouse') { if (G.mode === 'title') { PT.set(e.pointerId, { k: 'aim' }); T.press(x, y); return; } lock(); if (e.button === 2) PT.set(e.pointerId, { k: 'look', x, y, m: 1 }); else { PT.set(e.pointerId, { k: 'aim', m: 1 }); locked() ? T.press(view.w / 2, view.h / 2) : T.press(x, y); } return; }
  if (G.mode === 'title') { PT.set(e.pointerId, { k: 'aim' }); T.press(x, y); return; } const used = k => [...PT.values()].some(p => p.k === k);
  if (inStick(x, y) && !used('stick')) { const R = 3.4 * view.rem, b = $('stick'); PT.set(e.pointerId, { k: 'stick', x, y, R }); b.style.left = x + 'px'; b.style.top = y + 'px'; b.classList.add('on'); return; }
  if (used('look')) return; const p = { k: 'look', x, y, x0: x, y0: y, t: performance.now(), mv: 0 }; PT.set(e.pointerId, p); if (useId === null) p.h = setTimeout(() => { if (PT.get(e.pointerId) === p && p.mv < 9 && G.mode === 'play' && !T.P.down) { p.k = 'aim'; T.press(p.x, p.y); } }, 230);
});
cv.addEventListener('pointermove', e => {
  const x = e.clientX, y = e.clientY, p = PT.get(e.pointerId); if (e.pointerType === 'mouse') { if (G.mode === 'title') T.hover(x, y); else if (locked()) { turn(e.movementX, e.movementY, .42); return; } G.mx = x; G.my = y; } if (!p) return;
  if (p.k === 'aim') { if (!locked()) T.drag(x, y); } else if (p.k === 'stick') { let a = (x - p.x) / p.R, b = (y - p.y) / p.R; const l = Math.hypot(a, b); if (l > 1) { p.x += (a - a / l) * p.R; p.y += (b - b / l) * p.R; a /= l; b /= l; } l < .12 ? stick(0, 0) : stick(a, b); } else { p.mv += Math.abs(x - p.x) + Math.abs(y - p.y); if (p.mv > 5 || p.m) turn(x - p.x, y - p.y); p.x = x; p.y = y; }
});
const drop = (id, up) => { const p = PT.get(id); if (!p) return; PT.delete(id); clearTimeout(p.h); if (p.k === 'stick') { stick(0, 0); const b = $('stick'); b.style.left = b.style.top = ''; b.classList.remove('on'); } else if (p.k === 'aim') T.release(); else if (up && !p.m && p.mv < 9 && performance.now() - p.t < 260 && G.mode === 'play' && useId === null) { T.press(p.x, p.y); setTimeout(() => { if (useId === null && ![...PT.values()].some(q => q.k === 'aim')) T.release(); }, 45); } };
cv.addEventListener('pointerup', e => drop(e.pointerId, true)); cv.addEventListener('pointercancel', e => drop(e.pointerId)); cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !PT.size) T.hover(null); }); cv.addEventListener('contextmenu', e => e.preventDefault());
/* le gros bouton : le garder enfoncé casse sous le viseur, le faire glisser tourne la tête */
const ub = $('use'); let ux = 0, uy = 0; const useOff = () => { if (useId === null) return; useId = null; ub.classList.remove('on'); T.release(); };
ub.addEventListener('pointerdown', e => { e.preventDefault(); SND.init(); if (dead() || G.mode !== 'play' || useId !== null) { skip(); return; } useId = e.pointerId; ux = e.clientX; uy = e.clientY; try { ub.setPointerCapture(useId); } catch { } ub.classList.add('on'); T.press(view.w / 2, view.h / 2); });
ub.addEventListener('pointermove', e => { if (e.pointerId !== useId) return; turn(e.clientX - ux, e.clientY - uy); ux = e.clientX; uy = e.clientY; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) ub.addEventListener(n, e => { if (e.pointerId === useId) useOff(); }); ub.addEventListener('contextmenu', e => e.preventDefault());
$('jump').addEventListener('pointerdown', e => { e.preventDefault(); SND.init(); if (G.mode === 'play' && !G.pause) P1.jump(); });

/* ---------- clavier et souris ---------- */
let noLock = false; const locked = () => document.pointerLockElement === cv; function lock() { if (noLock || locked() || !cv.requestPointerLock) return; try { cv.requestPointerLock()?.catch?.(() => { noLock = true; }); } catch { noLock = true; } } const unlock = () => { if (locked()) document.exitPointerLock(); };
document.addEventListener('pointerlockerror', () => { noLock = true; }); document.addEventListener('pointerlockchange', () => { if (!locked()) { T.release(); PT.clear(); } });
cv.addEventListener('wheel', e => { e.preventDefault(); if (dead() || G.mode !== 'play' || performance.now() - (wheel.t || 0) < 130) return; wheel.t = performance.now(); const o = T.TOOLS.filter(t => T.own(t.id)), i = o.findIndex(t => t.id === save.cur); UI.pickTool(o[(i + (e.deltaY > 0 ? 1 : -1) + o.length) % o.length].id); }, { passive: false }); const wheel = {};
for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false }); document.addEventListener('touchmove', e => { if (!e.target.closest?.('#sheet')) e.preventDefault(); }, { passive: false });
for (const n of ['pointerup', 'touchend', 'click']) document.addEventListener(n, () => SND.init(), true); // l'iPhone n'autorise le son qu'au relâchement
const KEY = new Set(), MOVE = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }; const walk = () => { let x = 0, y = 0; for (const k of KEY) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; } if (![...PT.values()].some(p => p.k === 'stick')) { me.ix = clamp(x, -1, 1); me.iz = clamp(y, -1, 1); if (x || y) save.seen.walk = 1; } };
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (UI.sheetOpen()) UI.closeSheet(); else if (G.mode === 'play') UI.openSheet(); return; } if (G.pause || e.metaKey || e.ctrlKey || e.altKey) return; const n = e.code.startsWith('Digit') ? +e.code[5] : +e.key; if (n >= 1 && n <= 8 && G.mode === 'play') { UI.pickTool(T.TOOLS[n - 1].id); return; }
  if (e.code === 'Space' && G.mode === 'play') { e.preventDefault(); if (!e.repeat) P1.jump(); } else if (MOVE[e.code] || e.code === 'ArrowLeft' || e.code === 'ArrowRight') { KEY.add(e.code); if (G.mode === 'play') { e.preventDefault(); walk(); } }
}); addEventListener('keyup', e => { KEY.delete(e.code); walk(); }); const letGo = () => { KEY.clear(); for (const k of [...PT.keys()]) drop(k); useOff(); walk(); T.release(); }; addEventListener('blur', letGo);

/* ---------- pendant le jeu : où sont les briques qui restent ? ---------- */
function follow(r) {
  const k = (KEY.has('ArrowLeft') - KEY.has('ArrowRight')) * 2.3 * r; if (k) me.yaw += k; if ((chkT -= r) < 0) {
    chkT = .3; let see = false; const f = view.port ? .74 : .82; for (let i = 0; i < g.n && !see; i++) if (g.st[i] === 1) { const a = cx(i) - me.x, b = cz(i) - me.z; if (a * a + b * b > 3600) continue; const s = X.toScreen(cx(i), cy(i), cz(i)); if (s.in && Math.abs(s.nx) < .95 && Math.abs(s.ny) < f) see = true; }
    G.few = g.left <= Math.max(14, g.n * .025); U.uHi.value = G.few ? 1 : 0; lost = see ? 0 : lost + .3; G.nb = !see || G.few ? nearest(me.x, me.z) : -1; UI.showFind(lost > .8 && g.left > 0 && !T.busy());
  }
  const b = G.nb ?? -1; if (b >= 0 && g.st[b] === 1) { X.beam(cx(b), cy(b), cz(b), true); UI.arrow(cx(b), cy(b), cz(b)); } else { X.beam(0, 0, 0, false); UI.arrow(null); }
}
/** Bond jusqu'aux briques les plus proches, en se posant à côté, face à elles. */
function find() { const i = nearest(me.x, me.z); if (i < 0) return; const x = cx(i), z = cz(i), d = Math.hypot(me.x - x, me.z - z) || 1; P1.hopTo(x + (me.x - x) / d * 5.5, z + (me.z - z) / d * 5.5); me.want = Math.atan2(me.x - x, me.z - z); lost = 0; UI.showFind(false); }

/* ---------- boucle ---------- */
let ghost = 0; export function tick(r) {
  if (G.pause) return; G.rdt = r; let dt = r * G.slow; if (G.hit > 0) { G.hit -= r; dt = 0; } G.dt = dt; G.t += dt; runLater();
  if (G.mode === 'intro') { introT -= r; rainT -= r; if (rainT < 0 && U.uBuild.value > .35 && U.uBuild.value < 3) { rainT = .05; SND.rattle(3, rand(12, 30), rand(-30, 30)); } if (introT < 1.25 && !cam.tfp) { cam.tfp = 1; cam.sp = .82; SND.whoosh(.35, .6); } if (introT <= 0) begin(); }
  if (G.mode === 'title' && !T.P.down) { ghost += r; if (ghost > 1.4) { const q = ghost * 1.1, w = Math.min(view.w * .36, 300); T.hover(view.w / 2 + Math.sin(q) * w, view.h * .5 + Math.sin(q * 2.3) * view.h * (view.port ? .09 : .2)); } } else if (G.mode === 'title') ghost = 0;
  if (G.mode === 'play') { if (me.want !== undefined) { let a = me.want - me.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); me.yaw += a * Math.min(1, r * 6); me.pitch = damp(me.pitch, -.42, 4, r); if (!me.hop && Math.abs(a) < .06) me.want = undefined; } P1.updPlayer(r); follow(r); }
  X.updCam(r, save.set.shake); T.update(dt); if (G.mode === 'title' && !started && g.left < g.n * .45) start(); if (G.mode === 'play') { if (!g.left) win(); if ((saveT -= r) < 0) { saveT = 5; saveNow(); } } if (G.mode === 'win') winSeq(r);
  updHands(r, save.cur, T.P.down, [T.P.sx / view.w * 2 - 1, 1 - T.P.sy / view.h * 2], T.ready(save.cur)); updLoose(dt); UI.update(r); SND.music();
}
let last = 0, acc = 0, nf = 0, bad = 0; function frame(n) { requestAnimationFrame(frame); const ms = n - last; last = n; if (document.hidden) return; const r = clamp(ms / 1000, .001, .05); tick(r); if (!G.pause) { X.anim(G.hit > 0 ? 0 : r * G.slow); X.render(); } if (ms < 200) { acc += ms; if (++nf >= 80) { const a = acc / nf; acc = nf = 0; if (a > 23 && Q.lvl < 3) { if (++bad > 1) { bad = 0; X.setQuality(Q.lvl + 1); } } else bad = 0; } } }
function fit() { X.resize(); if (G.mode === 'title') wall(); else if (G.def && G.mode === 'win') cam.td = X.fitDist(g.W, g.D, view.port ? 1.1 : 1.5); }
function boot() {
  load(); if (!save.total && matchMedia('(prefers-reduced-motion:reduce)').matches) save.set.shake = 0; if (save.total) document.getElementById('play').textContent = 'Continuer'; try { X.initGfx(cv); } catch (e) { const n = document.getElementById('err'); n.hidden = false; n.textContent = 'Ce navigateur ne sait pas afficher la 3D (WebGL). Essaie avec Safari ou Chrome à jour.'; return; }
  initModels(); initHands(); UI.initUI({ start, go, unlock, letGo, hop: P1.hopTo, next: () => go(G.idx < 5 ? G.idx + 1 : 6), find, saveNow }); addEventListener('resize', fit); document.addEventListener('visibilitychange', () => { if (document.hidden) { saveNow(); letGo(); SND.pause(true); } else { last = performance.now(); SND.pause(false); } }); addEventListener('pagehide', saveNow);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); saveNow(); setTimeout(() => location.reload(), 400); });
  if (qs.has('w')) { started = true; go(+qs.get('w')); } else title(); if (!G.manual) requestAnimationFrame(n => { last = n; frame(n); });
}
window.TR = { me, P1, topAt, G, g, cx, cy, cz, nearest, cam, view, U, Q, L, T, UI, X, SND, get save() { return save; }, go, begin, win, find, start, tick, step(n = 1, r = 1 / 60) { for (let i = 0; i < n; i++) { tick(r); X.anim(G.hit > 0 ? 0 : r * G.slow); } }, draw() { X.render(); } };
/* les polices d'abord : le chat qui dort écrit ses « z » avec */
Promise.race([document.fonts?.load('20px "Bagel Fat One"') ?? 0, new Promise(r => setTimeout(r, 900))]).then(boot, boot);
