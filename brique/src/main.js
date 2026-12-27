// Chef d'orchestre : chargement, boucle, histoire, mode libre.
import * as THREE from 'three';
import { G, clamp, rand, pick, on, emit, easeInOut } from './state.js';
import { save, load, store, wipe } from './save.js';
import { initRender, setTheme, followSun, renderFrame, setQuality, autoQuality, camera, Q, view, toLocal, U, renderer, scene } from './render.js';
import { initPhysics, stepWorld, preStep, setGravity, GRAV, raycast, GR, world } from './physics.js';
import { initBlocks, syncBlocks, trimDebris, list, structs, spawn, remove, rumble, damage, nDebris, setGlow } from './blocks.js';
import { initFX, updateFX, FX, cableBegin, cableEnd } from './fx.js';
import { initAudio, unlock, suspend, SND, updateAudio, setListener, setMood, vol, setVol, audioInfo } from './audio.js';
import { initInput, I, S as IS, setHooks, clearInput, endFrame, releaseLock } from './input.js';
import { cam, updateCam, updateAim, aim, orbit, snapCam } from './cam.js';
import { pico, initPico, placePico, physPico, updatePico, setSkin, hitPico, respawn, mood, SKINS, picoRoot } from './pico.js';
import { TOOLS, ORDER, setTool, updateTools, resetTools, cur, explode, energy, stat } from './tools.js';
import { B, initBuild, updateBuild, undo, rotate, setCamPos, clearHist, place, setPiece } from './build.js';
import { initScore, updateScore, newStats, resetCombo, C } from './score.js';
import { later, runLater, clearLater, timeStep, slowmo, shake, vib } from './juice.js';
import { Level } from './level.js';
import { CHAPTERS, FREE } from './chapters.js';
import { TITLE } from './title.js';
import { CH, PROLOGUE, REVEAL, END_KEEP, END_LEAVE, SOULS } from './story.js';
import { TOYS } from './toys.js';
import * as UI from './ui.js';

const $ = UI.$, P = new URLSearchParams(location.search), wait = t => new Promise(r => setTimeout(r, t));
let level = null, chI = -1, marker = null, ghosts = [];
G.stock = 0; G.hasSoul = i => G.free || save.souls.includes(i); G.ends = () => save.ends.length;
G.hint = k => { if (k === 'build') { UI.pulse('bMode'); UI.hint('Appuie sur le bouton bleu pour construire.', 6); } if (k === 'glue') UI.hint('Dans la palette, active la colle : tes blocs se soudent entre eux.', 7); if (k === 'full') UI.hint('La table est pleine. Fais un peu de place, ou appuie sur Reset.', 4); };

