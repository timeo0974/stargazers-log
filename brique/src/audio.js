// Son : échantillons CC0 en couches + synthèse (sub, grondement d'effondrement, boîte à musique).
import { G, clamp, rand, pick } from './state.js';
let ac, master, sfx, mus, comp, rev, revIn, duck, buf = {}, voices = 0, rumbleG, rumbleF, laserN, noiseB, ready = false;
export const vol = { sfx: .9, mus: .55 };
let lis = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
export const setListener = (p, rx, rz) => { lis.x = p.x; lis.y = p.y; lis.z = p.z; lis.rx = rx; lis.rz = rz; };
const b64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };

export async function initAudio(data) {
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A({ latencyHint: 'interactive' });
  comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 7; comp.attack.value = .002; comp.release.value = .16;
  master = ac.createGain(); master.gain.value = .95; comp.connect(master).connect(ac.destination);
  sfx = ac.createGain(); sfx.gain.value = vol.sfx; sfx.connect(comp); duck = ac.createGain(); mus = ac.createGain(); mus.gain.value = vol.mus; mus.connect(duck).connect(comp);
  // réverbération d'atelier
  const L = ac.sampleRate * 1.7, ir = ac.createBuffer(2, L, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < L; i++) { const t = i / L; lp += ((Math.random() * 2 - 1) - lp) * (.7 - .55 * t); d[i] = lp * (1 - t) ** 3.2; } }
  rev = ac.createConvolver(); rev.buffer = ir; revIn = ac.createGain(); revIn.gain.value = .5; revIn.connect(rev).connect(comp);
  noiseB = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); { const d = noiseB.getChannelData(0); let br = 0; for (let i = 0; i < d.length; i++) { br = (br + .06 * (Math.random() * 2 - 1)) / 1.02; d[i] = br * 5; } }
  const rs = ac.createBufferSource(); rs.buffer = noiseB; rs.loop = true; rumbleF = ac.createBiquadFilter(); rumbleF.type = 'lowpass'; rumbleF.frequency.value = 160; rumbleG = ac.createGain(); rumbleG.gain.value = 0; rs.connect(rumbleF).connect(rumbleG).connect(sfx); rs.start();
  ready = true;
  await Promise.all(Object.entries(data).map(([k, v]) => new Promise(r => { try { const p = ac.decodeAudioData(b64(v), b => { buf[k] = b; r(); }, () => r()); p?.catch?.(() => r()); } catch { r(); } })));
}
export const unlock = () => { if (ac && ac.state !== 'running') ac.resume().catch(() => {}); };
export const suspend = v => { if (!ac) return; v ? ac.suspend().catch(() => {}) : ac.resume().catch(() => {}); };
export const setVol = () => { if (!ready) return; sfx.gain.value = vol.sfx; mus.gain.value = vol.mus; };
export const audioInfo = () => ({ state: ac?.state, n: Object.keys(buf).length, voices });

function play(name, g = 1, rate = 1, p = null, o = {}) {
  const b = buf[name]; if (!b || !ready || ac.state !== 'running' || voices > (o.pri ? 40 : 24) || g < .015) return;
  let pan = 0; if (p) { const dx = p.x - lis.x, dy = p.y - lis.y, dz = p.z - lis.z, d = Math.hypot(dx, dy, dz); g *= 1 / (1 + Math.max(0, d - 7) * .055); pan = clamp((dx * lis.rx + dz * lis.rz) / (d + 4), -.8, .8); if (g < .015) return; }
  const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = b; const sl = G.audioSlow || 1; s.playbackRate.value = rate * sl; v.gain.value = g; let n = s.connect(v); if (ac.createStereoPanner && p) { const q = ac.createStereoPanner(); q.pan.value = pan; n = n.connect(q); } n.connect(sfx); if (o.wet) { const w = ac.createGain(); w.gain.value = o.wet; v.connect(w).connect(revIn); }
  voices++; s.onended = () => { voices--; v.disconnect(); }; s.start(ac.currentTime + (o.at || 0));
}
function thump(f0, f1, t, g, at = 0) { if (!ready || ac.state !== 'running') return; const o = ac.createOscillator(), v = ac.createGain(), n = ac.currentTime + at; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(f1, n + t * .7); v.gain.setValueAtTime(0.0001, n); v.gain.linearRampToValueAtTime(g, n + .004); v.gain.exponentialRampToValueAtTime(.001, n + t); o.connect(v).connect(sfx); o.start(n); o.stop(n + t + .02); }
function tone(f, t, g, type = 'sine', at = 0, wet = .3, dst) { if (!ready || ac.state !== 'running') return; const o = ac.createOscillator(), v = ac.createGain(), n = ac.currentTime + at; o.type = type; o.frequency.value = f; v.gain.setValueAtTime(.0001, n); v.gain.linearRampToValueAtTime(g, n + .005); v.gain.exponentialRampToValueAtTime(.0008, n + t); o.connect(v); v.connect(dst || sfx); if (wet) { const w = ac.createGain(); w.gain.value = wet; v.connect(w).connect(revIn); } o.start(n); o.stop(n + t + .03); }
function noise(t, g, f0, f1, q = 1, type = 'bandpass', at = 0) { if (!ready || ac.state !== 'running') return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(), n = ac.currentTime + at; s.buffer = noiseB; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, n); f.frequency.exponentialRampToValueAtTime(f1, n + t); v.gain.setValueAtTime(.0001, n); v.gain.linearRampToValueAtTime(g, n + Math.min(.02, t * .2)); v.gain.exponentialRampToValueAtTime(.001, n + t); s.connect(f).connect(v).connect(sfx); s.start(n, rand(1.5)); s.stop(n + t + .02); }

