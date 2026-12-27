// Son : verre qui casse (synthèse et enregistrements mêlés), gros chocs échantillonnés, musique générative dans la même gamme.
import { G, save, rand, clamp } from './state.js';
let A = null, out, sfx, mus, amb, comp, bufs = {}, clacks = [], tins = [], pluck, tinkB, noise, ready = false, last = 0, grains = 0, gT = 0;
const PENTA = [0, 2, 4, 7, 9], semis = n => PENTA[n % 5] + 12 * Math.floor(n / 5), hz = n => 2 ** (n / 12);
/** Fabloc un son percussif : quelques modes amortis plus un souffle de contact. */
function modal(len, modes, nz, nd, dbl = 0) {
  const sr = A.sampleRate, n = len * sr | 0, b = A.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (const o of dbl ? [0, dbl] : [0]) { const k = o * sr | 0, a = o ? .8 : dbl ? .55 : 1; for (let i = k; i < n; i++) { const t = (i - k) / sr; let v = 0; for (const [f, am, dc] of modes) v += Math.sin(6.2832 * f * t * (1 + .02 * Math.exp(-t * 300))) * am * Math.exp(-t / dc); d[i] += a * (v + (Math.random() * 2 - 1) * nz * Math.exp(-t / nd)); } }
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) d[i] *= .9 / m * Math.min(1, (n - i) / 200); return b;
}
/** Un bloc de verre qui éclate : un craquement sec, puis une pluie de petits tintements de plus en plus rares. */
function eclate(q, n, len) {
  const sr = A.sampleRate, N = len * sr | 0, b = A.createBuffer(1, N, sr), d = b.getChannelData(0); let hp = 0, px = 0;
  const coup = (at, a, f, nz, nd) => { const k = at * sr | 0, M = f.map(([h, am, dc]) => [6.2832 * h / sr, am, 1 / (dc * sr), Math.random() * 6]), lim = 9 * sr * Math.max(nd, ...f.map(h => h[2])); for (let i = k; i < N; i++) { const t = i - k; let v = 0; for (const [w, am, dc, ph] of M) v += Math.sin(w * t + ph) * am * Math.exp(-t * dc); if (t > lim) break; const r = Math.random() * 2 - 1; hp = .72 * (hp + r - px); px = r; d[i] += a * (v + hp * nz * Math.exp(-t / (nd * sr))); } };
  coup(0, 1, [[1240 * q, .5, .012], [2380 * q, .45, .022], [3910 * q, .42, .02], [6120 * q, .34, .016], [8900 * q, .22, .012]], 1.1, .006); coup(.004 + Math.random() * .008, .7, [[2950 * q, .4, .018], [5230 * q, .4, .014]], 1.2, .004);
  for (let i = 0; i < n; i++) { const u = (i + Math.random()) / n, f = rand(3200, 8200) * q; coup(.018 + u ** 1.6 * (len - .09), .5 * (1 - u) + .07, [[f, .5, rand(.014, .04)], [f * rand(1.45, 1.9), .3, rand(.008, .02)]], .35, .0015); }
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < N; i++) d[i] *= .9 / m * Math.min(1, (N - i) / 300); return b;
}
export const SND = {
  get on() { return ready; }, get ctx() { return A; }, get outNode() { return comp; },
  init() {
    if (A) { if (A.state !== 'running') A.resume?.(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { A = new C({ latencyHint: 'interactive' }); } catch { return; }
    comp = A.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .002; comp.release.value = .12; out = A.createGain(); out.connect(comp); comp.connect(A.destination); sfx = A.createGain(); mus = A.createGain(); amb = A.createGain(); amb.connect(sfx); sfx.connect(out); mus.connect(out); SND.vol();
    for (let i = 0; i < 9; i++) { const q = rand(.84, 1.2); clacks.push(eclate(q, 4 + i % 4, rand(.17, .3))); tins.push(modal(.16, [[2700 * q, .5, .03], [4430 * q, .45, .022], [7100 * q, .3, .014]], .25, .0012)); }
    pluck = modal(.95, [[523.25, 1, .24], [1046.5, .22, .17], [2093, .34, .09], [4310, .12, .035]], .05, .002); tinkB = modal(.5, [[2100, .7, .12], [3370, .6, .09], [5480, .5, .07], [7900, .3, .04]], .3, .002);
    noise = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const nd = noise.getChannelData(0); let p = 0; for (let i = 0; i < nd.length; i++) { p = p * .86 + (Math.random() * 2 - 1) * .3; nd[i] = p; }
    ready = true; const src = window.__SFX || {}; for (const k in src) { try { const s = atob(src[k]), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); A.decodeAudioData(u.buffer, b => { bufs[k] = b; SND.loaded = (SND.loaded || 0) + 1; }, () => { SND.bad = (SND.bad || 0) + 1; }); } catch { SND.bad = (SND.bad || 0) + 1; } } window.__SFX = null;
  },
  vol() { if (!A) return; sfx.gain.value = save.set.sfx * .9; mus.gain.value = save.set.mus * .34; },
  /** Menu ouvert : les souffles continus (tornade, trou noir) se taisent, les clics restent. */
  calme(p) { if (A) amb.gain.setTargetAtTime(p ? 0 : 1, A.currentTime, .04); },
  pause(p) { if (A) p ? A.suspend?.() : A.resume?.(); },
  play(b, g = 1, r = 1, pan = 0, when = 0, dst = sfx) { if (!ready || !b) return; const s = A.createBufferSource(), v = A.createGain(); s.buffer = b; s.playbackRate.value = r; v.gain.value = g; s.connect(v); if (pan && A.createStereoPanner) { const p = A.createStereoPanner(); p.pan.value = clamp(pan, -.8, .8); v.connect(p); p.connect(dst); } else v.connect(dst); s.start(A.currentTime + when); return s; },
  smp(k, g = 1, r = 1, pan = 0, when = 0) { return SND.play(bufs[k], g, r, pan, when); },
  /** Un grain autorisé ? Évite la bouillie quand cent blocs sautent ensemble. */
  slot(max) { const t = A ? A.currentTime : 0; if (t - gT > .05) { gT = t; grains = 0; } return ++grains <= max; },
  pop(combo, pan = 0, soft = 1) {
    if (!ready) return; if (SND.slot(7)) { SND.play(clacks[Math.random() * 9 | 0], (.3 + rand(.14)) * soft, rand(.7, 1.12), pan, rand(.018)); if (grains < 3) SND.smp('impactGlass_light_00' + (Math.random() * 3 | 0), .34 * soft, rand(.95, 1.45), pan); }
    if (A.currentTime - last > .055) { last = A.currentTime; const n = Math.min(19, combo / 7 | 0); SND.play(pluck, .2, hz(semis(n) - 5) * .75, pan * .5); }
  },
  rattle(n, v, x) { if (!ready) return; for (let i = 0; i < Math.min(n, 3); i++) if (SND.slot(9)) SND.play(tins[Math.random() * 9 | 0], clamp(v / 70, .03, .2), rand(.7, 1.25), clamp(x / 40, -.6, .6), rand(.05)); },
  coin(k) { if (ready && SND.slot(10)) SND.play(tinkB, .045, 1.15 + Math.min(k, 40) * .02, 0, rand(.02)); },
  tink(p) { SND.play(tinkB, .3, rand(.8, 1), p); }, gold(p) { [0, 4, 7, 12].forEach((s, i) => SND.play(pluck, .34, hz(s + 12), p, i * .055)); SND.play(tinkB, .24, 1.3, p); },
  hammer(k, p) { SND.smp('impactPlate_heavy_00' + (Math.random() < .5 ? 0 : 2), .8 * k, rand(.8, .95), p); SND.smp('ground_slam-1', .7 * k, rand(.9, 1.05), p); SND.sub(70, .5 * k); SND.smp('impactGlass_heavy_001', .6 * k, rand(.8, 1), p); SND.smp('impactGlass_medium_00' + (Math.random() * 2 | 0), .5 * k, rand(.8, 1.1), p, .01); for (let i = 0; i < 6; i++) SND.play(clacks[i], .24 * k, rand(.6, .95), p + rand(-.3, .3), rand(.12)); },
  boom(k = 1, p = 0) { SND.smp('explosionCrunch_00' + [0, 2, 3][Math.random() * 3 | 0], .8 * k, rand(.75, .95), p); SND.smp('lowFrequency_explosion_00' + (Math.random() < .5 ? 0 : 1), .85 * k, rand(.8, 1)); SND.sub(52, .7 * k); SND.smp('ice-2', .5 * k, rand(.95, 1.15), p); },
  sub(f, g) { if (!ready) return; const o = A.createOscillator(), v = A.createGain(), t = A.currentTime; o.frequency.setValueAtTime(f * 2.4, t); o.frequency.exponentialRampToValueAtTime(f * .55, t + .28); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.001, t + .4); o.connect(v); v.connect(sfx); o.start(t); o.stop(t + .42); },
  thud(k = 1, p = 0) { SND.smp('impactPunch_heavy_00' + (Math.random() < .5 ? 0 : 2), .5 * k, rand(.8, 1), p); }, whoosh(g = .4, r = 1) { SND.smp('whoosh-5', g, r); },
  crumble(n) { const k = clamp(n / 120, .3, 1); SND.smp('ground_slam-3', .5 * k, .8); SND.smp('ice-4', .8 * k, rand(.8, 1), 0, .02); SND.smp('ice-2', .45 * k, rand(.9, 1.1)); for (let i = 0; i < 12 * k; i++) SND.play(clacks[i % 9], .15, rand(.55, .95), rand(-.5, .5), rand(.6)); },
  step(g) { if (ready) { SND.play(tins[Math.random() * 9 | 0], .05 * g + .012, rand(.5, .72), rand(-.2, .2)); SND.smp('impactGlass_light_00' + (Math.random() * 3 | 0), .1 * g + .02, rand(.5, .7)); } }, hop() { SND.play(pluck, .16, 1.1); SND.smp('impactSoft_heavy_001', .2, 1.5); },
  zone(n) { const b = n % 5; [0, 2, 4].forEach((s, i) => SND.play(pluck, .32, hz(semis(b + s + 3)), 0, i * .075)); SND.play(tinkB, .1, .75, 0, .2); },
  click() { SND.smp('switch2', .4, rand(.95, 1.05)); SND.play(tins[0], .12, 1.1); }, nope() { SND.smp('impactSoft_heavy_001', .4, .8); }, buy() { SND.smp('metalLatch', .4, 1.1); [0, 4, 7, 12, 16].forEach((s, i) => SND.play(pluck, .34, hz(s + 3), 0, i * .06)); },
  tool() { SND.smp('impactBell_heavy_001', .4, 1.2); [0, 7, 12, 16, 19, 24].forEach((s, i) => SND.play(pluck, .36, hz(s), 0, .05 + i * .075)); },
  win() { SND.smp('impactBell_heavy_001', .5, .9); const m = [[0, 0], [4, .13], [7, .26], [12, .39], [7, .55], [12, .68], [16, .81], [19, 1.0], [24, 1.2]]; for (const [s, t] of m) { SND.play(pluck, .42, hz(s), 0, t); SND.play(pluck, .2, hz(s - 12), 0, t); } for (const s of [0, 4, 7, 12, 16]) SND.play(pluck, .3, hz(s), 0, 1.5); SND.play(tinkB, .2, .7, 0, 1.5); },
  /** Boucle de souffle (aspirateur, tornade, trou noir). Renvoie une fonction d'arrêt. */
  loop(f, q, g, wob = 0, tone = 0) { if (!ready) return { set() { }, stop() { } }; const s = A.createBufferSource(), b = A.createBiquadFilter(), v = A.createGain(), t = A.currentTime; s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(g, t + .18); s.connect(b); b.connect(v); v.connect(amb); s.start(t, rand(1.5)); let l, lg, o; if (wob) { l = A.createOscillator(); lg = A.createGain(); l.frequency.value = wob; lg.gain.value = f * .35; l.connect(lg); lg.connect(b.frequency); l.start(); } if (tone) { o = A.createOscillator(); o.type = 'triangle'; o.frequency.value = tone; const og = A.createGain(); og.gain.value = .16; o.connect(og); og.connect(v); o.start(); } return { set(k) { b.frequency.setTargetAtTime(f * k, A.currentTime, .05); if (o) o.frequency.setTargetAtTime(tone * k, A.currentTime, .05); }, stop(d = .25) { const n = A.currentTime; v.gain.cancelScheduledValues(n); v.gain.setTargetAtTime(0, n, d / 3); for (const x of [s, l, o]) x?.stop(n + d * 2); } }; },
  /** Un cœur s'ouvre : souffle, cloche de verre et montée. */
  coeur() { SND.smp('magic-1', .8, 1); SND.smp('impactGlass_heavy_001', .7, .7); SND.sub(60, .5); [0, 4, 7, 12, 16, 19, 24, 28].forEach((s, i) => SND.play(pluck, .36, hz(s), rand(-.3, .3), .12 + i * .09)); SND.play(tinkB, .16, .8, 0, .85); },
  /** Un coup sur un cœur : la fêlure monte d'un cran. */
  fele(n, p) { SND.smp('ice-2', .3 + n * .09, .8 + n * .13, p); SND.play(tinkB, .1 + n * .03, .8 + n * .16, p); SND.play(pluck, .16 + n * .04, hz([0, 4, 7, 11][n - 1] ?? 12), p); },
  bat(g, p) { SND.smp('heartbeat-1', g, 1.15, p); }, cloche(g = .6, r = 1) { SND.smp('impactBell_heavy_000', g, r); }, grave(k) { for (let i = 0; i < 3; i++) SND.play(pluck, .2, hz(-24 + [0, -5, 2][(k + i) % 3]), -.1, i * .13); }, braise(k) { if (!ready) return; for (let i = 0; i < 3; i++) SND.play(tins[(k * 3 + i) % 9], .07, 1.1 + ((k * 7 + i * 5) % 5) * .13, .2, i * .055); },
  /* Ce que le monde a retrouvé (oiseaux, cloche, vent, fete, feu, etoiles). Sans la cloche, la musique n'est qu'une boîte à musique cassée. */
  vie: {}, lieu: '', aT: 6, chants: 0,
  ambiance(dt) { if (!ready || !save.set.sfx) return; SND.aT -= dt; if (SND.aT > 0) return; SND.aT = rand(3.5, 7.5); const L = [], v = SND.vie; if (v.oiseaux && SND.lieu !== 'lune' && SND.lieu !== 'volcan') L.push(['bird-1', .3], ['bird-4', .3]); if (v.vent) L.push(['wind-2', .75]); if (v.feu && SND.lieu === 'volcan') L.push(['campfire-3', .5], ['campfire-3', .4]); if (v.fete && SND.lieu === 'bonbon') L.push(['firework-1', .28]); if (!L.length) return; const [k, g] = L[Math.random() * L.length | 0]; SND.chants++; SND.play(bufs[k], g, rand(.94, 1.08), rand(-.7, .7), 0, amb); },
  /* musique : clochettes de verre clairsemées sur quatre accords, toujours dans la gamme des éclats */
  mt: 0, mi: 0,
  music() {
    if (!ready || !save.set.mus || A.state !== 'running') return; const t = A.currentTime, V = SND.vie; if (SND.mt < t) SND.mt = t + .1;
    while (SND.mt < t + .25) {
      const i = SND.mi++, w = SND.mt - t, bar = (i >> 4) % 4, ch = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]][bar], s = i & 15, v = [.5, 0, 0, .3, 0, 0, .36, 0, .42, 0, .22, 0, .34, 0, 0, .2][s]; SND.mt += .19;
      if (!V.cloche) { if (v && s % 8 < 7 && Math.random() < .42) SND.play(pluck, v * .8, hz(ch[(i * 7) % 3] + 12), rand(-.3, .3), w, mus); continue; }
      if (s === 0 || s === 8) SND.play(pluck, .85, hz(ch[0] - 24), 0, w, mus); if (v && Math.random() < .86) SND.play(pluck, v, hz(ch[(i * 7 + (i >> 4)) % 3] + (s > 7 && Math.random() < .4 ? 12 : 0)), rand(-.35, .35), w, mus);
      if (s % 4 === 2) SND.play(tins[3], .05, 1.5, .2, w, mus); if (V.fete && s % 2 && (i >> 6) & 1) SND.play(pluck, .16, hz(ch[(s >> 1) % 3] + 12), .3, w, mus); if (V.etoiles && s === 10 && Math.random() < .6) SND.play(pluck, .14, hz(ch[bar % 3] + 24), -.4, w, mus); if (!(i % 128)) SND.play(bufs['impactBell_heavy_000'], .3, 1.12, 0, w, mus);
    }
  },
};
/* ---------- vibrations ----------
   Android : navigator.vibrate, un motif par geste. iPhone : Safari n'a pas de vibreur ; seul l'interrupteur système fait « toc ».
   Jusqu'à iOS 26.4 un script peut le basculer ; depuis iOS 26.5 il faut un vrai doigt dessus. D'où toc() : un interrupteur invisible posé sur chaque bouton. */
