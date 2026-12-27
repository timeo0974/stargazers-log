// TABLE RASE : chef d'orchestre. Entrée dans le monde, commandes, boucle.
import { G, save, load, store, parts, clamp, damp, on, emit, later, runLater, clearLater, rand, num } from './state.js';
import { g, alloc, install, settle, nearest, slotOf, cx, cz, cy, topAt, eachVisible } from './grid.js';
import * as X from './gfx.js';
import { cam, view, U, Q, floorU } from './gfx.js';
import * as T from './tools.js';
import * as PR from './progres.js';
import * as UI from './ui.js';
import * as P1 from './player.js';
import * as MO from './monde.js';
import { M } from './monde.js';
import { me, corps } from './player.js';
import { initHands, updHands } from './hands.js';
import { L, launch, updLoose, clearLoose } from './loose.js';
import { initModels } from './models.js';
import { TITLE, TOTAL, HOME, PAL, PW, PD, NPX, NPZ, wrap, genTitle, genParcel, run, regionOf, dessinOf, DESSINS, BIO, coeurs, MON } from './worlds.js';
import { SND, vib, toc, ios, journal } from './audio.js';
import * as NU from './nuage.js';
import * as H from './histoire.js';
import * as V from './vivant.js';
const qs = new URLSearchParams(location.search); G.manual = qs.has('test'); const app = document.getElementById('app'), cv = document.getElementById('cv'), $ = id => document.getElementById(id);

/* ---------- entrer dans le Grand Monde ---------- */
const reset = () => { clearLater(); clearLoose(); T.resetPlay(); X.clearFX(); X.beam(0, 0, 0, false); G.slow = 1; G.hit = 0; U.uHi.value = 0; G.nb = -1; winT = lost = 0; };
const parcelle = () => { const p = save.pos; return p ? [wrap(Math.floor(p[0] / PW), NPX), wrap(Math.floor(p[1] / PD), NPZ)] : HOME; }, dans = (v, n) => wrap(v, n) - n / 2; // le monde se referme : un pas au-delà du bord ramène de l'autre côté
export function go() {
  const p = save.pos, [px, pz] = parcelle(); H.migre(); MO.open(px, pz); reset(); M.ciel = regionOf(px, pz).B; X.buildScene(); if (p) P1.place(dans(p[0], PW), dans(p[1], PD), p[2]); else P1.place(0, 14, 0); U.uBuild.value = 99;
  Object.assign(cam, { of: 62, x: me.x, tx: me.x, z: me.z, tz: me.z, y: p ? 26 : 62, d: p ? 60 : 120, td: p ? 40 : 96, yaw: me.yaw, tyaw: me.yaw, pitch: .16, tp: .1, k: 1.2, fp: 0, tfp: 0 }); G.mode = 'intro'; introT = p ? 1.8 : 4.4; stick(0, 0); G.S = MO.slotAt(me.x, me.z); H.ouvre(); UI.enter(); UI.mode('intro'); UI.refresh(); SND.whoosh(.3, .7);
  if (!p) UI.banner('Table rase', `${num(TOTAL)} bottes de paille. Réveille-les toutes.`, 3); else if (save.n) UI.banner(M.ciel.nom, `Niveau ${PR.niveau()}`, 1.6);
}
let introT = 0, winT = 0, lost = 0, chkT = 0, saveT = 5, nuT = 20, started = false;
function begin() { G.mode = 'play'; cam.fp = cam.tfp = 1; UI.mode('play'); UI.hint(); if (KEY.size) walk(); if (useId !== null && !T.P.down && T.ready(save.cur)) T.press(view.w / 2, view.h / 2); } // un pouce ou une touche restés enfoncés reprennent
/** Titre : debout devant un mur qui porte le nom du jeu. Téléphone couché : le mur glisse à gauche, le bouton est à droite. */
const cote = () => view.bas ? (view.r + 12 * view.rem - view.l) / 2 : 0;
function wall() { const t = Math.tan(X.fpFov() * Math.PI / 360), d = Math.max(32.5 / (t * view.w / view.h), 25 / t); Object.assign(me, { x: cote() * 2 * d * t / view.h, z: -g.D / 2 + 8 + d, yaw: 0, on: true, vx: 0, vy: 0, vz: 0, amp: 0, hop: null, ix: 0, iz: 0 }); me.eye = view.port ? 17 : 12; me.y = me.eye; me.pitch = Math.atan2((view.port ? 15 : 17.5) - me.eye, d); }
function title() { MO.close(); alloc(1, 1, TITLE.W, TITLE.D, TITLE.H, 8192, PAL); install(g.S[0], run(genTitle()), 0, 0); settle(g.S); reset(); X.buildScene(TITLE); G.mode = 'title'; UI.mode('title'); cam.fp = cam.tfp = 1; wall(); U.uBuild.value = 0; MO.ahead(...parcelle()); }
/** L'ouverture dessinée, une seule fois par partie. Les essais la passent, sauf avec « recit ». */
function recit(f) { if (save.hist?.vu || G.manual && !qs.has('recit')) f(); else H.prologue(f); }
/** Sans partie sur cet appareil, on laisse au compte quelques secondes pour répondre avant d'en commencer une neuve. */
function entre() { if (save.n || NU.N.etat !== 'attente') { recit(go); return; } let ok = false; const va = () => { if (ok) return; ok = true; $('ban').replaceChildren(); recit(go); }; UI.banner('', 'Je cherche ta partie', 8); NU.pret.then(va); setTimeout(va, 7000); }
function start() { if (started) return; started = true; SND.init(); SND.click(); const s = g.S[0]; if (s.left > s.n * .1) { for (const x of [-18, 0, 18]) T.boom(x, 12, -g.D / 2 + 4, 17, { k: 1.1 }); T.boom(0, 28, -g.D / 2 + 4, 22, { k: 1 }); } later(1.5, entre); setTimeout(() => $('title').hidden = true, 60); }
const saveNow = () => { if (G.mode === 'title' || G.mode === 'boot') return; if (G.mode === 'win') for (const s of g.S) if (!s.left && !s.fini) compte(s); save.pos = [Math.round(MO.absX(me.x) * 10) / 10, Math.round(MO.absZ(me.z) * 10) / 10, +me.yaw.toFixed(2)]; save.best = Math.max(save.best, G.comboMax); MO.saveSlots(); store(); };
/** Copie sur le compte : toutes les 20 s, et chaque fois que le joueur s'arrête (menu, app quittée). */
const garde = () => { saveNow(); nuT = 20; NU.pousse(); };
/** Une partie plus avancée arrive du compte. */
function retrouve() { MO.forget(); H.migre(); $('play').textContent = 'Continuer'; if (G.mode === 'title') { if (!started) MO.ahead(...parcelle()); } else { if (UI.sheetOpen()) UI.closeSheet(); go(); } if (save.n) UI.banner('Partie retrouvée', `${num(save.n)} bottes déjà défaites`, 2.4); }

