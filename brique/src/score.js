// Enchaînements, Éclats, bonus de structure.
import { G, on, emit, clamp } from './state.js';
import { FX } from './fx.js';
import { SND, musicHeat } from './audio.js';
import { slowmo, shake, vib } from './juice.js';
import { save, store } from './save.js';
import { structs } from './blocks.js';
export const C = { n: 0, t: 0, win: 2.3, mult: 1, best: 0, chain: 0, recent: [] };
const RANK = [[60, 'Grand effondrement'], [36, 'Cataclysme'], [22, 'Ravage'], [12, 'Fracas'], [6, 'Joli coup']];
const LAB = { };
export const labels = LAB;
const isPlay = () => G.mode === 'jeu' && !G.silent;
export const newStats = () => ({ t: 0, broken: 0, built: 0, ecl: 0, best: 0, tools: new Set(), structs: 0, chains: 0, hurt: new Set(), glass: 0, clean: 0, resp: 0, bonk: 0, maxH: 0 });
function hit(b, k) {
  if (!isPlay() || b.noPay) return; C.n++; C.t = C.win; C.mult = 1 + Math.min(4, Math.floor(C.n / 8) * .5); if (C.n > C.best) C.best = C.n; const s = G.stats; if (s) s.best = Math.max(s.best, C.n);
  const v = b.mat.val * clamp(b.vol, .35, 5) * k * C.mult; if (v > .2) FX.eclats(b, Math.max(1, Math.round(v)));
  C.recent.push(G.time); while (C.recent.length && C.recent[0] < G.time - .5) C.recent.shift(); if (C.recent.length > 13 && slowmo(.2, .75)) { shake(.3); C.recent.length = 0; }
  if (C.n % 8 === 0) { SND.combo(Math.floor(C.n / 8)); emit('comboUp', C); }
}
export function initScore() {
  on('break', ([b, i]) => { if (!isPlay()) return; const s = G.stats; if (s) { s.broken++; if (b.mat.glass) s.glass++; if (b.grp) s.hurt.add(b.grp); } if (b.built) return; hit(b, b.frag ? .3 : i.soft ? .5 : b.counted && b.moved ? .8 : 1); if (!G.free) { G.stockF = (G.stockF || 0) + (i.soft ? 1 : .34); while (G.stockF >= 1 && G.stock < 99) { G.stockF--; G.stock++; } if (G.stockF > 1) G.stockF = 0; } });
  on('topple', b => { if (b.grp && G.stats && isPlay()) G.stats.hurt.add(b.grp); hit(b, .3); });
  on('lost', b => hit(b, .5));
  on('used', t => { if (isPlay()) G.stats?.tools.add(t); });
  let frac = 0; on('gain', v => { if (G.silent) return; if (G.free) { if (G.time < (G.boomT || 0)) return; frac += v * .1; v = Math.floor(frac); frac -= v; if (!v) return; } v = Math.max(1, Math.round(v)); save.ecl += v; save.total += v; if (G.stats) G.stats.ecl += v; emit('ecl', v); });
  on('structHit', st => { for (const o of structs.values()) if (o !== st && o.t0 && !o.done && G.time - o.t0 < 12) o.collateral++; });
  on('structDown', st => {
    if (!isPlay() || !LAB[st.name]) return; const s = G.stats; if (s) s.structs++; const base = Math.round(12 + st.total * .9), dt = G.time - st.t0, tags = []; let v = base;
    if (st.chain) { tags.push('en chaîne'); v += Math.round(base * .8); if (s) s.chains++; }
    if (!st.collateral) { tags.push('propre'); v += Math.round(base * .5); if (s) s.clean++; } if (dt < 7) { tags.push('éclair'); v += Math.round(base * .5); }
    emit('gain', v); emit('banner', [[LAB[st.name] + ' à terre', v, tags.join(', ')]]); shake(.55); vib([40, 40, 80]); SND.fanfare(false);
  });
}
export function updateScore(dt) {
  if (G.stats && isPlay()) G.stats.t += dt; musicHeat.v += ((C.n > 4 ? Math.min(1, C.n / 26) : 0) - musicHeat.v) * Math.min(1, dt * 2);
  if (C.t > 0) { C.t -= dt; if (C.t <= 0) { const r = RANK.find(x => C.n >= x[0]); if (r) { const v = Math.round(C.n ** 1.25); emit('gain', v); emit('comboEnd', { n: C.n, name: r[1], v }); SND.fanfare(C.n > 30); } else emit('comboEnd', null); C.n = 0; C.mult = 1; } }
}
export const resetCombo = () => { C.n = 0; C.t = 0; C.mult = 1; C.best = 0; C.recent.length = 0; };
