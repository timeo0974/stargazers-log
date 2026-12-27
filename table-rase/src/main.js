// TABLE RASE : chef d'orchestre. Chargement des mondes, doigts, caméra, boucle.
import { G, save, load, store, pack, unpack, clamp, damp, on, emit, later, runLater, clearLater, rand } from './state.js';
import { g, build, resetSupport, checkAll, newMark, nearest, cx, cz, cy, topAt, BH } from './grid.js';
import * as X from './gfx.js';
import { cam, view, U, Q, floorU } from './gfx.js';
import * as T from './tools.js';
import * as UI from './ui.js';
import { L, launch, updLoose, clearLoose } from './loose.js';
import { initModels } from './models.js';
import { WORLDS, TITLE, endless, makeWorld } from './worlds.js';
import { SND } from './audio.js';
const qs = new URLSearchParams(location.search); G.manual = qs.has('test'); const app = document.getElementById('app'), cv = document.getElementById('cv');

/* ---------- mondes ---------- */
const PX = [16, 14, 12.5, 11.5, 10.5, 10]; const defOf = i => WORLDS[i] || endless(save.inf || 0);
function enter(d, idx, gone) { clearLater(); clearLoose(); const V = makeWorld(d); build(V, { seed: d.seed, or: d.or, bombe: d.bombe, prisme: d.prisme, pal: Object.values(d.pal), gone }); resetSupport(); newMark(); T.resetPlay(); X.clearFX(); X.buildScene(d); G.def = d; G.idx = idx; G.slow = 1; G.hit = 0; U.uHi.value = 0; G.few = false; winT = 0; idle = 0; }
export function go(i, fresh) {
  const d = defOf(i), s = save.worlds[d.id]; save.world = i; let gone = null; if (s?.gone && !s.done && !fresh) try { gone = unpack(s.gone); } catch { } enter(d, i, gone); if (!g.left) { enter(d, i, null); gone = null; } const again = !!s?.done; if (gone) { T.stats.t = s.t || 0; G.comboMax = s.combo || 0; } G.replay = again;
  cam.yaw = cam.tyaw = 0; cam.tp = .98; cam.pitch = 1.12; cam.tx = cam.x = 0; cam.tz = cam.z = 0; cam.d = X.fitDist(g.W, g.D, 1.12); cam.td = cam.d; G.play = Math.min(X.playDist(PX[Math.min(i, 5)] * view.rem / 16), X.fitDist(g.W, g.D)); U.uBuild.value = 0; G.mode = 'intro'; introT = gone ? 1.6 : 2.6; UI.setWorldUI(d); UI.mode('intro'); UI.refresh(); if (!gone) UI.banner(d.name, `${g.n.toLocaleString('fr-FR')} briques à faire disparaître`, 2.3); SND.whoosh(.3, .7);
}
let introT = 0, winT = 0, idle = 0, rainT = 0, chkT = 0, saveT = 0, started = false;
function begin() { G.mode = 'play'; checkAll(); UI.mode('play'); cam.td = G.play; const b = nearest(0, g.D * .12); if (b >= 0) { cam.tx = clamp(cx(b), -g.W * .3, g.W * .3) * .5; cam.tz = cz(b) * .6; } UI.hint(); }
function title() { enter(TITLE, -1, null); G.mode = 'title'; UI.mode('title'); floorU.uAll.value = 9; cam.yaw = cam.tyaw = 0; cam.tp = cam.pitch = 1.18; cam.tx = cam.x = 0; cam.td = X.fitDist(g.W, g.D, view.port ? 1.08 : 1.5); cam.d = cam.td * 1.25; cam.tz = cam.z = view.port ? 5 : 9; U.uBuild.value = 0; }
function start() { if (started) return; started = true; SND.init(); SND.click(); if (g.left > g.n * .1) T.boom(0, 0, 0, 40, { k: 1.1 }); later(1.15, () => go(save.world || 0)); setTimeout(() => document.getElementById('title').hidden = true, 60); }
function snap() { if (G.mode !== 'play' && G.mode !== 'intro') return; const s = save.worlds[G.def.id] || {}; if (s.done && G.replay && !g.left) return; save.worlds[G.def.id] = { ...s, left: s.done ? 0 : g.left, n: g.n, t: T.stats.t, combo: Math.max(s.combo || 0, G.comboMax), gone: s.done ? undefined : pack(g.n, i => g.st[i] === 2) }; }
const saveNow = () => { snap(); store(); };
function win() {
  G.mode = 'win'; T.stopTool(); T.endActs(); G.slow = .22; winT = .001; const d = G.def, s = save.worlds[d.id] || {}, first = !s.done, bonus = Math.round((first ? 1 : .35) * (90 + g.n * .22)); save.coins += bonus; save.total += bonus; save.worlds[d.id] = { done: true, left: 0, n: g.n, t: T.stats.t, best: Math.min(s.best || 1e9, T.stats.t), combo: Math.max(s.combo || 0, G.comboMax) }; G.res = { n: g.n, t: T.stats.t, combo: G.comboMax, bonus, next: G.idx < 5 ? 'Monde suivant' : 'Un monde de plus' }; if (G.idx > 5) { delete save.worlds[d.id]; save.inf = (save.inf || 0) + 1; } save.world = Math.min(6, G.idx + 1); store(); UI.mode('win'); UI.showFind(false);
}
function winSeq(r) {
  const a = winT; winT += r; const at = t => a < t && winT >= t; if (at(.75)) { G.slow = 1; floorU.uAll.value = .001; SND.win(); X.shake(.4); for (let k = 0; k < 4; k++) for (let q = 0; q < 34; q++) later(k * .13 + q * .012, () => { const sx = k & 1 ? 1 : -1, sz = k > 1 ? 1 : -1, v = g.W * .32; launch(rand(g.n) | 0, sx * g.W * .46, 1, sz * g.D * .44, -sx * rand(.1, 1) * v, rand(24, 42), -sz * rand(.1, 1) * v * .6, 12, rand(1.1, 1.9)); }); navigator.vibrate && save.set.vib && navigator.vibrate([30, 40, 30, 40, 120]); cam.tx = 0; cam.tz = view.port ? -g.D * .02 : g.D * .05; cam.td = X.fitDist(g.W, g.D, view.port ? 1.1 : 1.5); cam.tyaw = 0; cam.tp = 1.22; cam.k = 4; }
  if (winT > .9 && winT < 4.4 && Math.random() < r * 9) { const c = [[1, .05, .06], [1, .6, .01], [.02, .2, .8], [.05, .45, .1], [1, 1, 1]][Math.random() * 5 | 0]; X.chips(rand(-g.W / 2, g.W / 2), 0, rand(-g.D / 2, g.D / 2), 16, c, 16, 34); SND.pop(winT * 26 | 0, 0, .7); } if (at(2.1)) UI.winUI(G.def, G.res);
}