/* ---------- chargement ---------- */
const prog = (v, t) => { $('lb').style.width = v + '%'; if (t) $('lt').textContent = t; };
const b64u8 = s => { const b = atob(s.trim()), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
async function boot() {
  try {
    if (typeof WebAssembly !== 'object' || typeof DecompressionStream === 'undefined') throw new Error('Ce navigateur est trop ancien. Il faut iOS 16.4, Chrome 91 ou plus récent.');
    prog(12, 'On déballe les blocs…'); await wait(20); const gz = b64u8($('wasm').textContent); $('wasm').remove(); globalThis.__BRIQUE_WASM = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    prog(38, 'On règle la gravité…'); await wait(10); await initPhysics(); globalThis.__BRIQUE_WASM = null; prog(58, 'On allume la lampe de l’atelier…'); await wait(10);
    load(); initRender($('cv')); initBlocks(); initFX(); initPico(); initBuild(); setCamPos(camera.position); initInput(); UI.initUI(); initScore(); applySettings(true); setSkin(save.skin); preStep(physPico); wire(); prog(78, 'On remonte la clé de Pico…'); await wait(10);
    const sfx = JSON.parse($('sfx').textContent); $('sfx').remove(); initAudio(sfx).catch(() => {}); vol.sfx = save.set.sfx; vol.mus = save.set.mus;
    loadLevel(TITLE); prog(100); G.mode = 'title'; requestAnimationFrame(frame); await wait(250); $('load').classList.add('out'); setTimeout(() => $('load').remove(), 700); titleMenu(); G.ready = true;
    if (P.has('ch')) startChapter(+P.get('ch') - 1, true); if (P.has('libre')) startFree([...FREE, ...CHAPTERS].find(d => d.id === P.get('libre')));
  } catch (e) { console.error(e); prog(100, /WebGL/i.test(e.message) ? 'La 3D est désactivée sur cet appareil. Active WebGL dans les réglages du navigateur, puis recharge la page.' : /ancien/.test(e.message) ? e.message : 'Le jeu n’a pas pu démarrer : ' + e.message); $('lb').style.background = '#e8553a'; }
}
function applySettings(q) { const s = save.set; vol.sfx = s.sfx; vol.mus = s.mus; setVol(); IS.sens = s.sens; IS.inv = s.inv; cam.shakeK = s.shake; if (q) setQuality(s.q === 'auto' ? (Math.min(devicePixelRatio, 3) * Math.max(innerWidth, innerHeight) > 1500 ? 2 : 1) : s.q); }

/* ---------- niveaux ---------- */
function loadLevel(def, prep) {
  clearLater(); resetTools(); clearHist(); FX.clear(); resetCombo(); ghosts.forEach(m => scene.remove(m)); ghosts = []; level?.dispose(); level = G.level = new Level(def); prep?.(level); G.silent = true; level.build(); setTheme(def.theme); setMood(def.mood); G.silent = false; G.stats = newStats(); G.slowT = 0; G.slow = 1; G.hitstop = 0; setGravity(GRAV); G.lowGrav = G.userSlow = false; B.on = false; B.toy = null; B.a = null; B.manual = false; G.inf = false; cam.cine = null; cam.want = 8.2; marker = null; G.stockF = 0;
  placePico({ x: def.spawn[0], y: def.spawn[1] + .2, z: def.spawn[2] }, Math.PI + (def.yaw || 0)); snapCam(pico, def.yaw || 0); pico.hidden = def.id === 'titre'; pico.frozen = pico.hidden; cam.trauma = 0; Object.assign(level.n0 = {}, { s: level.specs.length, a: level.afters.length, t: level.ticks.length });
}
const setMode = m => { G.mode = m; I.on = m === 'jeu'; if (I.on && cam.cine) { cam.cine = null; cam.back = 1; } clearInput(); UI.hud(m === 'jeu'); UI.closeOverlays(); if (m !== 'jeu') { releaseLock(); if (B.on && m !== 'pause') B.on = false; } };

/* ---------- titre ---------- */
let idle = 0; const ndc = new THREE.Vector2(), rc = new THREE.Raycaster();
function titleShot(x, y) { ndc.set(x / view.w * 2 - 1, 1 - y / view.h * 2); rc.setFromCamera(ndc, camera); const o = rc.ray.origin, d = rc.ray.direction, b = spawn({ m: 'metal', s: 'ball', x: o.x + d.x * 3, y: o.y + d.y * 3 - .4, z: o.z + d.z * 3, w: 1, h: 1, d: 1, c: 0x23282e, v: { x: d.x * 40, y: d.y * 40 + 3.4, z: d.z * 40 }, ccd: true, proj: 1, ttl: 4, mk: 5 }); if (b) { b.power = 1.4; b.plough = .85; } SND.cannon(o); shake(.2); vib(25); idle = 5; }
const titleCam = () => { const s = view.w / view.h, z = clamp(30 * 1.9 / s, 24, 46), t = G.time * .16; cam.cine = { from: [Math.sin(t) * 2.4, 6.4, z], to: [Math.sin(t) * 2.4, 6.4, z], look: [0, 1.25, 0], dur: 1, t: 1, fov: 44 }; };
function titleMenu() { G.free = false; setMode('title'); UI.freeBar(null); UI.menu({ play: () => { fullscreen(true); UI.chapters(CHAPTERS, i => startChapter(i), titleMenu); }, free: () => { fullscreen(true); UI.freeMaps(freeList(), startFree, titleMenu); }, shop: () => UI.shop(titleMenu, shopH), souls: () => UI.souls(CHAPTERS.map(c => c.name), titleMenu), settings: () => UI.settings({ apply: applySettings, full: () => fullscreen(), wipe: () => { wipe(); setSkin('chantier'); setTool('marteau'); titleMenu(); } }, titleMenu) }); }
const freeList = () => [...FREE.map(d => [d, d.need ? !!save.ch[d.need - 1]?.done : true, `Termine le chapitre ${d.need}`]), ...CHAPTERS.map((d, i) => [d, !!save.ch[i]?.done, `Termine le chapitre ${i + 1}`])];
async function toTitle() { await UI.fade(true); loadLevel(TITLE); titleMenu(); UI.objective(''); await UI.fade(false); }
function fullscreen(soft) { try { const e = document.documentElement; if (soft && (!I.touch && !('ontouchstart' in window))) return; if (!document.fullscreenElement) e.requestFullscreen?.({ navigationUI: 'hide' })?.then?.(() => screen.orientation?.lock?.('landscape')?.catch?.(() => {}))?.catch?.(() => {}); } catch {} }
const skinHow = k => { if (k === 'horloger') return 'Vois une fin de l’histoire'; if (k === 'lou') return 'Trouve les 30 souvenirs'; if (k === 'or') return 'Réussis tous les défis'; for (let i = 0; i < 6; i++) { const d = CHAPTERS[i].defis.find(d => d.skin === k); if (d) return `Chapitre ${i + 1} : ${d.t.toLowerCase()}`; } return ''; };
const shopH = { skin: setSkin, skinHow };

/* ---------- cinématiques ---------- */
let cine = null;
function playCine(lines, shots, end) {
  return new Promise(res => {
    setMode('cine'); UI.clearToasts(); UI.screen(null); UI.cineOn(true); let i = -1, t = 0, cur = null, done = false; const fin = () => { if (done) return; done = true; UI.cineOn(false); cine = null; cam.cine = null; cam.back = 1; res(); };
    const next = () => { i++; if (i >= lines.length) return fin(); const [w, s] = lines[i], sh = shots[i % shots.length], k = Math.floor(i / shots.length); const f = [...sh[0]], o = [...sh[1]]; if (k % 2) { cam.cine = { from: o, to: f, look: sh[2], look2: sh[3], dur: 7, t: 0, fov: 46 }; } else cam.cine = { from: f, to: o, look: sh[2], look2: sh[3], dur: 7, t: 0, fov: 46 }; cur = UI.cineLine(w, s); t = 2.3 + s.length * .052; end?.[i]?.(); };
    cine = { upd: dt => { t -= dt; if (t <= 0) next(); } }; UI.UI.h.cineTap = () => { if (!cur?.full()) next(); }; UI.UI.h.cineSkip = fin; next();
  });
}

/* ---------- chapitres ---------- */
async function startChapter(i, skip) {
  const def = CHAPTERS[i]; chI = i; G.free = false; B.free = false; await UI.fade(true); UI.screen(null); UI.freeBar(null); loadLevel(def); B.mats = [...def.mats]; if (!B.mats.includes(B.mat)) B.mat = B.mats[0]; B.glue = false; setPiece('brique'); G.stock = def.stock; for (const t of def.start) if (!save.tools.includes(t)) level.newTool = t; level.steps = def.steps(level); level.si = -1; setTool(save.tools.includes(def.start[0]) ? def.start[0] : 'marteau'); await UI.fade(false);
  if (!skip) await playCine([...(i === 0 && !save.seen.pro ? PROLOGUE : []), ...CH[i].intro], def.shots); save.seen.pro = 1; pico.frozen = false; setMode('jeu'); if (level.newTool) unlockTool(level.newTool); nextStep();
}
G.unlock = t => unlockTool(t);
function unlockTool(t) { const nw = !save.tools.includes(t); if (nw) { save.tools.push(t); store(); } if (!nw) { setTool(t); return; } setMode('pause'); SND.fanfare(true); vib([30, 50, 80]); UI.newTool(t, () => { UI.screen(null); setTool(t); setMode('jeu'); }); }
function nextStep() { const L = level; L.si++; const s = L.steps[L.si]; if (!s) { finish(); return; } s.init?.(); UI.objective(s.t, s.s, s.n ? prg(s) : ''); if (L.si) SND.combo(3); }
const prg = s => { const f = x => x.toLocaleString('fr-FR'); return `${f(Math.min(s.c(), s.n))} / ${f(s.n)}${s.u || ''}`; };
let lp = '';
function updateSteps() { const L = level; if (G.mode !== 'jeu' || G.free || !L.steps.length || L.over) return; const s = L.steps[L.si]; if (!s) return; if (s.n) { const p = prg(s); if (p !== lp) { lp = p; UI.objective(s.t, s.s, p); } } marker = s.at?.() || null; if (marker?.got) marker = null; if (s.ok()) { s.done?.(); if (!L.over) { emit('stepOk'); nextStep(); } } }
const defis = () => { const d = level.def.defis || [], old = save.ch[chI]?.defis || []; return d.map((x, i) => old[i] || false); };
function evalDefis() { return (level.def.defis || []).map(x => { try { return !!x.f(G.stats); } catch { return false; } }); }
async function finish(extra, title) {
  const L = level; if (L.over) return; L.over = true; marker = null; UI.objective(''); const i = chI, def = L.def, now = evalDefis(), old = save.ch[i]?.defis || [], R = now.map((x, k) => x || !!old[k]); let sk = [];
  const give = k => { if (!save.skins.includes(k)) { save.skins.push(k); sk.push(SKINS[k].name); } }; def.defis.forEach((d, k) => { if (now[k] && !old[k]) { save.ecl += d.e; save.total += d.e; G.stats.ecl += d.e; if (d.skin) give(d.skin); } }); const first = !save.ch[i]?.done; save.ch[i] = { done: true, defis: R, best: Math.min(save.ch[i]?.best || 1e9, G.stats.t) }; if (first) { save.ecl += 100 + i * 40; G.stats.ecl += 100 + i * 40; } if (save.souls.length >= 30) give('lou'); if (CHAPTERS.every((c, k) => save.ch[k]?.defis?.every(Boolean))) give('or'); store();
  if (!title) { await wait(1500); if (level !== L) return; slowmo(.3, .5, true); await playCine(CH[i].outro, def.shots.slice().reverse()); if (level !== L) return; }
  setMode('res'); SND.fanfare(true); vib([40, 60, 120]); const ex = [extra, first && i === 0 ? 'Mode libre débloqué : la table est à toi.' : first && i < 5 ? 'Le mode libre gagne une carte, des matériaux et des jouets.' : '', sk.length ? `Nouvelle tenue : ${sk.join(', ')}.` : ''].filter(Boolean).join(' '); const show = () => UI.results({ title: title || 'Quartier terminé', s: G.stats, def, R, extra: ex }, { next: i < 5 ? () => startChapter(i + 1) : null, shop: () => UI.shop(show, shopH), again: () => startChapter(i, true), menu: toTitle }); show();
}

/* ---------- le choix ---------- */
G.reveal = async () => {
  const L = level; L.over = true; marker = null; UI.objective(''); await playCine(REVEAL, [[[5, 3.2, 8], [2.4, 2.4, 6.2], [0, 1.3, 0]], [[-9, 7, 13], [-6, 5, 10], [0, 2, 0]], [[0, 13, 17], [0, 9, 14], [0, .5, 0]]]); if (level !== L) return; setMode('pause'); UI.choice(() => keep(L), () => leave(L));
};
function ghostSlots(L) { const m = new THREE.MeshBasicMaterial({ color: 0xffd77a, transparent: true, opacity: .32, depthWrite: false }), g = new THREE.BoxGeometry(1, 1, 1); for (const s of L.data.slots) { const k = new THREE.Mesh(g, m); k.position.set(s.x, s.y, s.z); k.scale.set(s.w * .98, s.h * .98, s.d * .98); scene.add(k); ghosts.push(k); s.k = k; } }
function keep(L) {
  UI.screen(null); setMode('jeu'); L.over = false; ghostSlots(L); G.stock = Math.max(G.stock, 20); B.on = true; setPiece('cube'); B.mat = 'brique'; L.magnets = L.data.slots; pico.body.setTranslation({ x: 2.2, y: 1.2, z: 6.5 }, true);
  L.steps = [{ t: 'Reconstruis la cheminée de la maison', s: 'Pose un bloc dans chaque emplacement doré.', n: 5, c: () => L.data.slots.filter(s => s.ok).length, at: () => L.data.slots.find(s => !s.ok), ok: () => L.data.slots.every(s => s.ok), done: () => { L.over = true; endKeep(L); } }]; L.si = -1; nextStep();
}
async function endKeep(L) {
  for (const s of L.data.slots) { const b = s.b; if (b && !b.dead) { L.specs.push({ m: 'brique', x: s.x, y: s.y, z: s.z, w: 1, h: 1, d: 1, g: 'maison', ref: b, c: 0xe26a4b }); b.built = false; } } ghosts.forEach(m => scene.remove(m)); ghosts = []; UI.objective(''); setMode('cine'); await wait(500); for (const b of list) if (b.debris) b.fade = .3; const sh = [[[0, 24, 32], [10, 16, 26], [0, 3, 0]], [[11, 9, 15], [6, 7, 12], [1, 0, 5]], [[-12, 5, 14], [-7, 3.4, 10], [0, 2, 0]], [[8, 3, 10], [4, 2.4, 7.5], [0, 1.6, 0]], [[14, 10, 20], [22, 18, 30], [0, 2, 0]]];
  L.rewind(4.2, () => { FX.confetti({ x: 0, y: 8, z: 0 }, 80); SND.fanfare(true); }); await playCine(END_KEEP, sh, { 1: () => { L.data.min = 13; SND.tick(2); } }); ending('garder', 'La ville tient debout', L);
}
function leave(L) {
  UI.screen(null); L.data.sacred = false; for (const s of L.specs.slice(L.data.h0, L.data.h1)) { if (!s.ref || s.ref.dead) continue; remove(s.ref); s.fixed = false; L.put(s, false); } L.sleepAll(); setMode('jeu'); L.over = false; G.inf = true; save.tools.includes('dynamite') && setTool('dynamite'); pico.body.setTranslation({ x: 0, y: 1.6, z: 9.5 }, true); const base = [...list].filter(b => !b.fixed && !b.kin && !b.debris && b.grp && b.st), T = base.length; let k = 0, ct = 0; L.tick(dt => { if ((ct -= dt) < 0) { ct = .3; k = base.filter(b => b.dead || b.moved).length; } });
  L.steps = [{ t: 'Laisse tout tomber', s: 'Tes outils ne s’épuisent plus. Prends ton temps, ou pas.', n: 80, u: ' %', c: () => Math.min(80, Math.round(k / T * 100)), ok: () => k / T >= .8, done: () => { L.over = true; endLeave(L); } }]; L.si = -1; nextStep();
}
async function endLeave(L) {
  UI.objective(''); setMode('cine'); slowmo(.25, 1.6, true); const rest = [...list].filter(b => !b.fixed && !b.kin && !b.dead && !b.debris); for (let i = 0; i < 9; i++) later(.25 + i * .17, () => { const b = pick(rest.filter(b => !b.dead)); b && explode(b, 5, 900, {}); }); const sh = [[[0, 20, 30], [6, 14, 26], [0, 2, 0]], [[-16, 6, 14], [-10, 4, 12], [0, .5, 0]], [[0, 30, 12], [0, 38, 14], [0, 0, 0]], [[9, 3, 12], [6, 2.4, 9], [0, 1, 0]], [[4, 2, 7], [3, 1.6, 5], [0, .9, 0]]];
  let lt = 0; L.tick(dt => { if ((lt -= dt) < 0) { lt = .12; FX.eclatsUp?.(); const x = rand(-18, 18), z = rand(-18, 18); FX.sparks({ x, y: .5, z }, { x: 0, y: 1.6, z: 0 }, 1, true); FX.dust({ x, y: .4, z }, 1, { col: 0xffd98a, a: .8, rise: 3.2, w: .1, h: .1, d: .1 }, .5); } }); await playCine(END_LEAVE, sh); ending('partir', 'Les blocs sont rangés', L);
}
function ending(id, title, L) { if (!save.ends.includes(id)) save.ends.push(id); if (!save.skins.includes('horloger')) save.skins.push('horloger'); L.over = false; if (structs.get('tC')?.done) L.data.tcDone = true; finish(save.ends.length < 2 ? 'Fin. Merci d’avoir joué. L’autre réponse t’attend au chapitre 6.' : 'Tu as vu les deux fins. Merci d’avoir joué.', title); }

/* ---------- mode libre ---------- */
async function startFree(def) {
  chI = -1; G.free = true; B.free = true; await UI.fade(true); UI.screen(null); loadLevel(def, L => { if (def.id === 'coeur') L.data.sacred = false; }); for (const c of level.cores) { c.got = true; c.m.visible = false; c.body.setEnabled(false); } const ms = new Set(['bois', 'brique', 'verre']); CHAPTERS.forEach((c, i) => { if (save.ch[i]?.done) c.mats.forEach(m => ms.add(m)); }); if (save.ch[4]?.done) ms.add('caoutchouc'); if (save.ch[5]?.done) ms.add('or'); B.mats = [...ms]; if (!B.mats.includes(B.mat)) B.mat = 'bois'; UI.objective(''); pico.frozen = false; setMode('jeu'); freeBar(); setTool(save.tools.includes(cur) ? cur : 'marteau'); await UI.fade(false); if (!save.seen.free) { save.seen.free = 1; store(); UI.hint('Aucun objectif. Les jouets sont dans la palette du mode construction.', 6); }
}
const freeBar = () => UI.freeBar({ reset: () => resetFree(), slow: () => (G.userSlow = !G.userSlow), grav: () => { G.lowGrav = !G.lowGrav; setGravity(G.lowGrav ? 4 : GRAV); for (const b of list) if (!b.fixed && !b.kin) b.body.wakeUp(); return G.lowGrav; }, boom: boomAll });
let boomN = 0;
function resetFree() { if (level.anim) return; boomN++; G.boomT = 0; const n = level.n0; resetTools(); clearHist(); for (const s of level.specs.slice(n.s)) if (s.ref && !s.ref.dead) remove(s.ref); level.specs.length = n.s; level.afters.length = n.a; level.ticks.length = n.t; const s = level.def.spawn; if (Math.hypot(pico.x, pico.z) < 60) { pico.safe = { x: s[0], y: s[1] + .2, z: s[2] }; respawn(true); } resetCombo(); setTool(cur); level.rewind(1.5); }
function boomAll() { if (level.anim) return; const L = [...list].filter(b => !b.fixed && !b.kin && !b.debris && !b.proj); if (!L.length) { SND.bad(); return; } slowmo(.35, .9, true); const n = 13, own = level, tok = ++boomN; G.boomT = G.time + 9; for (let i = 0; i < n; i++) later(i * .15, () => { if (level !== own || tok !== boomN) return; const A = L.filter(b => !b.dead); const b = pick(A); b && explode(b, 5 + rand(2), 900, {}); }); }

/* ---------- branchements ---------- */
function openPause() {
  if (G.mode === 'pause' && UI.UI.pz) { UI.UI.h.resume(); return; } if (G.mode !== 'jeu') return; const was = B.on; setMode('pause'); B.on = was; UI.UI.pz = true; SND.open(); const H = { resume: () => { UI.UI.pz = false; UI.screen(null); setMode('jeu'); if (G.free) freeBar(); }, unstick: () => { H.resume(); if (!G.free) { } respawn(); }, shop: () => UI.shop(show, shopH), settings: () => UI.settings({ apply: applySettings, full: () => fullscreen() }, show), restart: () => { UI.UI.pz = false; G.free ? (UI.screen(null), startFree(level.def)) : startChapter(chI, true); }, quit: () => { UI.UI.pz = false; store(); toTitle(); } }; UI.UI.h.resume = H.resume; const show = () => { const old = defis(), now = evalDefis(); UI.pauseMenu(H, level.def, old.map((x, i) => x || (level.over && now[i])), G.free); }; show();
}
function wire() {
  UI.UI.h.pause = openPause; const toggle = () => { if (level.anim) return; B.on = !B.on; SND.open(); vib(10); UI.pulse(null); if (B.on && !save.seen.b) { save.seen.b = 1; UI.hint('Vise un endroit, puis Action pour poser. Le bouton en haut change de pièce.', 6); } };
  setHooks({ wheel: () => B.on ? UI.palette(G.free ? TOYS : null) : UI.wheel(), build: toggle, undo, pause: openPause, digit: i => { const t = ORDER.filter(t => save.tools.includes(t))[i]; if (t) { B.on = false; setTool(t); } } });
  const count = k => { if (level) level.data[k] = (level.data[k] || 0) + 1; };
  on('break', ([b]) => { if (b.tag) count(b.tag); if (b.soul >= 0 && !G.free) level.soul(b.soul, b.x, b.y + .3, b.z), level.souls.length && (level.souls[level.souls.length - 1].vy = 4.5); }); on('extract', () => count('extract')); on('structDown', s => { if (/^t[A-F]$/.test(s.name)) count('towers'); if (s.name === 'tC') level.data.tcDone = true; });
  on('core', c => { const i = level.cores.filter(x => x.got).length - 1, t = CH[chI]?.cores?.[i]; mood('joie', 2.5); if (t) later(.8, () => UI.caption(t, 6)); save.ecl += 40; if (G.stats) G.stats.ecl += 40; });
  on('soulGot', i => { if (!save.souls.includes(i)) save.souls.push(i); save.ecl += 25; if (save.souls.length >= 30 && !save.skins.includes('lou')) save.skins.push('lou'); store(); mood('joie', 2); setTimeout(() => { if (G.mode !== 'jeu') return; const w = B.on; setMode('pause'); B.on = w; UI.soulCard(i, () => { UI.screen(null); setMode('jeu'); }); }, 350); });
  on('banner', UI.banner); on('comboEnd', o => { if (o) UI.banner([[`${o.name} : ${o.n} d’un coup`, o.v]]); }); on('ecl', () => UI.bump('cEcl')); on('noStock', () => { UI.badStock(); UI.hint('Plus de blocs. Casse ou ramasse pour en récupérer.', 3); }); on('contactOther', ([o, b]) => { if (o.pico && b) hitPico(b); }); on('respawn', () => { if (G.stats) G.stats.resp++; }); on('empty', () => { }); on('tooBig', () => once('big', 'Trop gros pour la pelle. Améliore sa puissance à l’atelier, ou casse-le.')); on('tooHeavy', () => once('heavy', 'Trop lourd. L’atelier peut augmenter la masse maximale.')); on('far', () => once('farb', 'Vise plus près : la boule a une portée limitée.'));
  on('built', b => { if (b && level.magnets) for (const s of level.magnets) if (!s.ok && Math.hypot(b.x - s.x, b.y - s.y, b.z - s.z) < .35) { s.ok = true; s.b = b; b.mat && setGlow(b, 1, .5); s.k && (s.k.visible = false); FX.ring(b, 1.6, 0xffd77a, false); SND.combo(level.magnets.filter(q => q.ok).length); } });
  const seen = {}; const once = (k, t) => { if ((seen[k] || 0) > G.time - 9 && seen[k]) return; seen[k] = G.time; UI.hint(t, 3.5); };
  const wake = () => unlock(); for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) addEventListener(e, wake, { passive: true });
  $('pad').addEventListener('pointerdown', e => { if (G.mode === 'title' && !level.anim) titleShot(...toLocal(e.clientX, e.clientY)); });
  document.addEventListener('visibilitychange', () => { suspend(document.hidden); if (document.hidden) { store(); if (G.mode === 'jeu') openPause(); } last = performance.now(); }); addEventListener('pagehide', store);
}