/* ---------- une parcelle est vide ---------- */
const confetti = (x, z, n = 34) => { const S = G.fin; for (let k = 0; k < 4; k++) for (let q = 0; q < n; q++) later(k * .13 + q * .012, (x, z) => { const sx = k & 1 ? 1 : -1, sz = k > 1 ? 1 : -1; launch(S.s * g.CAP + (rand(S.n) | 0), x + sx * PW * .46, 1, z + sz * PD * .44, -sx * rand(2, 16), rand(24, 42), -sz * rand(2, 10), 12, rand(1.1, 1.9)); }, x, z); };
function compte(S) { S.fini = true; const d = dessinOf(S.px, S.pz), neuf = !save.album[d]; save.album[d] = (save.album[d] || 0) + 1; save.parc++; return { d, neuf, v: T.gain((neuf ? 4000 : 900) * PR.FX.propre()) }; }
/** Vidée au moment où elle sort de la fenêtre : la récompense sans la fête. */
on('leave', S => { if (!S.p || S.left || S.fini) return; const { v, neuf } = compte(S); UI.banner(neuf ? 'Nouveau dessin' : 'Parcelle propre', `+${num(v)} grains${neuf ? ', à voir dans l’album' : ''}`, 2.2); SND.win(); vib('propre'); });
function propre(S) {
  const r = compte(S), { v, neuf } = r, [x, z] = MO.midOf(S); G.fin = S; G.res = r; saveNow(); vib('propre'); floorU.uWin.value.set(x, z, 0, .001);
  if (!neuf) { UI.banner('Parcelle propre', `+${num(v)} grains`, 2.2); SND.win(); X.shake(.3); confetti(x, z, 16); return; }
  G.mode = 'win'; unlock(); T.stopTool(); T.endActs(); stick(0, 0); X.beam(0, 0, 0, false); U.uHi.value = 0; G.slow = .22; winT = .001; UI.mode('win'); UI.showFind(false);
}
/** Nouveau dessin : la caméra quitte les yeux du joueur et s'envole pour le montrer en entier. */
function winSeq(r) {
  const a = winT, [x, z] = MO.midOf(G.fin); winT += r; const at = t => a < t && winT >= t; if (at(.55)) { cam.of = 34; Object.assign(cam, { x, z, y: 0, tyaw: 0, yaw: 0, tp: 1.3, pitch: 1.1, k: 4, sp: .62, tfp: 0 }); plan(); cam.d = cam.td * .8; SND.whoosh(.4, .55); }
  if (at(.95)) { G.slow = 1; floorU.uWin.value.w = .001; SND.win(); X.shake(.4); confetti(x, z); vib('propre'); }
  if (winT > 1.1 && winT < 4.4 && Math.random() < r * 9) { const c = [[1, .05, .06], [1, .6, .01], [.02, .2, .8], [.05, .45, .1], [1, 1, 1]][Math.random() * 5 | 0]; X.chips(x + rand(-PW / 2, PW / 2), 0, z + rand(-PD / 2, PD / 2), 16, c, 16, 34); SND.pop(winT * 26 | 0, 0, .7); } if (at(2.5)) UI.winUI(G.res);
}
function next() { if (G.mode !== 'win') return; cam.tfp = 1; cam.sp = 1.3; G.mode = 'intro'; introT = .8; UI.mode('intro'); UI.refresh(); }