/* ---------- doigts et souris ---------- */
const MOUSE = matchMedia('(hover:hover)').matches, PT = new Map(); let ges = null, pend = null; const dead = () => G.pause || G.mode === 'win' || !cam;
const cmid = () => { const [a, b] = [...PT.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) }; };
/** Déplace la caméra de dx, dy pixels, comme si on tirait la table. */
function pan(dx, dy) { const u = 2 * Math.tan(X.camera.fov * Math.PI / 360) * cam.d / view.h, a = -dx * u, b = -dy * u / Math.sin(cam.pitch), c = Math.cos(cam.yaw), s = Math.sin(cam.yaw); cam.tx = clamp(cam.tx + a * c + b * s, -g.W / 2, g.W / 2); cam.tz = clamp(cam.tz - a * s + b * c, -g.D / 2, g.D / 2); }
const zoom = k => { cam.td = clamp(cam.td * k, X.playDist(34 * view.rem / 16), X.fitDist(g.W, g.D, 1.15)); };
const SLOW = { marteau: 1, bille: 1, dynamite: 1, tornade: 1, trou: 1 };
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); SND.init(); idle = 0; if (dead()) return; if (G.mode === 'intro') { if (introT < 1.9) { U.uBuild.value = 99; introT = 0; } return; } try { cv.setPointerCapture(e.pointerId); } catch { } const m = e.pointerType === 'mouse'; PT.set(e.pointerId, { x: e.clientX, y: e.clientY, m });
  if (m && e.button) { ges = { k: 'pan', x: e.clientX, y: e.clientY }; save.seen.cam = 1; return; } if (PT.size === 2) { if (pend) { clearTimeout(pend.t); pend = null; } T.release(); if (G.mode === 'title') return; ges = { k: 'two', ...cmid(), rot: 0 }; return; } if (PT.size > 2) return;
  const x = e.clientX, y = e.clientY, id = G.mode === 'title' ? 'main' : save.cur; if (!m && SLOW[id]) { pend = { x, y, t: setTimeout(() => { pend = null; if (PT.size === 1) { const p = [...PT.values()][0]; T.press(p.x, p.y); } }, 55) }; } else T.press(x, y);
});
cv.addEventListener('pointermove', e => {
  const p = PT.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && MOUSE && !dead()) T.hover(e.clientX, e.clientY); return; } p.x = e.clientX; p.y = e.clientY; idle = 0; if (e.pointerType === 'mouse') T.hover(p.x, p.y);
  if (ges?.k === 'pan') { pan(p.x - ges.x, p.y - ges.y); ges.x = p.x; ges.y = p.y; cam.k = 26; } else if (ges?.k === 'two' && PT.size >= 2) { const m = cmid(); pan(m.x - ges.x, m.y - ges.y); zoom(ges.d / m.d); let a = m.a - ges.a; a = Math.atan2(Math.sin(a), Math.cos(a)); ges.rot += a; if (Math.abs(ges.rot) > .22) { ges.on = true; } if (ges.on) cam.tyaw = clamp(cam.tyaw + a, -.9, .9); Object.assign(ges, m); cam.k = 24; save.seen.cam = 1; } else if (T.P.down) T.drag(p.x, p.y);
});
const upp = e => { if (!PT.delete(e.pointerId)) return; if (pend) { clearTimeout(pend.t); const p = pend; pend = null; if (e.type === 'pointerup' && !PT.size) { T.press(p.x, p.y); if (save.cur === 'marteau') { setTimeout(() => T.release(), 40); return; } } } T.release(); if (!PT.size) { ges = null; cam.k = 9; } };
cv.addEventListener('pointerup', upp); cv.addEventListener('pointercancel', upp); cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !PT.size) T.hover(null); }); cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); if (dead() || G.mode !== 'play') return; zoom(Math.exp(clamp(e.deltaY, -90, 90) * .0022)); save.seen.cam = 1; }, { passive: false }); for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false }); document.addEventListener('touchmove', e => { if (!e.target.closest?.('#sheet')) e.preventDefault(); }, { passive: false });
for (const n of ['pointerup', 'touchend', 'click']) document.addEventListener(n, () => SND.init(), true); // l'iPhone n'autorise le son qu'au relâchement
const KEY = new Set(); addEventListener('keydown', e => { if (e.key === 'Escape') { if (UI.sheetOpen()) UI.closeSheet(); else if (G.mode === 'play') UI.openSheet(); return; } if (G.pause) return; const n = +e.key; if (n >= 1 && n <= 8 && G.mode === 'play') UI.pickTool(T.TOOLS[n - 1].id); else if (e.key.startsWith('Arrow')) { KEY.add(e.key); e.preventDefault(); } else if (e.key === '+' || e.key === '=') zoom(.88); else if (e.key === '-') zoom(1.14); }); addEventListener('keyup', e => KEY.delete(e.key)); addEventListener('blur', () => { KEY.clear(); PT.clear(); ges = null; T.release(); });