const HIT = { wood: ['impactWood_heavy_000', 'impactWood_heavy_003', 'impactWood_light_001'], brick: ['impactGeneric_light_000', 'impactGeneric_light_003', 'impactMining_004'], glass: ['impactGlass_light_000', 'impactGlass_light_002'], metal: ['impactPlate_heavy_000', 'impactPlate_heavy_002', 'impactPlate_heavy_004', 'impactMetal_light_000'], stone: ['impactMining_004', 'impactPunch_heavy_000', 'impactPunch_heavy_002'], soft: ['impactSoft_heavy_001'], leaf: ['impactSoft_heavy_001'] };
const BRK = { wood: ['impactPlank_medium_000', 'impactPlank_medium_002', 'impactPlank_medium_004'], brick: ['impactMining_000', 'impactMining_001', 'impactMining_003'], glass: ['impactGlass_heavy_000', 'impactGlass_heavy_001', 'impactGlass_heavy_004', 'impactGlass_medium_000', 'impactGlass_medium_003'], metal: ['impactMetal_heavy_001', 'impactPlate_heavy_002'], stone: ['impactMining_000', 'impactMining_003', 'ground_slam-3'], soft: ['impactSoft_heavy_001'], leaf: ['impactSoft_heavy_001'] };
let lastBrk = 0, brkBurst = 0, plI = 0, plT = 0, comboN = 0;
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
export const SND = {
  impact(m, s, p, v = 1) { if (s < .04) return; play(pick(HIT[m] || HIT.stone), clamp(s * .75, .03, .95), rand(.88, 1.12) * clamp(1.18 - v * .06, .62, 1.25), p); if (s > .75) thump(95, 38, .22, clamp(s * .35, 0, .5)); },
  shatter(m, s, p) { const n = G.time; if (n - lastBrk < .05) { if (++brkBurst > 3) return; } else brkBurst = 0; lastBrk = n; play(pick(BRK[m] || BRK.stone), clamp(s, .2, 1.1), rand(.85, 1.15) * (m === 'stone' ? .78 : 1), p, { wet: .12, pri: 1 }); if (m === 'glass') play('impactGlass_light_002', s * .5, rand(1.1, 1.6), p, { at: rand(.05, .16) }); if (m === 'stone' || m === 'brick') { thump(120, 42, .18, .24 * s); noise(.22, .12 * s, 900, 240, .8); } if (m === 'wood') noise(.05, .12 * s, 2600, 900, 1); },
  swing(k = 0) { noise(.17 + k * .06, .3 + k * .2, 420 - k * 120, 1500, 1.4); play('whoosh-5', .5, .85 - k * .2); },
  hammer(k, hard, p) { play(hard > 1.9 ? 'impactMetal_heavy_001' : 'impactPunch_heavy_002', .85, rand(.9, 1.05) - k * .15, p, { pri: 1 }); play('ground_slam-1', .3 + k * .7, 1.1 - k * .3, p, { wet: .15, pri: 1 }); thump(170 - k * 50, 40, .2 + k * .2, .5 + k * .35); },
  whiff() { noise(.12, .16, 700, 1600, 1.2); },
  boom(k = 1, p) { play(pick(['explosionCrunch_000', 'explosionCrunch_002', 'explosionCrunch_003']), .95 * Math.min(1.2, .6 + k * .4), rand(.8, 1) / (.8 + k * .2), p, { wet: .35, pri: 1 }); play('lowFrequency_explosion_001', .9, rand(.8, 1), p, { pri: 1 }); thump(140, 26, .55 + k * .2, .85); noise(.7 + k * .3, .3, 700, 70, .6, 'lowpass'); SND.duck(.7); },
  cannon(p) { play('explosionCrunch_000', .55, 1.5, p, { pri: 1 }); thump(210, 48, .24, .75); noise(.16, .35, 1200, 200, .7); },
  throw_() { noise(.16, .22, 500, 1100, 1.6); }, stick(p) { play('metalLatch', .8, 1.2, p); tone(880, .06, .1, 'square', 0, 0); },
  beep(p, k) { tone(1150 + k * 500, .055, .11, 'square', 0, .1); }, hook(p) { play('chain-4', .7, 1.2, p); play('metalLatch', .8, .9, p); }, winch() { play('chain-2', .28, rand(1.2, 1.5)); },
  extract(p) { play('impactPlank_medium_004', .35, 1.7, p); tone(330, .1, .22, 'triangle'); tone(620, .16, .2, 'triangle', .055); },
  place(m, p) { play(pick(HIT[m] || HIT.stone), .62, rand(1.02, 1.15), p); play('impactWood_light_001', .3, 1.35, p); thump(160, 80, .09, .3); tone(520, .07, .07, 'triangle', .02, .1); },
  glue(p) { play('impactSoft_heavy_001', .6, 1.4, p); tone(260, .12, .1, 'sine', .03); }, bad() { tone(180, .09, .14, 'square', 0, 0); tone(140, .12, .12, 'square', .08, 0); },
  suck(on) { if (on) noise(.3, .1, 200, 700, 3); }, fling(p) { noise(.3, .4, 2200, 160, .8); thump(260, 45, .3, .7); }, cut(p) { play('impactMetal_light_000', .5, 1.6, p); noise(.18, .25, 4200, 1300, 2, 'bandpass'); tone(1480, .16, .07, 'sawtooth'); },
  splash(k, p) { play(pick(['splash-2', 'splash-5']), k, rand(.85, 1.1), p); }, step(s, p) { play(pick(s === 'wood' ? ['footstep_wood_001', 'footstep_wood_003'] : ['footstep_concrete_000', 'footstep_concrete_002', 'footstep_concrete_004']), .28, rand(1.15, 1.4), p); },
  jump() { tone(300, .1, .1, 'triangle', 0, 0); tone(450, .1, .09, 'triangle', .05, 0); play('switch7', .2, 1.3); }, land(k) { play('impactSoft_heavy_001', .25 + k * .5, 1.1); if (k > .5) thump(120, 50, .14, .3); },
  bonk() { play('impactBell_heavy_001', .4, 1.7); play('impactMetal_light_000', .6, .9); },
  click() { play('click1', .5, 1); }, open() { play('switch2', .45, 1); }, roll() { play('rollover2', .25, 1.2); },
  pling() { const t = performance.now(); if (t - plT > 600) plI = 0; if (t - plT < 38) return; plT = t; const f = 880 * 2 ** (PENTA[Math.min(plI++, 12)] / 12); tone(f, .16, .055, 'triangle', 0, .25); tone(f * 2.01, .09, .02, 'sine', 0, .1); },
  combo(n) { const f = 330 * 2 ** (PENTA[Math.min(n, 12)] / 12); tone(f, .28, .12, 'triangle', 0, .5); tone(f * 1.5, .3, .08, 'triangle', .05, .5); tone(f * 2, .34, .06, 'sine', .1, .5); },
  fanfare(big) { [0, 4, 7, 12, big ? 16 : 12, big ? 19 : 7].forEach((s, i) => bell(523 * 2 ** (s / 12), .16, i * .09)); }, memory() { [7, 12, 16, 19, 24].forEach((s, i) => bell(440 * 2 ** (s / 12), .13, i * .13)); thump(90, 60, .8, .2); },
  buy() { play('lever-1', .8, 1.1); [0, 5, 9, 12].forEach((s, i) => tone(660 * 2 ** (s / 12), .2, .1, 'triangle', i * .06, .3)); }, rewind(t = 1.2) { noise(t, .3, 180, 2600, 2.2); for (let i = 0; i < 14; i++) play(pick(HIT.wood), .25, 1 + i * .05, null, { at: t * i / 14 }); },
  tick(k = 1) { play('clock_tick-3', .4 * k, 1); }, creak(p) { play('creak1', .5, rand(.7, .9), p); }, gate(p) { play('chain-2', .8, .7, p); play('creak1', .7, .6, p); thump(80, 40, .5, .4); },
  duck(t) { if (!ready) return; const n = ac.currentTime; duck.gain.cancelScheduledValues(n); duck.gain.setValueAtTime(.25, n); duck.gain.linearRampToValueAtTime(1, n + t + .5); },
  laser(on) { if (!ready) return; if (on && !laserN) { const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), v = ac.createGain(); o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = 118; o2.frequency.value = 236.8; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 1.6; v.gain.value = 0; v.gain.linearRampToValueAtTime(.17, ac.currentTime + .05); o.connect(f); o2.connect(f); f.connect(v).connect(sfx); o.start(); o2.start(); laserN = { o, o2, v, f }; } else if (!on && laserN) { const l = laserN; laserN = null; l.v.gain.cancelScheduledValues(ac.currentTime); l.v.gain.setTargetAtTime(0, ac.currentTime, .04); setTimeout(() => { l.o.stop(); l.o2.stop(); l.v.disconnect(); }, 300); } if (laserN) laserN.f.frequency.value = 1300 + Math.random() * 700; },
};
/** Grondement continu proportionnel à l'énergie de ce qui s'écroule. */
export function updateAudio(ke) { if (!ready || ac.state !== 'running') return; const k = clamp((ke - 60) / 5200, 0, 1), n = ac.currentTime; rumbleG.gain.setTargetAtTime(Math.sqrt(k) * 1.15, n, .06); rumbleF.frequency.setTargetAtTime(110 + k * 420, n, .08); music(); }

