// Ressenti : arrêt sur image, ralenti, vibration, minuteries en temps de jeu.
import { G, clamp, on } from './state.js';
import { save } from './save.js';
import { shake, kick } from './cam.js';
export const hitstop = t => { G.hitstop = Math.max(G.hitstop, t); };
export function slowmo(to = .22, dur = .6, force) { if (!force && G.slowCool > 0) return false; G.slowT = dur; G.slowTo = to; G.slowCool = dur + 4.5; kick(.8); return true; }
let lastV = 0;
export function vib(p) { if (!save.set.vib || !navigator.vibrate) return; const n = performance.now(), m = Array.isArray(p) ? 100 : p; if (n - lastV < 45 && m < 40) return; lastV = n; try { navigator.vibrate(p); } catch {} }
on('vib', vib);
const Tm = [];
export const later = (t, f) => { Tm.push({ t: G.time + t, f }); };
export const clearLater = () => { Tm.length = 0; };
export function runLater() { for (let i = 0; i < Tm.length; i++) if (Tm[i].t <= G.time) { const f = Tm[i].f; Tm.splice(i--, 1); f(); } }
/** Échelle de temps effective de l'image. */
export function timeStep(rdt) {
  if (G.slowCool > 0) G.slowCool -= rdt; let k = 1; if (G.slowT > 0) { G.slowT -= rdt; k = G.slowTo; }
  if (G.userSlow) k = Math.min(k, .3); if (G.wheelOpen) k = Math.min(k, .12); const sp = k < G.slow ? 26 : 5; G.slow += (k - G.slow) * (1 - Math.exp(-sp * rdt)); G.audioSlow = .55 + .45 * clamp(G.slow * 1.2, 0, 1);
  if (G.hitstop > 0) { G.hitstop -= rdt; return 0; } return rdt * G.slow;
}
export { shake, kick };