/* ---------- caméra pendant le jeu ---------- */
function follow(r) {
  if (KEY.size) { const v = 620 * r; pan((KEY.has('ArrowLeft') - KEY.has('ArrowRight')) * v, (KEY.has('ArrowUp') - KEY.has('ArrowDown')) * v); save.seen.cam = 1; idle = 0; }
  cam.auto = false; if (T.P.down && !ges) { const { sx, sy } = T.P, m = Math.min(view.w, view.h) * .16, t = view.port ? 118 * view.rem / 16 : 66, b = view.h - (view.port ? 178 : 92) * view.rem / 16, ax = sx < m ? (sx - m) / m : sx > view.w - m ? (sx - view.w + m) / m : 0, ay = sy < t ? (sy - t) / 90 : sy > b ? (sy - b) / 90 : 0; if (ax || ay) { const v = 430 * view.rem / 16 * r; pan(-clamp(ax, -1, 1) * v, -clamp(ay, -1, 1) * v); cam.auto = true; idle = 0; } }
  idle += r; if ((chkT -= r) < 0) { chkT = .5; let see = false; const f = view.port ? .62 : .66; for (let i = 0; i < g.n && !see; i++) if (g.st[i] === 1) { const s = X.toScreen(cx(i), cy(i), cz(i)); if (s.in && Math.abs(s.nx) < .92 && s.ny > -f && s.ny < .78) see = true; } G.see = see; const few = G.few = g.left <= Math.max(14, g.n * .025); U.uHi.value = few ? 1 : 0; UI.showFind(!see && g.left > 0 && idle < 1.2); if (!see && idle > 1.2 && !T.P.down && !T.busy()) find(); }
}
function find() { const i = nearest(cam.tx, cam.tz); if (i < 0) return; cam.tx = cx(i); cam.tz = cz(i) + (view.port ? 3 : 2); if (cam.td > G.play * 1.3) cam.td = G.play; idle = 0; UI.showFind(false); }