/* ---------- commandes tactiles : pouce gauche pour marcher, pouce droit pour regarder, gros bouton pour casser ---------- */
const SENS = () => .0058 * (390 / Math.min(view.w, view.h, 560)) * (save.set.look || 1), PT = new Map(), dead = () => G.pause || G.mode === 'win'; let useId = null;
function stick(x, y) { me.ix = x; me.iz = y; $('knob').style.transform = `translate(${x * 2.1}rem,${y * 2.1}rem)`; if (x || y) save.seen.walk = 1; }
const turn = (dx, dy, k = 1) => { me.want = undefined; P1.look(dx * SENS() * k, dy * SENS() * k); if (Math.abs(dx) + Math.abs(dy) > 2) save.seen.look = (save.seen.look || 0) + 1; };
const skip = () => { if (G.mode === 'intro' && introT > .8 && introT < 3.6) { introT = .8; cam.tfp = 1; cam.sp = 1.4; } };
const inStick = (x, y) => G.mode === 'play' && x < view.w * (view.port ? .46 : .36) && y > view.h * (view.port ? .52 : .34);
/* Sur iPhone, un interrupteur transparent recouvre l'écran : chaque toucher fait « toc ». Il reçoit les doigts à la place du canevas. */
const pt = ios ? toc(app).lastChild : cv;
pt.addEventListener('pointerdown', e => {
  e.preventDefault(); SND.init(); if (dead()) return; if (G.mode === 'intro') { skip(); return; } if (e.pointerType === 'mouse') try { cv.setPointerCapture(e.pointerId); } catch { } const x = e.clientX, y = e.clientY;
  if (e.pointerType === 'mouse') { if (G.mode === 'title') { PT.set(e.pointerId, { k: 'aim' }); T.press(x, y); return; } lock(); if (e.button === 2) PT.set(e.pointerId, { k: 'look', x, y, m: 1 }); else { PT.set(e.pointerId, { k: 'aim', m: 1 }); locked() ? T.press(view.w / 2, view.h / 2) : T.press(x, y); } return; }
  if (G.mode === 'title') { PT.set(e.pointerId, { k: 'aim' }); T.press(x, y); return; } const used = k => [...PT.values()].some(p => p.k === k);
  if (inStick(x, y) && !used('stick')) { const R = 3.4 * view.rem, b = $('stick'); PT.set(e.pointerId, { k: 'stick', x, y, R }); b.style.left = x + 'px'; b.style.top = y + 'px'; b.classList.add('on'); return; }
  if (used('look')) return; const p = { k: 'look', x, y, x0: x, y0: y, t: performance.now(), mv: 0 }; PT.set(e.pointerId, p); if (useId === null) p.h = setTimeout(() => { if (PT.get(e.pointerId) === p && p.mv < 9 && G.mode === 'play' && !T.P.down) { p.k = 'aim'; T.press(p.x, p.y); } }, 230);
});
pt.addEventListener('pointermove', e => {
  const x = e.clientX, y = e.clientY, p = PT.get(e.pointerId); if (e.pointerType === 'mouse') { if (G.mode === 'title') T.hover(x, y); else if (locked()) { turn(e.movementX, e.movementY, .42); return; } G.mx = x; G.my = y; } if (!p) return;
  if (p.k === 'aim') { if (!locked()) T.drag(x, y); } else if (p.k === 'stick') { let a = (x - p.x) / p.R, b = (y - p.y) / p.R; const l = Math.hypot(a, b); if (l > 1) { p.x += (a - a / l) * p.R; p.y += (b - b / l) * p.R; a /= l; b /= l; } l < .12 ? stick(0, 0) : stick(a, b); } else { p.mv += Math.abs(x - p.x) + Math.abs(y - p.y); if (p.mv > 5 || p.m) turn(x - p.x, y - p.y); p.x = x; p.y = y; }
});
const drop = (id, up) => { const p = PT.get(id); if (!p) return; PT.delete(id); clearTimeout(p.h); if (p.k === 'stick') { stick(0, 0); const b = $('stick'); b.style.left = b.style.top = ''; b.classList.remove('on'); } else if (p.k === 'aim') T.release(); else if (up && !p.m && p.mv < 9 && performance.now() - p.t < 260 && G.mode === 'play' && useId === null) { T.press(p.x, p.y); setTimeout(() => { if (useId === null && ![...PT.values()].some(q => q.k === 'aim')) T.release(); }, 45); } };
pt.addEventListener('pointerup', e => drop(e.pointerId, true)); pt.addEventListener('pointercancel', e => drop(e.pointerId)); pt.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !PT.size) T.hover(null); }); pt.addEventListener('contextmenu', e => e.preventDefault());
/* le gros bouton : le garder enfoncé casse sous le viseur, le faire glisser tourne la tête */
const ub = $('use'); let ux = 0, uy = 0; const useOff = () => { if (useId === null) return; useId = null; ub.classList.remove('on'); T.release(); };
ub.addEventListener('pointerdown', e => { e.preventDefault(); SND.init(); if (dead() || G.mode !== 'play' || useId !== null) { skip(); return; } useId = e.pointerId; ux = e.clientX; uy = e.clientY; if (e.pointerType === 'mouse') try { ub.setPointerCapture(useId); } catch { } ub.classList.add('on'); T.press(view.w / 2, view.h / 2); });
ub.addEventListener('pointermove', e => { if (e.pointerId !== useId) return; turn(e.clientX - ux, e.clientY - uy); ux = e.clientX; uy = e.clientY; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) ub.addEventListener(n, e => { if (e.pointerId === useId) useOff(); }); ub.addEventListener('contextmenu', e => e.preventDefault());
$('jump').addEventListener('pointerdown', e => { e.preventDefault(); SND.init(); if (G.mode === 'play' && !G.pause) { P1.jump(); vib('saut'); } }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('jump').addEventListener(n, () => { me.hold = false; }); toc(ub); toc($('jump'));

/* ---------- clavier et souris ---------- */
let noLock = false, vuLock = false; const locked = () => document.pointerLockElement === cv; function lock() { if (noLock || locked() || !cv.requestPointerLock) return; try { cv.requestPointerLock()?.catch?.(refus); } catch { refus(); } } const refus = () => { if (!vuLock) noLock = true; }; // un refus passager (clic juste après Échap) n'est pas un navigateur qui refuse toujours
 const unlock = () => { if (locked()) document.exitPointerLock(); };
document.addEventListener('pointerlockerror', () => refus()); document.addEventListener('pointerlockchange', () => { if (locked()) vuLock = true; else { T.release(); PT.clear(); } });
cv.addEventListener('wheel', e => { e.preventDefault(); if (dead() || G.mode !== 'play' || performance.now() - (wheel.t || 0) < 130) return; wheel.t = performance.now(); const o = PR.TOOLS.filter(t => PR.own(t.id)), i = o.findIndex(t => t.id === save.cur); UI.pickTool(o[(i + (e.deltaY > 0 ? 1 : -1) + o.length) % o.length].id); }, { passive: false }); const wheel = {};
document.addEventListener('touchstart', e => { const x = e.changedTouches[0].clientX; if (e.cancelable && (x < 26 || x > view.w - 26) && e.target.closest?.('#app')) e.preventDefault(); }, { passive: false }); // Safari : un pouce parti du bord ne doit pas revenir à la page précédente
for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false }); document.addEventListener('touchmove', e => { if (e.cancelable && !e.target.closest?.('#sheet')) e.preventDefault(); }, { passive: false });
for (const n of ['pointerup', 'touchend', 'click']) document.addEventListener(n, () => SND.init(), true); // l'iPhone n'autorise le son qu'au relâchement
const KEY = new Set(), MOVE = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }; const walk = () => { let x = 0, y = 0; for (const k of KEY) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; } if (![...PT.values()].some(p => p.k === 'stick')) { me.ix = clamp(x, -1, 1); me.iz = clamp(y, -1, 1); if (x || y) save.seen.walk = 1; } };
addEventListener('keydown', e => {
  if (H.planche()) { if (e.key === 'Enter' || e.code === 'Space' || e.key === 'Escape') { e.preventDefault(); if (!e.repeat) H.avancePlanche(); } return; } if (e.key === 'Enter' && G.mode === 'win' && !$('win').hidden) { e.preventDefault(); if (!e.repeat) next(); return; } if (e.key === 'Escape') { if (UI.sheetOpen()) UI.closeSheet(); else if (G.mode === 'play') UI.openSheet(); return; } if (G.pause || e.metaKey || e.ctrlKey || e.altKey) return; const n = e.code.startsWith('Digit') ? +e.code[5] : +e.key; if (n >= 1 && n <= 8 && G.mode === 'play') { UI.pickTool(PR.TOOLS[n - 1].id); return; }
  if (e.code === 'Space' && G.mode === 'play') { e.preventDefault(); if (!e.repeat) P1.jump(); } else if (MOVE[e.code] || e.code === 'ArrowLeft' || e.code === 'ArrowRight') { KEY.add(e.code); if (G.mode === 'play') { e.preventDefault(); walk(); } }
}); addEventListener('keyup', e => { KEY.delete(e.code); if (e.code === 'Space') { me.hold = false; if (G.mode === 'play' && !G.pause) e.preventDefault(); } walk(); }); const letGo = () => { KEY.clear(); me.hold = false; for (const k of [...PT.keys()]) drop(k); useOff(); walk(); T.release(); }; addEventListener('blur', letGo);

