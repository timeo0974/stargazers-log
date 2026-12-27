// Le joueur : un petit personnage haut de quatre briques. Il marche, monte, saute, et tombe dans les trous qu'il creuse.
import { G, clamp, damp, save, smooth } from './state.js';
import { g, BH, stand, nearest, cx, cz, topAt } from './grid.js';
import { SND } from './audio.js';
const R = .72, TALL = 4.5, STEP = 2.5, SPEED = 12.5; export const EYE = 4.15;
/** ix, iz : intention de marche (−1 à 1), dans le repère du regard. */
export const me = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: -.2, eye: EYE, on: true, ix: 0, iz: 0, bob: 0, amp: 0, hop: null, land: 0, dist: 0 };
export const look = (dx, dy) => { me.yaw -= dx; me.pitch = clamp(me.pitch - dy, -1.5, 1.45); };
/** Distance libre devant des yeux placés en x, z, à la hauteur y, dans la direction a. */
const free = (x, z, y, a) => { const dx = -Math.sin(a), dz = -Math.cos(a); for (let t = 1; t < 46; t += 1) { const X = x + dx * t, Z = z + dz * t; if (Math.abs(X) > g.W / 2 || Math.abs(Z) > g.D / 2) return t; for (const s of [-1.6, 0, 1.6]) if (Math.max(0, topAt(X + dz * s, Z - dx * s)) * BH > y - .8) return t; } return 46; };
/** Départ : près du bord, à l'endroit d'où l'on voit le plus loin. */
export function spawn() {
  let best = -1e9, bx = 0, bz = g.D / 2 - 3, ba = 0; for (let z = g.D / 2 - 3; z > g.D / 2 - 14; z -= 2) for (let x = -g.W * .36; x <= g.W * .36; x += 2) { const h = Math.max(0, topAt(x, z)) * BH, c = Math.atan2(x, z); if (free(x, z, h + EYE, c + Math.PI) < 1.5 && z < g.D / 2 - 4) continue; for (const o of [-.5, -.25, 0, .25, .5]) { const a = c + o, f = free(x, z, h + EYE, a), s = Math.min(f, 34) + Math.min(free(x, z, h + EYE, a + .3), 16) * .5 + Math.min(free(x, z, h + EYE, a - .3), 16) * .5 - h * 1.1 - Math.abs(o) * 6 - Math.abs(x) * .06; if (s > best) { best = s; bx = x; bz = z; ba = a; } } }
  Object.assign(me, { x: bx, z: bz, y: Math.max(0, topAt(bx, bz)) * BH, vx: 0, vy: 0, vz: 0, yaw: ba, pitch: -.24, on: true, hop: null, ix: 0, iz: 0 }); for (let k = 0; k < 40 && !stand(me.x, me.z, me.y, R, TALL, 0).ok; k++) me.y += BH; me.eye = me.y + EYE;
}
export function jump() { if (me.hop) return; if (me.on || me.co > 0) { me.vy = 17.5; me.on = false; me.co = 0; SND.hop(); } }
/** Grand bond jusqu'à un point du monde. */
export function hopTo(x, z) { x = clamp(x, -g.W / 2 + 1.5, g.W / 2 - 1.5); z = clamp(z, -g.D / 2 + 1.5, g.D / 2 - 1.5); const d = Math.hypot(x - me.x, z - me.z); if (d < 2 || me.hop) return; me.hop = { x0: me.x, y0: me.y, z0: me.z, x, z, y: Math.max(0, topAt(x, z)) * BH, t: 0, d: clamp(.45 + d / 75, .5, 1.5), h: 7 + d * .22 }; me.on = false; SND.whoosh(.3, .9); }
/** Repousse le joueur (souffle d'une explosion proche). */
export function push(x, z, k) { const dx = me.x - x, dz = me.z - z, d = Math.hypot(dx, dz) || 1; me.vx += dx / d * k; me.vz += dz / d * k; me.vy = Math.max(me.vy, k * .5); me.on = false; }
export function updPlayer(dt) {
  if (dt <= 0) return; const s = Math.sin(me.yaw), c = Math.cos(me.yaw);
  if (me.hop) { const h = me.hop; h.t += dt; const q = Math.min(1, h.t / h.d), e = smooth(q); me.x = h.x0 + (h.x - h.x0) * e; me.z = h.z0 + (h.z - h.z0) * e; h.y = Math.max(0, topAt(h.x, h.z)) * BH; me.y = h.y0 + (h.y - h.y0) * e + Math.sin(q * Math.PI) * h.h; me.eye = me.y + EYE; if (q >= 1) { me.hop = null; me.y = h.y; me.vx = me.vz = me.vy = 0; me.on = true; me.land = 1; SND.thud(.8); } return; }
  const l = Math.hypot(me.ix, me.iz), k = l > 1 ? 1 / l : 1, wx = (me.ix * c + me.iz * s) * k * SPEED, wz = (-me.ix * s + me.iz * c) * k * SPEED, a = 1 - Math.exp(-(me.on ? 13 : 5) * dt); me.vx += (wx - me.vx) * a; me.vz += (wz - me.vz) * a;
  const lim = [g.W / 2 - R - .1, g.D / 2 - R - .1], st = me.on ? STEP : 1.3, n = Math.max(1, Math.ceil(Math.hypot(me.vx, me.vz) * dt / .45)), h = dt / n, free = stand(me.x, me.z, me.y, R, TALL, .1).ok;
  for (let q = 0; q < n; q++) { const nx = clamp(me.x + me.vx * h, -lim[0], lim[0]), nz = clamp(me.z + me.vz * h, -lim[1], lim[1]), t = (x, z) => !free || stand(x, z, me.y, R, TALL, st).ok; if (t(nx, nz)) { me.x = nx; me.z = nz; } else if (t(nx, me.z)) { me.x = nx; me.vz *= .5; } else if (t(me.x, nz)) { me.z = nz; me.vx *= .5; } else { me.vx *= .3; me.vz *= .3; } }
  const f = stand(me.x, me.z, me.y, R, TALL, st), was = me.on; if (!f.ok && !free) me.y += dt * 14; // coincé : on remonte
  if (me.vy > 0) { me.y += me.vy * dt; me.vy -= 44 * dt; me.on = false; if (!stand(me.x, me.z, me.y, R, TALL, .05).ok) { me.y -= me.vy * dt; me.vy = 0; } }
  else if (me.y > f.gy + .02) { me.vy -= 44 * dt; me.y += me.vy * dt; me.on = false; if (me.y <= f.gy) { if (me.vy < -14) { me.land = Math.min(1, -me.vy / 34); SND.step(1); } me.y = f.gy; me.vy = 0; me.on = true; } }
  else { me.y = f.gy; me.vy = 0; me.on = true; } me.co = me.on ? .12 : Math.max(0, (me.co || 0) - dt); if (was && !me.on && me.vy <= 0 && me.y - f.gy < 1.6) { me.y = f.gy; me.vy = 0; me.on = true; }
  const v = Math.hypot(me.vx, me.vz); me.amp = damp(me.amp, me.on ? Math.min(1, v / SPEED) : 0, 9, dt); me.dist += me.on ? v * dt : 0; if (me.dist > 4.6) { me.dist = 0; SND.step(.45); } me.bob += v * dt * .72; me.land = damp(me.land, 0, 7, dt); me.eye = damp(me.eye, me.y + EYE - me.land * .9, me.y + EYE > me.eye ? 15 : 22, dt);
}