const nav = navigator; export const ios = /iP(hone|ad|od)/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1); export const vibre = ios ? 'ios' : nav.vibrate && matchMedia('(pointer:coarse)').matches ? 'oui' : 'non';
const MOTIF = { marteau: [30], pelle: [16], coup: [24, 20, 14], or: [12, 35, 26], boom: [55, 25, 32, 25, 16], fin: [90, 30, 60, 30, 130], achat: [16, 45, 16, 45, 48], niveau: [22, 40, 22, 40, 22, 40, 110], propre: [32, 45, 32, 45, 32, 45, 150], outil: [36, 60, 80], non: [12, 40, 12], saut: [10], pose: [22], tap: [12] };
let hT = 0, until = 0, lab = null; const force = () => [0, .65, 1.4][save.set.vib] || 0; export const journal = [];
function tic() { if (!lab) { lab = document.createElement('label'); lab.setAttribute('aria-hidden', 'true'); lab.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'; lab.innerHTML = '<input type="checkbox" switch tabindex="-1">'; lab.addEventListener('click', e => e.stopPropagation()); document.body.appendChild(lab); } lab.click(); }
/** Petit choc bref, ignoré s'il en tombe trop ou pendant un grand motif. */
export function buzz(ms = 8, gap = 45) { const k = force(), n = performance.now(); if (!k || n - hT < gap || n < until) return; hT = n; if (G.manual) { journal.push(ms); return; } try { if (ios) tic(); else nav.vibrate?.(Math.max(5, Math.round(ms * k))); } catch { } }
/** Grand motif nommé : il passe avant les petits chocs. */
export function vib(nom) { const k = force(), n = performance.now(), m = MOTIF[nom]; if (!k || !m) return; const d = m.reduce((a, b) => a + b, 0) * k; if (n < until && d < until - n) return; until = n + Math.min(260, d); hT = n; if (G.manual) { journal.push(nom); return; } try { if (ios) { let t = 0; m.forEach((v, i) => { if (!(i & 1)) setTimeout(tic, t); t += v; }); } else nav.vibrate?.(m.map((v, i) => i & 1 ? v : Math.round(v * k))); } catch { } }
/* Le clic qui suit un toucher tombe parfois sur un autre interrupteur que celui du bouton. L'action part donc du relâchement du doigt ; le clic ne sert qu'à faire « toc ». */
let att = null, passe = 0; const vas = () => { if (!att) return; const b = att; att = null; passe = performance.now(); b.onclick?.(); };
if (ios) document.addEventListener('click', e => { if (att) setTimeout(vas, 0); else if (performance.now() - passe > 500) return; e.stopPropagation(); }, true);
/** Sur iPhone, pose sur un bouton un interrupteur transparent : chaque vrai toucher fait « toc ». */
export function toc(b) {
  if (!ios) return b; const l = document.createElement('label'); l.className = 'toc'; l.setAttribute('aria-hidden', 'true'); l.innerHTML = '<input type="checkbox" switch tabindex="-1">'; let p = null; b.append(l);
  b.addEventListener('pointerdown', e => { p = [e.clientX, e.clientY]; }); b.addEventListener('pointercancel', () => { p = null; }); b.addEventListener('pointerup', e => { if (p && b.onclick && Math.hypot(e.clientX - p[0], e.clientY - p[1]) < 14) { att = b; setTimeout(vas, 80); } p = null; });
  let dbl = false; l.addEventListener('click', e => { if (e.target === l) { dbl = true; setTimeout(() => { dbl = false; }); } }); l.firstChild.addEventListener('click', e => { if (dbl) e.stopPropagation(); }); return b; // sans doigt (lecteur d'écran), un clic sur l'étiquette en donne deux : le second ne compte pas
}
