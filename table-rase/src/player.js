// Le joueur : un petit personnage haut de quatre briques. Il marche, monte, saute, et tombe dans les trous qu'il creuse.
import { clamp, damp, emit, on, smooth } from './state.js';
import { g, BH, stand, topAt } from './grid.js';
import { SND } from './audio.js';
const R = .72, TALL = 4.5, STEP = 2.5, SPEED = 12.5; export const EYE = 4.15;
/** Ce que chaussures, ressorts et compétences changent : vitesse, saut, second saut, planer. */
export const corps = { v: 1, saut: 1, deux: 0, plane: 0 };
/** ix, iz : intention de marche (−1 à 1), dans le repère du regard. */
export const me = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: -.2, eye: EYE, on: true, ix: 0, iz: 0, bob: 0, amp: 0, hop: null, land: 0, dist: 0, n2: 0, hold: false, fall: 0 };
on('shift', d => { me.x -= d.x; me.z -= d.z; const h = me.hop; if (h) { h.x0 -= d.x; h.x -= d.x; h.z0 -= d.z; h.z -= d.z; } });
export const look = (dx, dy) => { me.yaw -= dx; me.pitch = clamp(me.pitch - dy, -1.5, 1.45); };
/** Distance libre devant des yeux placés en x, z, à la hauteur y, dans la direction a. */
const free = (x, z, y, a) => { const dx = -Math.sin(a), dz = -Math.cos(a); for (let t = 1; t < 46; t += 1) { const X = x + dx * t, Z = z + dz * t; if (Math.abs(X) > g.W / 2 || Math.abs(Z) > g.D / 2) return t; for (const s of [-1.6, 0, 1.6]) if (Math.max(0, topAt(X + dz * s, Z - dx * s)) * BH > y - .8) return t; } return 46; };
/** Départ : dans la parcelle du milieu, à l'endroit d'où l'on voit le plus loin. */
export function spawn() {
  let best = -1e9, bx = 0, bz = 0, ba = 0; for (let z = -13; z <= 13; z += 2) for (let x = -21; x <= 21; x += 2) { const h = Math.max(0, topAt(x, z)) * BH; if (h > 11) continue; for (let o = 0; o < 12; o++) { const a = o * .5236, f = free(x, z, h + EYE, a), s = Math.min(f, 40) + Math.min(free(x, z, h + EYE, a + .3), 22) * .6 + Math.min(free(x, z, h + EYE, a - .3), 22) * .6 + (free(x, z, h + EYE, a + Math.PI) < 2 ? -30 : 0); if (s > best) { best = s; bx = x; bz = z; ba = a; } } }
  place(bx, bz, ba);
}
/** Pose le joueur en x, z, au-dessus de ce qui s'y trouve. */
export function place(x, z, yaw) { Object.assign(me, { x, z, y: Math.max(0, topAt(x, z)) * BH, vx: 0, vy: 0, vz: 0, yaw, pitch: -.2, on: true, hop: null, ix: 0, iz: 0 }); for (let k = 0; k < 40 && !stand(me.x, me.z, me.y, R, TALL, 0).ok; k++) me.y += BH; me.eye = me.y + EYE; }
export function jump() { if (me.hop) return; me.hold = true; if (me.on || me.co > 0) { me.vy = 17.5 * corps.saut; me.on = false; me.co = 0; me.n2 = corps.deux; SND.hop(); emit('jump'); } else if (me.n2 > 0) { me.n2--; me.vy = 16.5 * corps.saut; SND.hop(); SND.whoosh(.12, 1.7); emit('jump', 2); } }
/** Grand bond jusqu'à un point du monde. */
export function hopTo(x, z) { x = clamp(x, -g.W / 2 + 1.5, g.W / 2 - 1.5); z = clamp(z, -g.D / 2 + 1.5, g.D / 2 - 1.5); const d = Math.hypot(x - me.x, z - me.z); if (me.hop || d < 2 && topAt(x, z) * BH < me.y + 3) return; me.hop = { x0: me.x, y0: me.y, z0: me.z, x, z, y: Math.max(0, topAt(x, z)) * BH, t: 0, d: clamp(.45 + d / 75, .5, 1.5), h: 7 + d * .22 }; me.on = false; SND.whoosh(.3, .9); }
/** Repousse le joueur (souffle d'une explosion proche). */
export function push(x, z, k) { const dx = me.x - x, dz = me.z - z, d = Math.hypot(dx, dz) || 1; me.vx += dx / d * k; me.vz += dz / d * k; me.vy = Math.max(me.vy, k * .5); me.on = false; }
export function updPlayer(dt) {
  if (dt <= 0) return; const s = Math.sin(me.yaw), c = Math.cos(me.yaw);
  if (me.hop) { const h = me.hop; h.t += dt; const q = Math.min(1, h.t / h.d), e = smooth(q); me.x = h.x0 + (h.x - h.x0) * e; me.z = h.z0 + (h.z - h.z0) * e; h.y = Math.max(0, topAt(h.x, h.z)) * BH; me.y = h.y0 + (h.y - h.y0) * e + Math.sin(q * Math.PI) * h.h; me.eye = me.y + EYE; if (q >= 1) { me.hop = null; me.y = h.y; me.vx = me.vz = me.vy = 0; me.on = true; me.land = 1; SND.thud(.8); emit('land', 30); } return; }
  const l = Math.hypot(me.ix, me.iz), k = l > 1 ? 1 / l : 1, V = SPEED * corps.v, wx = (me.ix * c + me.iz * s) * k * V, wz = (-me.ix * s + me.iz * c) * k * V, a = 1 - Math.exp(-(me.on ? 13 : 5) * dt); me.vx += (wx - me.vx) * a; me.vz += (wz - me.vz) * a;
  const lim = [g.W / 2 - R - .1, g.D / 2 - R - .1], st = me.on ? STEP : 1.3, n = Math.max(1, Math.ceil(Math.hypot(me.vx, me.vz) * dt / .45)), h = dt / n, free = stand(me.x, me.z, me.y, R, TALL, .1).ok;
  for (let q = 0; q < n; q++) { const nx = clamp(me.x + me.vx * h, -lim[0], lim[0]), nz = clamp(me.z + me.vz * h, -lim[1], lim[1]), t = (x, z) => !free || stand(x, z, me.y, R, TALL, st).ok; if (t(nx, nz)) { me.x = nx; me.z = nz; } else if (t(nx, me.z)) { me.x = nx; me.vz *= .5; } else if (t(me.x, nz)) { me.z = nz; me.vx *= .5; } else { me.vx *= .3; me.vz *= .3; } }
  const f = stand(me.x, me.z, me.y, R, TALL, st), was = me.on; if (!f.ok && !free) me.y += dt * 14; // coincé : on remonte
  if (me.vy > 0) { me.y += me.vy * dt; me.vy -= 44 * dt; me.on = false; if (!stand(me.x, me.z, me.y, R, TALL, .05).ok) { me.y -= me.vy * dt; me.vy = 0; } }
  else if (me.y > f.gy + .02) { me.vy -= 44 * dt; if (corps.plane && me.hold && me.vy < -5.5) me.vy = -5.5; me.y += me.vy * dt; me.on = false; if (me.y <= f.gy) { if (me.vy < -14) { me.land = Math.min(1, -me.vy / 34); SND.step(1); emit('land', -me.vy); } me.y = f.gy; me.vy = 0; me.on = true; } }
  else { me.y = f.gy; me.vy = 0; me.on = true; } me.co = me.on ? .12 : Math.max(0, (me.co || 0) - dt); if (me.on) me.n2 = corps.deux; if (was && !me.on && me.vy <= 0 && me.y - f.gy < 1.6) { me.y = f.gy; me.vy = 0; me.on = true; }
  const v = Math.hypot(me.vx, me.vz); me.amp = damp(me.amp, me.on ? Math.min(1, v / SPEED) : 0, 9, dt); me.dist += me.on ? v * dt : 0; if (me.dist > 4.6) { me.dist = 0; SND.step(.45); } me.bob += v * dt * .72; me.land = damp(me.land, 0, 7, dt); me.eye = damp(me.eye, me.y + EYE - me.land * .9, me.y + EYE > me.eye ? 15 : 22, dt);
}
