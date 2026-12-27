// Ce que le joueur tient : deux gants et l'outil choisi, dessinés devant ses yeux dans une petite scène à part.
import * as THREE from 'three';
import { G, clamp, damp, lerp, smooth } from './state.js';
import { second, view, eye, cam, U } from './gfx.js';
import { me } from './player.js';
import { make } from './models.js';
const el = new THREE.Vector3(), FOV = 46, TV = Math.tan(FOV * Math.PI / 360), IT = {}; let cur = null, next = null, up = 0, sx = 0, sy = 0, ly = 0, lp = 0, ax = 0, ay = 0;
/** Coups en cours : t avance de 0 à 1. */
const A = { r: 1, l: 1, side: 0, pelle: 1, marteau: 1, jet: 1, vib: 0 };
const holder = (m, s) => { const g = new THREE.Group(); m.scale.multiplyScalar(s); g.add(m); g.m = m; g.visible = false; second.scene.add(g); return g; };
export function initHands() {
  second.scene = new THREE.Scene(); second.cam = new THREE.PerspectiveCamera(FOV, 1, .1, 60); const l = new THREE.DirectionalLight(0xfff1d8, 1.75); l.position.set(3, 7, 4); second.scene.add(l, new THREE.HemisphereLight(0xdfe8ff, 0x8a7590, 1.25));
  const glove = () => make.gant(); IT.main = holder(glove(), .42); IT.gauche = holder(glove(), .42); IT.gauche.scale.x = -1;
  IT.pelle = holder(make.godet(), .44); IT.marteau = holder(make.marteau(), .42); IT.aspirateur = holder(make.aspirateur(), .42); IT.bille = holder(make.bille(), .62); IT.dynamite = holder(make.dynamite(), .42); IT.tornade = holder(make.tornade(), .085); IT.trou = holder(make.trou(), .3); IT.pelle.m.blade.scale.x = 4.6;
}
/** Un coup part. */
export function swing(id) { if (id === 'main') { A.side ^= 1; A[A.side ? 'r' : 'l'] = 0; } else if (id === 'pelle' || id === 'marteau') A[id] = 0; else if (id === 'aspirateur') A.vib = 1; else A.jet = 0; }
/** Point du monde où se trouve la bouche de l'aspirateur, ou la main qui lance. */
export const muzzle = (o = {}, f = 3.1, r = .85, u = -1.15) => { const w = Math.min(1, view.w / view.h * 1.5); o.x = eye.x + eye.fx * f + eye.rx * r * w; o.y = eye.y + eye.fy * f + u; o.z = eye.z + eye.fz * f + eye.rz * r * w; return o; };
const back = t => t < .32 ? smooth(t / .32) : 1 - smooth((t - .32) / .68); // aller sec, retour souple
/** aim : point visé à l'écran, de -1 à 1. rdy : l'objet à lancer est prêt. */
export function updHands(dt, id, down, aim, rdy) {
  second.on = cam.fp > .92 && (G.mode === 'play' || G.mode === 'intro'); if (!second.on || dt <= 0) return; const c = second.cam; if (c.aspect !== view.w / view.h) { c.aspect = view.w / view.h; c.updateProjectionMatrix(); }
  if (id !== next) next = id; if (cur !== next) { up -= dt * 7; if (up <= 0) { up = 0; if (cur) IT[cur].visible = false; cur = next; } } else up = Math.min(1, up + dt * 5); const lift = smooth(up);
  let dy = me.yaw - ly; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); sx = damp(sx, clamp(dy / dt * .035, -.5, .5), 10, dt); sy = damp(sy, clamp((me.pitch - lp) / dt * .035, -.4, .4), 10, dt); ly = me.yaw; lp = me.pitch; ax = damp(ax, down ? aim[0] : 0, 16, dt); ay = damp(ay, down ? aim[1] : 0, 16, dt);
  for (const k of ['r', 'l']) A[k] = Math.min(1, A[k] + dt / .2); A.pelle = Math.min(1, A.pelle + dt / .3); A.marteau = Math.min(1, A.marteau + dt / .38); A.jet = Math.min(1, A.jet + dt / .4); A.vib = damp(A.vib, 0, 8, dt);
  const bx = Math.cos(me.bob) * .09 * me.amp, by = -Math.abs(Math.sin(me.bob)) * .13 * me.amp - me.land * .35 + clamp(me.vy * .006, -.12, .1), Z = 6, H = TV * Z, W = H * c.aspect, port = clamp((1.9 - c.aspect) / 1.3, 0, 1), S = lerp(1, .6, port), X = lerp(Math.min(W * .42, 2.1), W * .5, port), Y = lerp(-H + .62, -H * .4, port) - (1 - lift) * 3.2, tx = ax * W, ty = ay * H, idle = Math.sin(G.t * 1.7) * .03;
  for (const k in IT) { IT[k].visible = false; IT[k].scale.setScalar(S); } IT.gauche.scale.x = -S; const g = IT[cur]; if (!g) return; g.visible = true; g.rotation.order = 'YXZ';
  const arm = (h, s, x, y, z, b, w) => { h.position.set(x, y, z); el.set(x + s * lerp(1.5, .75, port), -H * 1.9, .6); h.lookAt(el); h.rotateX(-b); h.rotateZ(s * w); };
  if (cur === 'main') { const L = IT.gauche; L.visible = true; for (const [h, t, s] of [[g, A.r, 1], [L, A.l, -1]]) { const q = back(t); arm(h, s, lerp(s * X * (down ? .86 : 1), tx + s * .22, q) + bx * s - sx, lerp(Y + (down ? .34 : .16 * port), ty - .1, q) + by + idle * s + sy, -Z + .4 - q * 1.6, .22 - q * .75, .1 - q * .45); } }
  else if (cur === 'pelle') { const t = A.pelle, q = t < .3 ? smooth(t / .3) : 1 - smooth((t - .3) / .7), k = t > .16 && t < .85 ? Math.sin((t - .16) / .69 * Math.PI) : 0; g.position.set(lerp(X * .62, tx, .3 + q * .6) + bx - sx, lerp(Y + .25, ty - .5, q * .75) + k * .55 + by + idle + sy, -Z + .3 - q * 2); g.rotation.set(.62 - q * .5 + k * .55, .3 - q * .2, -.08 * (1 - q)); }
  else if (cur === 'marteau') { const t = A.marteau, a = t < .26 ? lerp(1.15, -.16, (t / .26) ** 1.7) : t < .42 ? -.16 : lerp(-.16, down ? 1.05 : .62, smooth((t - .42) / .58)), q = t < .26 ? t / .26 : 1 - smooth((t - .3) / .7); g.position.set(lerp(X * 1.12, tx + .3, q) + bx - sx, lerp(Y + .1, ty - .75, q * .8) + by + idle + sy, -Z + 1 - q * 1.1); g.rotation.set(0, .16 - q * .1, lerp(-.2, -.04, q)); g.m.arm.position.z = 3; g.m.arm.rotation.x = a; }
  else if (cur === 'aspirateur') { const v = A.vib * .035; g.position.set(lerp(X * .95, tx, .12) + bx - sx + Math.sin(G.t * 71) * v, lerp(Y + .1, ty, .12) + by + idle + sy + Math.cos(G.t * 63) * v, -Z - .5 + Math.sin(G.t * 50) * v); g.rotation.set(1.62 + ay * .3, .34 - ax * .3, 0); g.m.rotation.y = -2.25; }
  else { const t = A.jet, q = t < .35 ? smooth(t / .35) : 0, show = rdy && t >= .35 ? smooth((t - .35) / .65) : t < .35 && rdy ? 1 : 0, h = IT.main; h.visible = true; arm(h, 1, lerp(X * .95, tx + .2, q) + bx - sx, Y + .3 + q * 1.1 + by + idle + sy, -Z + .5 - q * 1.6, .3 - q * .9, 0); g.visible = show > .02; const e = { bille: .85, dynamite: .12, tornade: .1, trou: 1.05 }[cur]; g.position.set(h.position.x - .2 * S, h.position.y + (.5 + e) * S + Math.sin(G.t * 2.4) * .05, h.position.z - .7 * S - q * 2); g.scale.setScalar(Math.max(.01, show * S)); if (cur === 'bille') g.m.roll.rotation.y = G.t * .8; if (cur === 'dynamite') { g.rotation.set(-.12, G.t * .5, .12); g.m.spark.scale.setScalar(1.1 + Math.random() * .9); } }
}