/* ---------- boîte à musique générative ---------- */
function bell(f, g, at = 0, dst) { tone(f, 1.5, g, 'sine', at, .7, dst); tone(f * 2.76, .5, g * .28, 'sine', at, .4, dst); tone(f * 5.4, .16, g * .14, 'sine', at, .2, dst); }
// La berceuse de Lou : mélodie fixe, réharmonisée selon le quartier.
const LULL = [7, -1, 4, 5, 7, -1, 12, -1, 11, 9, 7, -1, 5, -1, 4, -1, 5, -1, 2, 4, 5, -1, 9, -1, 7, 5, 4, -1, 2, -1, -1, -1];
const MOODS = {
  titre: { root: 60, bpm: 92, ch: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], dens: .9 },
  marche: { root: 62, bpm: 104, ch: [[0, 4, 7], [5, 9, 12], [9, 12, 16], [7, 11, 14]], dens: .85 },
  port: { root: 57, bpm: 88, ch: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], dens: .7 },
  usine: { root: 57, bpm: 116, ch: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], dens: .8, minor: 1, tick: 1 },
  tours: { root: 59, bpm: 108, ch: [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]], dens: .75 },
  manoir: { root: 55, bpm: 72, ch: [[0, 3, 7], [5, 8, 12], [8, 12, 15], [7, 11, 14]], dens: .6, minor: 1 },
  coeur: { root: 60, bpm: 66, ch: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], dens: 1, tick: 1 },
};
let mood = null, mt = 0, mi = 0; export let musicHeat = { v: 0 };
export const setMood = m => { if (mood === MOODS[m]) return; mood = MOODS[m] || null; mi = 0; mt = ac ? ac.currentTime + .3 : 0; };
const hz = n => 440 * 2 ** ((n - 69) / 12);
function music() {
  if (!mood || vol.mus < .01) return; const st = 60 / mood.bpm / 2; if (mt < ac.currentTime - .5) mt = ac.currentTime + .05;
  while (mt < ac.currentTime + .16) {
    const at = mt - ac.currentTime, bar = Math.floor(mi / 8) % 4, k = mi % 8, ch = mood.ch[bar], phrase = Math.floor(mi / 32) % 3; let n = LULL[mi % 32]; const fix = x => mood.minor ? ({ 4: 3, 9: 8, 11: 10 }[x] ?? x) : x;
    if (n >= 0 && phrase < 2 && Math.random() < mood.dens) bell(hz(mood.root + 12 + fix(n)), .085, at, mus);
    if (k === 0) { tone(hz(mood.root - 12 + ch[0]), 2.2, .13, 'triangle', at, .2, mus); } if (k === 4) tone(hz(mood.root - 12 + ch[2] - (ch[2] > 9 ? 12 : 0)), 1.4, .08, 'triangle', at, .2, mus);
    if (phrase || musicHeat.v > .2) { if (k % 2 === 1) tone(hz(mood.root + ch[(k >> 1) % 3]), .5, .035 + musicHeat.v * .05, 'triangle', at, .3, mus); }
    if (musicHeat.v > .45 && k % 2 === 0) thump(105, 45, .13, .2 * musicHeat.v * vol.mus * 1.5, at);
    if (mood.tick && k % 2 === 0) play('clock_tick-3', .1 * vol.mus * 2, k % 4 ? 1.15 : 1, null, { at });
    mi++; mt += st;
  }
}