/* ---------- pendant le jeu : la parcelle à finir ---------- */
function guide(r) {
  const k = (KEY.has('ArrowLeft') - KEY.has('ArrowRight')) * 2.3 * r; if (k) me.yaw += k; if ((chkT -= r) < 0) {
    chkT = .3; G.S = MO.slotAt(me.x, me.z); const B = regionOf(G.S.px, G.S.pz).B; if (B !== M.ciel) { M.ciel = B; UI.lieu(B); } let F = null, m = 62; for (const s of g.S) if (T.presque(s)) { const [x, z] = MO.midOf(s), d = Math.hypot(x - me.x, z - me.z); if (d < m) { m = d; F = s; } }
    G.few = F; if (F) { const [x, z] = MO.midOf(F); U.uHiR.value.set(x, z, PW / 2, PD / 2); } U.uHi.value = F ? 1 : 0; G.nb = F ? nearest(me.x, me.z, i => slotOf(i) === F, 90) : -1; lost = F && G.nb >= 0 && Math.hypot(cx(G.nb) - me.x, cz(G.nb) - me.z) > 15 ? lost + .3 : 0; if (lost > 1.4 && !T.busy()) UI.showFind(true); else UI.showFind(H.loin(), 'Rejoindre l’histoire');
  }
  const b = G.nb, o = H.maj(r); if (b >= 0 && g.st[b] === 1 && G.few) { X.beam(cx(b), cy(b), cz(b), true); UI.arrow(cx(b), cy(b), cz(b)); } else if (o) { X.beam(o.x, o.y - 1, o.z, true); UI.arrow(o.x, o.y, o.z); } else { X.beam(0, 0, 0, false); UI.arrow(null); }
}
/** Bond jusqu'aux derniers blocs, en se posant à côté, face à elles. */
function find() { if (H.loin() && lost <= 1.4) { if (H.rejoint()) go(); return; } const i = G.few ? nearest(me.x, me.z, i => slotOf(i) === G.few, 90) : nearest(me.x, me.z); if (i < 0) return; const x = cx(i), z = cz(i), d = Math.hypot(me.x - x, me.z - z) || 1; const X = x + (me.x - x) / d * 5.5, Z = z + (me.z - z) / d * 5.5; if (cy(i) > Math.max(0, topAt(X, Z)) * 1.2 + 9) P1.hopTo(x, z); else { P1.hopTo(X, Z); me.want = Math.atan2(me.x - x, me.z - z); } lost = 0; UI.showFind(false); }