/* ---------- boucle ---------- */
let ghost = 0; export function tick(r) {
  if (G.pause) return; G.rdt = r; let dt = r * G.slow; if (G.hit > 0) { G.hit -= r; dt = 0; } G.dt = dt; G.t += dt; runLater();
  if (G.mode === 'intro') { introT -= r; rainT -= r; if (rainT < 0 && U.uBuild.value > .35 && U.uBuild.value < 3) { rainT = .05; SND.rattle(3, rand(12, 30), rand(-30, 30)); } if (introT <= 0) begin(); }
  if (G.mode === 'title' && !T.P.down) { ghost += r; if (ghost > 1.4) { const q = ghost * 1.1, w = Math.min(view.w * .36, 300); T.hover(view.w / 2 + Math.sin(q) * w, view.h * (view.port ? .4 : .36) + Math.sin(q * 2.3) * 40); } } else if (G.mode === 'title') ghost = 0;
  T.update(dt); if (G.mode === 'title' && !started && g.left < g.n * .2) start(); if (G.mode === 'play') { follow(r); if (!g.left) win(); if ((saveT -= r) < 0) { saveT = 5; saveNow(); } } if (G.mode === 'win') winSeq(r); updLoose(dt); X.updCam(r, save.set.shake); UI.update(r); SND.music();
}
let last = 0, acc = 0, nf = 0, bad = 0; function frame(n) { requestAnimationFrame(frame); const ms = n - last; last = n; if (document.hidden) return; const r = clamp(ms / 1000, .001, .05); tick(r); if (!G.pause) { X.anim(G.hit > 0 ? 0 : r * G.slow); X.render(); } if (ms < 200) { acc += ms; if (++nf >= 80) { const a = acc / nf; acc = nf = 0; if (a > 23 && Q.lvl < 3) { if (++bad > 1) { bad = 0; X.setQuality(Q.lvl + 1); } } else bad = 0; } } }
function fit() { X.resize(); if (G.mode === 'title') { cam.td = X.fitDist(g.W, g.D, view.port ? 1.08 : 1.5); cam.tz = view.port ? 5 : 9; } else if (G.def) { G.play = Math.min(X.playDist(PX[clamp(G.idx, 0, 5)] * view.rem / 16), X.fitDist(g.W, g.D)); if (G.mode === 'play') cam.td = G.play; else if (G.mode === 'win') cam.td = X.fitDist(g.W, g.D, view.port ? 1.1 : 1.5); } }
function boot() {
  load(); if (!save.total && matchMedia('(prefers-reduced-motion:reduce)').matches) save.set.shake = 0; if (save.total) document.getElementById('play').textContent = 'Continuer'; try { X.initGfx(cv); } catch (e) { const n = document.getElementById('err'); n.hidden = false; n.textContent = 'Ce navigateur ne sait pas afficher la 3D (WebGL). Essaie avec Safari ou Chrome à jour.'; return; }
  initModels(); UI.initUI({ start, go, next: () => go(G.idx < 5 ? G.idx + 1 : 6), find, saveNow }); addEventListener('resize', fit); document.addEventListener('visibilitychange', () => { if (document.hidden) { saveNow(); T.release(); SND.pause(true); } else { last = performance.now(); SND.pause(false); } }); addEventListener('pagehide', saveNow);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); saveNow(); setTimeout(() => location.reload(), 400); });
  if (qs.has('w')) { started = true; go(+qs.get('w')); } else title(); if (!G.manual) requestAnimationFrame(n => { last = n; frame(n); });
}
window.TR = { G, g, cx, cy, cz, nearest, cam, view, U, Q, L, T, UI, X, SND, get save() { return save; }, go, begin, win, find, start, tick, step(n = 1, r = 1 / 60) { for (let i = 0; i < n; i++) { tick(r); X.anim(G.hit > 0 ? 0 : r * G.slow); } }, draw() { X.render(); } };
/* les polices d'abord : le chat qui dort écrit ses « z » avec */
Promise.race([document.fonts?.load('20px "Bagel Fat One"') ?? 0, new Promise(r => setTimeout(r, 900))]).then(boot, boot);