/* ---------- boucle ---------- */
let bad = 0;
/** Filet de sécurité : si la physique s'arrête, on propose de relancer le quartier plutôt que de laisser l'écran figé. */
function crash() { bad = -1e9; setMode('pause'); store(); const go = () => { bad = 0; UI.screen(null); G.free ? startFree(level.def) : chI >= 0 ? startChapter(chI, true) : toTitle(); }; UI.message('La maquette s’est coincée', 'Tes Éclats et tes souvenirs sont gardés. On relance le quartier depuis le début.', 'Relancer', go); }
let last = 0, st = 0, fast = 0, odd = 0, dbg = null, fps = 60;
export function tick(rdt) {
  G.realDt = rdt; const live = G.mode === 'jeu' || G.mode === 'title' || G.mode === 'cine'; if (G.wheelOpen && G.mode !== 'jeu') G.wheelOpen = false; const dt = live ? timeStep(rdt) : 0; G.dt = dt; G.time += dt;
  if (live) {
    const play = G.mode === 'jeu'; if (play) { orbit(I.lx, I.ly, I.zoom); updateAim(pico); if (level.magnets && B.on) magnet(); } cableBegin();
    if (play && G.inf) for (const t of ORDER) energy[t] = stat(t, 'dura'); if (play && B.on && I.altP) { B.manual = true; rotate(); I.altP = false; } updateBuild(dt, rdt, play && B.on && !G.wheelOpen); updateTools(dt, rdt, play && !B.on && !G.wheelOpen && !level.anim);
    if (!level.anim) stepWorld(dt); syncBlocks(dt); if (!pico.hidden) updatePico(dt, rdt); level.update(dt, rdt); cableEnd(); runLater(); if (rumble > 500) cam.trauma = Math.max(cam.trauma, Math.min(.44, Math.sqrt((rumble - 500) / 9000) * .44)); updateScore(dt); updateFX(dt, rdt, pico); trimDebris(); updateSteps(); cine?.upd(rdt);
    if (G.mode === 'title' && level.def === TITLE) { titleCam(); if (idle > 0) { idle -= rdt; if (idle <= 0) level.rewind(1.6); } } else if (G.free && pico.y < -6) respawn();
  }
  picoRoot().visible = !pico.hidden; updateCam(pico, dt, rdt); if (camera.position.y < .4 && G.mode === 'jeu' && pico.y > 0) camera.position.y = Math.max(camera.position.y, .4); U.uPico.value.set(pico.x, pico.y + .1, pico.z); U.uHole.value = G.mode === 'jeu' ? 1 : 0;
  followSun(G.mode === 'jeu' ? { x: pico.x - Math.sin(cam.yaw) * 7, y: 0, z: pico.z - Math.cos(cam.yaw) * 7 } : { x: 0, y: 0, z: 0 }, G.mode !== 'jeu'); setListener(camera.position, Math.cos(cam.yaw), -Math.sin(cam.yaw)); updateAudio(live ? rumble : 0); if (G.mode === 'jeu') UI.updateHUD(rdt, marker); endFrame();
  if ((st += rdt) > 8) { st = 0; store(); }
}
function magnet() { let b = null, bd = 1.9; for (const s of level.magnets) if (!s.ok) { const d = Math.hypot(aim.x - s.x, aim.y - s.y, aim.z - s.z); if (d < bd) { bd = d; b = s; } break; } B.mag = b; }
function frame(now) {
  requestAnimationFrame(frame); if (G.manual) return; const raw = Math.min(.1, (now - last) / 1000 || .016); // écrans 120 Hz : une image sur deux
  if (raw < .0095) { if (++fast > 20) { odd ^= 1; if (odd) return; } } else if (raw < .0125 || fast < 20) fast = Math.max(0, fast - 1); const rdt = Math.min(.1, (now - last) / 1000 || .016); last = now; if (rdt <= 0) return;
  try { tick(rdt); bad = 0; } catch (e) { if (!bad++) console.error(e); if (bad > 5) crash(); return; }
  renderFrame(G.dt); autoQuality(rdt, save.set.q === 'auto' && G.mode !== 'title'); fps = fps * .95 + .05 / rdt; if (P.has('debug')) { dbg ||= (() => { const d = document.createElement('div'); d.id = 'dbg'; $('app').append(d); return d; })(); dbg.textContent = `${fps.toFixed(0)} i/s  phys ${G.physMs?.toFixed(1)} ms  actifs ${G.awake}/${list.size}  débris ${nDebris}  dessins ${renderer.info.render.calls}  tri ${(renderer.info.render.triangles / 1000).toFixed(0)}k  q${Q.level}`; }
}
/* crochets de vérification */
globalThis.__cam = () => camera.position;
globalThis.BRIQUE = { G, I, B, C, cam, aim, pico, list, structs, save: () => save, level: () => level, tick, render: () => renderFrame(G.dt), step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) tick(dt); }, startChapter, startFree: id => startFree([...FREE, ...CHAPTERS].find(d => d.id === id)), setTool, stats: () => ({ fps, phys: G.physMs, awake: G.awake, n: list.size, nDebris, calls: renderer.info.render.calls, tri: renderer.info.render.triangles, ...FX.counts(), audio: audioInfo() }), explode, respawn, UI, place, setPiece, setMode, toTitle, boomAll, keep: () => keep(level), leave: () => leave(level), spawn, remove, damage, raycast, energy, store, playCine, setQuality, world: () => world, TOYS };
boot();