/* ---------- boucle ---------- */
let ghost = 0; export function tick(r) {
  if (G.pause) return; G.rdt = r; let dt = r * G.slow; if (G.hit > 0) { G.hit -= r; dt = 0; } G.dt = dt; G.t += dt; runLater(); corps.v = PR.FX.vitesse(); corps.saut = PR.FX.saut(); corps.deux = PR.sk('double'); corps.plane = PR.sk('plane');
  if (G.mode === 'intro') { introT -= r; if (introT < 1.25 && !cam.tfp) { cam.tfp = 1; cam.sp = .82; SND.whoosh(.35, .6); } if (introT <= 0) begin(); }
  if (G.mode === 'title' && !T.P.down) { ghost += r; if (ghost > 1.4) { const q = ghost * 1.1, w = Math.min(view.w * .36, 300); T.hover(view.w / 2 - cote() + Math.sin(q) * w, view.h * .5 + Math.sin(q * 2.3) * view.h * (view.port ? .09 : .2)); } } else if (G.mode === 'title') ghost = 0;
  if (G.mode === 'play') { if (me.want !== undefined) { let a = me.want - me.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); me.yaw += a * Math.min(1, r * 6); me.pitch = damp(me.pitch, -.42, 4, r); if (!me.hop && Math.abs(a) < .06) me.want = undefined; } P1.updPlayer(r); MO.follow(me.x, me.z); guide(r); }
  X.updCam(r, save.set.shake); T.update(dt); if (G.mode === 'title' && !started && g.S[0].left < g.S[0].n * .45) start(); if (G.mode === 'play') { for (const s of g.S) if (!s.left && !s.fini) { propre(s); break; } if ((saveT -= r) < 0) { saveT = 5; saveNow(); } if ((nuT -= r) < 0) garde(); } if (G.mode === 'win') winSeq(r);
  updHands(r, save.cur, T.P.down, [T.P.sx / view.w * 2 - 1, 1 - T.P.sy / view.h * 2], T.ready(save.cur)); updLoose(dt); V.updVivant(dt); UI.update(r); SND.music(); SND.ambiance(r);
}
let last = 0, acc = 0, nf = 0, bad = 0; function frame(n) { requestAnimationFrame(frame); const ms = n - last; last = n; if (document.hidden) return; const r = clamp(ms / 1000, .001, .05); tick(r); if (!G.pause) { X.anim(G.hit > 0 ? 0 : r * G.slow); X.render(); } MO.prep(G.mode === 'title' || G.pause ? 7 : 2.2); jauge(ms); }
/** Mesure la fluidité et baisse la qualité si l'appareil peine : vite s'il rame franchement, sans se laisser tromper par une image longue isolée. */
let lents = 0; function jauge(ms) { if (ms > 1500 || Q.lvl > 2) return; acc += ms; nf++; if (ms > 40) lents++; const rame = acc > 1100 && lents > nf * .6; if (!rame && nf < 80) return; const a = acc / nf; acc = nf = lents = 0; if (rame || a > 23) { if (++bad > 1) { bad = 0; X.setQuality(Q.lvl + (a > 90 ? 2 : 1)); } } else bad = 0; }
/** Vue d'en haut : le dessin entier. Téléphone couché : il glisse à gauche, le texte est à droite. */
function plan() { const [x, z] = MO.midOf(G.fin), b = view.bas; cam.td = X.fitDist(PW, PD, view.port ? 1.12 : b ? 1.15 : 1.6); cam.tz = z + (view.port || b ? 0 : 3); cam.tx = x + (b ? (view.r + 15 * view.rem - view.l) * cam.td * Math.tan(cam.of * Math.PI / 360) / view.h : 0); }
/** Marges de l'encoche. Un iPhone couché dont la page couvre tout l'écran sans les connaître (page dans un cadre) les reçoit d'ici. */
function marges() { const s = document.documentElement.style, V = { '--l': 59, '--r': 59, '--b': 21 }, L = Math.max(screen.width, screen.height), lit = () => { const q = $('sonde').getBoundingClientRect(); view.l = q.left; view.r = view.w - q.right; }; for (const k in V) s.removeProperty(k); lit(); if (/iPhone/.test(navigator.userAgent) && L >= 812 && !view.port && view.w >= L - 1 && view.l < 1) { for (const k in V) s.setProperty(k, V[k] + 'px'); lit(); } }
function fit() { X.resize(); marges(); if (G.mode === 'title') wall(); else if (G.mode === 'win' && !cam.tfp) plan(); }
function boot() {
  load(); H.migre(); if (!save.n && matchMedia('(prefers-reduced-motion:reduce)').matches) save.set.shake = 0; if (save.n) document.getElementById('play').textContent = 'Continuer'; try { X.initGfx(cv); } catch (e) { const n = document.getElementById('err'); n.hidden = false; n.textContent = 'Ce navigateur ne sait pas afficher la 3D (WebGL). Essaie avec Safari ou Chrome à jour.'; return; }
  initModels(); initHands(); V.initVivant(); UI.initUI({ start, unlock, letGo, hop: P1.hopTo, next, find, saveNow: garde, zero() { MO.forget(); recit(go); } }); H.init({ braise: UI.vignette('braise'), souffleur: UI.vignette('souffleur') }, toc); on('planche', () => { letGo(); unlock(); }); marges(); addEventListener('resize', fit); let vu = 0; if (window.ResizeObserver) new ResizeObserver(() => { cancelAnimationFrame(vu); vu = requestAnimationFrame(() => { const n = $('app'); if (n.clientWidth !== view.w || n.clientHeight !== view.h) fit(); }); }).observe($('app')); /* iPhone : la taille n'est juste qu'après la rotation */ document.addEventListener('visibilitychange', () => { if (document.hidden) { garde(); letGo(); SND.pause(true); } else { last = performance.now(); SND.pause(false); } }); addEventListener('pagehide', garde);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); garde(); setTimeout(() => location.reload(), 400); });
  if (qs.has('w')) { started = true; const B = qs.get('w'); if (BIO[B] && !save.pos) save.pos = endroit(B); go(); } else title(); NU.ouvre(retrouve); if (!G.manual) requestAnimationFrame(n => { last = n; frame(n); });
}
/** Pour les essais : le centre de la région de décor B la plus proche du départ. */
const endroit = B => { for (let R = 0; R < 60; R++) for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (Math.max(Math.abs(a), Math.abs(b)) === R && regionOf(HOME[0] + a * 3, HOME[1] + b * 3).B === BIO[B]) return [(HOME[0] + a * 3 + .5) * PW, (HOME[1] + b * 3 + .5) * PD + 12, 0]; };
window.TR = { coeurs, H, V, NU, me, P1, topAt, G, g, cx, cy, cz, nearest, slotOf, eachVisible, cam, view, U, Q, L, T, PR, UI, X, SND, MO, M, vibs: journal, endroit, parts, parcelle: (x, z) => run(genParcel(x, z)), consts: { MON, TOTAL, PW, PD, NPX, NPZ, HOME, DESSINS, BIO }, regionOf, dessinOf, get save() { return save; }, go, begin, find, start, next, saveNow, tick, step(n = 1, r = 1 / 60) { for (let i = 0; i < n; i++) { tick(r); X.anim(G.hit > 0 ? 0 : r * G.slow); } }, draw() { while (!MO.prep(1000)); X.render(); } };
/* les polices d'abord : le chat qui dort écrit ses « z » avec */
Promise.race([document.fonts?.load('20px "Bagel Fat One"') ?? 0, new Promise(r => setTimeout(r, 900))]).then(boot, boot);
