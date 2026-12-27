// Les neuf outils de Pico, leurs améliorations et les explosions.
import * as THREE from 'three';
import { G, clamp, lerp, damp, rand, pick, emit, on } from './state.js';
import { scene } from './render.js';
import { R, world, byCol, GR, groups, raycast, overlapBall } from './physics.js';
import { spawn, remove, damage, shatter, hitSphere, slice, setGlow, down, list, joints, dropJoint, rope, toLocalOf, toWorld, wakeAround } from './blocks.js';
import { FX, drawCable, glowMap } from './fx.js';
import { SND } from './audio.js';
import { hitstop, slowmo, later, vib, shake, kick } from './juice.js';
import { cam, aim } from './cam.js';
import { pico, setToolMesh, muzzle, mood, part, meshOf } from './pico.js';
import { I } from './input.js';
import { save } from './save.js';

const ST = (n, ...v) => ({ n, v });
export const TOOLS = {
  marteau:  { name: 'Marteau', tip: 'Touche pour frapper. Maintiens pour charger. En l’air : coup plongeant.', gun: 0, st: { power: ST('Puissance', 125, 165, 215, 280, 370), radius: ST('Rayon', .55, .75, .95, 1.2, 1.5), rate: ST('Cadence', .36, .31, .27, .23, .19), dura: ST('Durabilité', 14, 18, 24, 32, 48) }, cost: 1, regen: 3 },
  pelle:    { name: 'Pelle-pioche', tip: 'Retire un seul bloc, sans secousse, et le range dans ton stock.', gun: 0, st: { power: ST('Puissance', 3, 4.5, 6.5, 9, 14), radius: ST('Rayon', 0, 1, 2, 3, 4), rate: ST('Cadence', .42, .35, .29, .23, .17), dura: ST('Durabilité', 16, 22, 30, 40, 60) }, cost: 1, regen: 3 },
  canon:    { name: 'Canon à boulets', tip: 'Tire un boulet là où tu vises. Maintiens pour enchaîner.', gun: 1, st: { power: ST('Puissance', 1.3, 1.7, 2.2, 2.9, 3.8), radius: ST('Calibre', .5, .58, .68, .8, .95), rate: ST('Cadence', .85, .7, .56, .44, .33), dura: ST('Réserve', 6, 8, 10, 13, 18) }, cost: 1, regen: .9 },
  grappin:  { name: 'Grappin', tip: 'Accroche un bloc puis maintiens pour tirer. « Lier » le relie à autre chose.', gun: 1, st: { power: ST('Traction', 1, 1.5, 2.2, 3.2, 4.6), radius: ST('Portée', 18, 22, 26, 31, 38), rate: ST('Vitesse', 1, 1.25, 1.5, 1.8, 2.2), dura: ST('Câbles', 2, 3, 4, 5, 7) }, cost: 0, regen: 1 },
  bombe:    { name: 'Bombe collante', tip: 'Colle partout, explose après 2,5 s. « Détoner » pour ne pas attendre.', gun: 1, st: { power: ST('Puissance', 520, 700, 950, 1300, 1800), radius: ST('Rayon', 3, 3.5, 4, 4.7, 5.6), rate: ST('Cadence', .5, .42, .35, .28, .2), dura: ST('Réserve', 3, 4, 5, 7, 10) }, cost: 1, regen: .45 },
  laser:    { name: 'Laser de découpe', tip: 'Maintiens pour couper net un bloc en deux, même en métal.', gun: 1, st: { power: ST('Puissance', 1, 1.45, 2, 2.8, 4), radius: ST('Perçage', 1, 2, 3, 4, 6), rate: ST('Cadence', 1, 1.2, 1.45, 1.75, 2.2), dura: ST('Batterie', 5, 6.5, 8.5, 11, 16) }, cost: 1, regen: 1.6 },
  boule:    { name: 'Boule de démolition', tip: 'Maintiens pour armer la boule au-dessus de ta cible, relâche pour la lancer.', gun: 1, st: { power: ST('Masse', 1, 1.4, 1.9, 2.6, 3.6), radius: ST('Diamètre', 1.7, 1.95, 2.25, 2.6, 3.1), rate: ST('Cadence', 1, 1.25, 1.5, 1.8, 2.3), dura: ST('Portée', 16, 19, 23, 28, 34) }, cost: 0, regen: 1 },
  gravite:  { name: 'Canon à gravité', tip: 'Maintiens pour aspirer, relâche pour projeter. En visant le sol tout près, Pico pose en douceur.', gun: 1, st: { power: ST('Puissance', 22, 26, 31, 37, 45), radius: ST('Capacité', 2, 3, 5, 7, 10), rate: ST('Aspiration', 1, 1.3, 1.6, 2, 2.6), dura: ST('Masse max', 6, 9, 14, 22, 40) }, cost: 0, regen: 1 },
  dynamite: { name: 'Dynamite en chaîne', tip: 'Pose des charges, puis « Boum » : elles sautent l’une après l’autre.', gun: 1, st: { power: ST('Puissance', 800, 1050, 1400, 1900, 2600), radius: ST('Rayon', 3.8, 4.3, 4.9, 5.7, 6.8), rate: ST('Rythme', .16, .14, .12, .1, .08), dura: ST('Charges', 6, 8, 10, 13, 18) }, cost: 0, regen: 1 },
};
export const ORDER = Object.keys(TOOLS);
export const lvl = (t, s) => (save.upg[t]?.[s] || 0);
export const stat = (t, s) => TOOLS[t].st[s].v[lvl(t, s)];
const COST = [140, 340, 760, 1600];
export const upCost = (t, s) => { const l = lvl(t, s); return l >= 4 ? 0 : Math.round(COST[l] * (1 + ORDER.indexOf(t) * .1) / 10) * 10; };
export const energy = {};
const E0 = t => { if (energy[t] === undefined) energy[t] = stat(t, 'dura'); return energy[t]; };
export const resetTools = () => { for (const t of ORDER) energy[t] = stat(t, 'dura'); bombs.length && clearBombs(); for (const c of cables) c.dead = true; cables.length = 0; hook = null; for (const b of held) b.held = false; held.length = laying.length = 0; if (ball) dropBall(); cd = 0; pico.charge = 0; pico.hold = false; plunge = false; SND.laser(false); beam && (beam.visible = false); };

const V = new THREE.Vector3(), A = {}, MZ = { x: 0, y: 0, z: 0 };
export let cur = 'marteau'; let cd = 0, active = null;
const face = (t = .7) => { pico.aimT = t; pico.aimYaw = Math.atan2(aim.x - pico.x, aim.z - pico.z); };
const use = (t, k = 1) => { if (E0(t) < k) { if (cd <= 0) { SND.whiff(); emit('empty', t); cd = .25; } return false; } energy[t] -= k; return true; };
export function setTool(t) { if (!TOOLS[t]) return; if (active) active.off?.(); cur = t; active = IMPL[t]; pico.gun = TOOLS[t].gun; pico.charge = 0; pico.hold = false; setToolMesh(t); active.on?.(); emit('tool', t); }
export const toolAlt = () => active?.alt?.() || null;

/* ---------- cible au corps à corps ---------- */
function meleeTarget(reach) {
  const ox = pico.x, oy = pico.y, oz = pico.z; if (aim.obj && aim.dist < reach && aim.obj.blk) return { b: aim.obj, x: aim.x, y: aim.y, z: aim.z };
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw); let best = null, bs = 1e9;
  for (const b of overlapBall({ x: ox + fx * 1.25, y: oy, z: oz + fz * 1.25 }, 1.55, GR.BLOCK)) { if (b.fixed) continue; const cx = clamp(ox, b.x - b.w / 2, b.x + b.w / 2), cy = clamp(oy, b.y - b.h / 2, b.y + b.h / 2), cz = clamp(oz, b.z - b.d / 2, b.z + b.d / 2), dx = cx - ox, dz = cz - oz, d = Math.hypot(dx, dz), dot = (dx * fx + dz * fz) / (d || 1), s = d - dot * 1.2 + Math.abs(cy - oy) * .5; if (d < reach && dot > .1 && s < bs) { bs = s; best = { b, x: cx, y: cy, z: cz }; } }
  return best;
}
export function strikeFx(p, k, dens = 1) { hitstop(.045 + k * .075); shake(.38 + k * .34); vib(k > .5 ? 50 : 22); FX.flash(p, .9 + k * 1.6, 0xffe9b8, .1 + k * .06); if (dens > 2) FX.sparks(p, { x: 0, y: .5, z: 0 }, 10 + k * 14); if (k > .4) { FX.ring(p, 1.6 + k * 2, 0xffe2a6); } kick(.16 + k * .5); }

/* ---------- explosions ---------- */
export function explode(p, r, dmg, o = {}) {
  p = { x: p.x, y: p.y, z: p.z }; const k = r / 4; FX.flash(p, r * 1.9, 0xffb35a, .22); FX.flash(p, r * 1.1, 0xffffff, .1); FX.ring(p, r * 1.5, 0xffcf8a, true, .38); FX.light(p, r * 3.2, 0xff8a3c, 2.6); FX.dust(p, 9 + k * 9, { w: r * .7, h: r * .4, d: r * .7, col: 0x6a5e55, a: .6, rise: 1.4 }, 1.5 + k * .7); FX.dust(p, 6, { w: r * .4, h: r * .4, d: r * .4, col: 0xffa040, a: .75, rise: 2.4 }, 1.1 + k * .4); FX.sparks(p, { x: 0, y: .6, z: 0 }, 26, true);
  SND.boom(k, p); shake(.72 + k * .26, p); vib(k > .9 ? [70, 30, 60] : 60); hitstop(.045); kick(.7);
  const n = hitSphere(p, r, dmg, 60 + dmg * .03, null, { up: .45, maxV: 17, tool: o.tool, src: 'explosion' });
  const dx = pico.x - p.x, dy = pico.y - p.y, dz = pico.z - p.z, d = Math.hypot(dx, dy, dz); if (d < r * 1.25 && !pico.frozen && pico.body) { const f = 1 - d / (r * 1.4); pico.launch = true; pico.body.setLinvel({ x: pico.vx + dx / (d || 1) * 11 * f, y: Math.max(pico.vy, 0) + 7 + 8 * f, z: pico.vz + dz / (d || 1) * 11 * f }, true); mood('oh', .8); }
  for (const b of [...bombs]) if (b !== o.self && !b.go && Math.hypot(b.p.x - p.x, b.p.y - p.y, b.p.z - p.z) < r) { b.go = true; later(rand(.08, .2), () => pop(b)); }
  if (n > 14) slowmo(.2, .55); emit('explode', [p, r]); return n;
}
on('projHit', ([p, v, tool]) => { if (tool === 'canon') { hitstop(.035); shake(.34, p); vib(34); FX.flash(p, 1.5 + v * .03, 0xffe9b8, .09); FX.ring(p, 1.7, 0xffe2a6); } else if (tool === 'boule') { hitstop(.05); shake(.5, p); vib(60); kick(.35); FX.flash(p, 3, 0xffe9b8, .1); FX.ring(p, 3, 0xffe2a6); } });
on('boom', b => { const p = { x: b.x, y: b.y, z: b.z }, k = b.boom; later(rand(.05, .15), () => explode(p, 2.6 + k, 420 * k + 100, { tool: null })); });

/* ---------- bombes ---------- */
const bombs = []; const bombGeo = [];
function bombMesh(dyn) { if (dyn) return meshOf(...[-.09, 0, .09].map(x => part(new THREE.CylinderGeometry(.075, .075, .5, 10), 0xe23b2e, x, 0, 0)), part(new THREE.BoxGeometry(.36, .1, .2), 0xf6e7c4, 0, 0, 0)); return meshOf(part(new THREE.SphereGeometry(.24, 16, 12), 0x252a30), part(new THREE.CylinderGeometry(.075, .075, .1, 10), 0xd6a545, 0, .25, 0), part(new THREE.TorusGeometry(.24, .035, 6, 20), 0xff5030)); }
function addBomb(p, b, n, dyn) { const m = bombMesh(dyn), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: dyn ? 0xffc040 : 0xff4020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); s.scale.setScalar(.01); m.add(s); s.position.y = .3; scene.add(m); m.position.set(p.x, p.y, p.z); m.quaternion.setFromUnitVectors(V.set(0, 1, 0), new THREE.Vector3(n?.x || 0, n?.y ?? 1, n?.z || 0)); const o = { m, s, p: { ...p }, b, l: b && !b.fixed ? toLocalOf(b, p) : null, q: b && !b.fixed ? new THREE.Quaternion(b.qx, b.qy, b.qz, b.qw).invert().multiply(m.quaternion) : null, t: 2.5, bt: 0, dyn, vel: null }; bombs.push(o); return o; }
function pop(o) { const i = bombs.indexOf(o); if (i < 0) return; bombs.splice(i, 1); scene.remove(o.m); o.m.geometry.dispose(); o.s.material.dispose(); const t = o.dyn ? 'dynamite' : 'bombe'; explode(o.p, stat(t, 'radius'), stat(t, 'power'), { tool: t, self: o }); if (o.dyn) energy.dynamite = Math.min(stat(t, 'dura'), energy.dynamite + 1); }
function clearBombs() { for (const o of bombs) { scene.remove(o.m); o.m.geometry.dispose(); } bombs.length = 0; }
function updBombs(dt) {
  for (const o of [...bombs]) {
    if (o.b && o.b.dead) { o.b = null; o.vel = { x: 0, y: 0, z: 0 }; }
    if (o.b && o.l) { toWorld(o.b, o.l, o.p); o.m.quaternion.set(o.b.qx, o.b.qy, o.b.qz, o.b.qw).multiply(o.q); }
    if (o.vel) { const v = o.vel; v.y -= 20 * dt; const l = Math.hypot(v.x, v.y, v.z), s = l * dt; if (s > 0) { const d = { x: v.x / l, y: v.y / l, z: v.z / l }, h = raycast(o.p, d, s + .2, GR.TERRAIN | GR.BLOCK, b => !b.debris && !b.pico); if (h) { o.p = { x: h.x + h.nx * .14, y: h.y + h.ny * .14, z: h.z + h.nz * .14 }; o.vel = null; const b = h.obj; o.b = b; o.m.quaternion.setFromUnitVectors(V.set(0, 1, 0), new THREE.Vector3(h.nx, h.ny, h.nz)); o.l = b && !b.fixed ? toLocalOf(b, o.p) : null; if (o.l) o.q = new THREE.Quaternion(b.qx, b.qy, b.qz, b.qw).invert().multiply(o.m.quaternion); SND.stick(o.p); FX.ring(o.p, .8, 0xff7050); vib(12); } else { o.p.x += v.x * dt; o.p.y += v.y * dt; o.p.z += v.z * dt; } } o.m.rotation.x += dt * 9; if (o.p.y < -8) { bombs.splice(bombs.indexOf(o), 1); scene.remove(o.m); continue; } }
    o.m.position.set(o.p.x, o.p.y, o.p.z); if (o.dyn) { o.s.scale.setScalar(.35 + .2 * Math.sin(G.time * 7 + o.p.x * 3)); continue; }
    if (!o.vel || o.t < 1.5) o.t -= dt; const k = 1 - o.t / 2.5; o.bt -= dt; if (o.bt <= 0) { o.bt = lerp(.5, .07, k); SND.beep(o.p, k); o.s.scale.setScalar(1.1 + k); } o.s.scale.setScalar(Math.max(.2, o.s.scale.x - dt * 5)); o.m.scale.setScalar(1 + k * k * .25 * (Math.sin(G.time * 40) * .5 + .5)); if (o.t <= 0) pop(o);
  }
}
/** Vitesse initiale pour toucher « to » avec une vitesse v. */
function ballistic(from, to, v, g = 20) { const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dz) || .01, v2 = v * v, disc = v2 * v2 - g * (g * d * d + 2 * dy * v2); const a = disc > 0 ? Math.atan((v2 - Math.sqrt(disc)) / (g * d)) : .75; const c = Math.cos(a) * v; return { x: dx / d * c, y: Math.sin(a) * v, z: dz / d * c }; }

/* ---------- câbles du grappin ---------- */
let hook = null; const cables = [];
const endPos = (e, o) => e.b && !e.b.dead ? toWorld(e.b, e.l, o) : Object.assign(o, e.p);
function pull(e, dx, dy, dz, F, dt, vmax) { const b = e.b; if (!b || b.dead || b.fixed) return; const v = b.body.linvel(), al = v.x * dx + v.y * dy + v.z * dz; if (al > vmax) return; const J = Math.min(F * dt, b.mass * (vmax - al)); b.body.applyImpulseAtPoint({ x: dx * J, y: dy * J, z: dz * J }, endPos(e, {}), true); }
const c1 = {}, c2 = {};
function updCables(dt) {
  if (hook) {
    if (hook.fly) { hook.t += dt * stat('grappin', 'rate') * 5.5; const k = Math.min(hook.t, 1); const m = muzzle(MZ); c1.x = lerp(m.x, hook.p.x, k); c1.y = lerp(m.y, hook.p.y, k); c1.z = lerp(m.z, hook.p.z, k); drawCable(m, c1, .06, 0xd8b26a, (1 - k) * .3, 6); if (k >= 1) { hook.fly = false; if (hook.miss) hook = null; else { SND.hook(hook.p); FX.sparks(hook.p, null, 6); vib(18); if (hook.ring) { pico.zip = { x: hook.p.x, y: hook.p.y + .3, z: hook.p.z }; SND.winch(); } } } }
    else if (hook.b?.dead) { hook = null; }
    else { const m = muzzle(MZ); endPos(hook, c1); const dx = m.x - c1.x, dy = m.y + .3 - c1.y, dz = m.z - c1.z, l = Math.hypot(dx, dy, dz) || 1; if (l > stat('grappin', 'radius') * 1.5) { hook = null; return; } drawCable(m, c1, .07, 0xd8b26a, pico.hold || hook.ring ? .02 : .35, 6); if (hook.ring) { if (!pico.zip) hook = null; } else if (I.act && !hook.first) { hook.pull = (hook.pull || 0) + dt; pull(hook, dx / l, dy / l + .15, dz / l, 520 * stat('grappin', 'power') * Math.min(1, .4 + hook.pull), dt, 9 + 3 * stat('grappin', 'rate')); if ((hook.snd = (hook.snd || 0) - dt) <= 0) { hook.snd = .13; SND.winch(); vib(8); } if (l < 1.6) hook = null; } else hook.pull = 0; }
  }
  for (let i = 0; i < cables.length; i++) { const c = cables[i]; c.t += dt; const da = c.a.b?.dead, db = c.b.b?.dead; endPos(c.a, c1); endPos(c.b, c2); const dx = c2.x - c1.x, dy = c2.y - c1.y, dz = c2.z - c1.z, l = Math.hypot(dx, dy, dz) || 1; if (da || db || c.t > 7 || l < 1.1) { cables.splice(i--, 1); FX.sparks(c1, null, 4); continue; } const F = 700 * stat('grappin', 'power') * Math.min(1, c.t * 1.6), vm = 7 + 4 * stat('grappin', 'rate'); pull(c.a, dx / l, dy / l, dz / l, F, dt, vm); pull(c.b, -dx / l, -dy / l, -dz / l, F, dt, vm); drawCable(c1, c2, .08, 0xffc25a, .02, 3); if ((c.snd = (c.snd || 0) - dt) <= 0) { c.snd = .2; SND.winch(); } }
}

/* ---------- gravité ---------- */
const held = [], laying = []; let layRing = null; const LQ = new THREE.Quaternion(), LI = new THREE.Quaternion();
const mkRing = () => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, .06, 6, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xc9a8ff, transparent: true, opacity: .9 })); scene.add(m); return m; };
function updLaying(dt) { for (let i = laying.length - 1; i >= 0; i--) { const o = laying[i], b = o.b; o.t += dt; if (b.dead || o.t > .9) { b.held = false; laying.splice(i, 1); continue; } const dx = o.x - b.x, dy = o.y - b.y, dz = o.z - b.z, l = Math.hypot(dx, dy, dz); if (l < .12) { b.held = false; b.body.setLinvel({ x: 0, y: -.5, z: 0 }, true); laying.splice(i, 1); continue; } const k = Math.min(11, 15 / l); b.body.setLinvel({ x: dx * k, y: dy * k, z: dz * k }, true); b.body.setAngvel({ x: 0, y: 0, z: 0 }, true); LQ.set(b.qx, b.qy, b.qz, b.qw).slerp(LI, 1 - Math.exp(-14 * dt)); b.body.setRotation({ x: LQ.x, y: LQ.y, z: LQ.z, w: LQ.w }, true); } }
/* ---------- boule ---------- */
let ball = null, drone = null;
function dropBall() { if (!ball) return; if (!ball.b.dead) remove(ball.b); ball = null; if (drone) drone.visible = false; }
function makeDrone() { drone = meshOf(part(new THREE.BoxGeometry(1.1, .35, 1.1), 0xffc52e), part(new THREE.BoxGeometry(1.14, .1, 1.14), 0x2c3e4a, 0, -.1), part(new THREE.CylinderGeometry(.22, .3, .3, 12), 0x2c3e4a, 0, -.3), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [part(new THREE.BoxGeometry(.7, .08, .1), 0x2c3e4a, a * .6, .1, b * .6, 0, -a * b * .785, 0), part(new THREE.CylinderGeometry(.42, .42, .03, 14), 0xdfe7ea, a * .85, .2, b * .85)])); scene.add(drone); }
/* ---------- laser ---------- */
let beam = null, bDot = null;
function makeBeam() { const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); g.translate(0, .5, 0); g.rotateX(Math.PI / 2); beam = new THREE.Group(); for (const [r, c, o] of [[.018, 0xffffff, 1], [.055, 0xff5a2a, .7], [.13, 0xff3a10, .22]]) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.userData.r = r; beam.add(m); } bDot = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: 0xff7a3a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); beam.add(bDot); scene.add(beam); beam.visible = false; }

let plunge = false; const fly = [];
export function flyIn(b) { // le bloc extrait file dans le sac de Pico
  const m = new THREE.Mesh(flyIn.g ||= new THREE.BoxGeometry(1, 1, 1), flyIn.m ||= new THREE.MeshStandardMaterial({ roughness: .6 })); m.material = flyIn.m.clone(); m.material.color.setRGB(b.r, b.g, b.b); m.scale.set(b.w, b.h, b.d); m.position.set(b.x, b.y, b.z); m.quaternion.set(b.qx, b.qy, b.qz, b.qw); scene.add(m); fly.push({ m, t: 0, s: [b.x, b.y, b.z], k: [b.w, b.h, b.d] });
}
const strikeAt = () => .085;
const IMPL = {
  marteau: {
    down() { if (cd > 0) { this.q = 1; return; } if (!pico.ground && pico.gd > 1.7 && !pico.zip) { plunge = true; pico.body.setLinvel({ x: pico.vx * .4, y: -19, z: pico.vz * .4 }, true); pico.charge = 1; SND.swing(1); return; } this.hit(0); },
    hit(k) {
      if (!use('marteau', k > .3 ? 2 : 1)) return; const rt = stat('marteau', 'rate'); cd = rt + k * .12; pico.swing = 1; pico.swingDur = Math.max(.2, rt * .8); pico.heavy = k; pico.charge = 0; const t = meleeTarget(3.1 + stat('marteau', 'radius') * .4); if (t) { pico.aimT = .4; pico.aimYaw = Math.atan2(t.x - pico.x, t.z - pico.z); const d = Math.hypot(t.x - pico.x, t.z - pico.z); if (d > 1.15) { const f = Math.min(9, (d - .9) * 7) / d; pico.body.setLinvel({ x: (t.x - pico.x) * f, y: pico.vy, z: (t.z - pico.z) * f }, true); } } else face(.4); SND.swing(k);
      later(strikeAt(), () => {
        const u = t && !t.b.dead ? t : meleeTarget(3.3), fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), p = u ? { x: u.x, y: u.y, z: u.z } : { x: pico.x + fx * 1.3, y: pico.y - .7, z: pico.z + fz * 1.3 }; const l = Math.hypot(p.x - pico.x, p.z - pico.z) || 1, dir = { x: u ? (p.x - pico.x) / l * .9 : fx, y: .22 + k * .15, z: u ? (p.z - pico.z) / l * .9 : fz };
        const n = hitSphere(p, stat('marteau', 'radius') * (1 + k * 1.1), stat('marteau', 'power') * (1 + k * 2.4), 13 + k * 26 + stat('marteau', 'power') * .03, dir, { tool: 'marteau', main: u?.b, maxV: 9 + k * 8 }); emit('used', 'marteau');
        if (n) { const de = u?.b?.mat.dens || 1; strikeFx(p, k, de); SND.hammer(k, de, p); if (k > .5) FX.dust(p, 6, { w: 1, h: .3, d: 1, col: 0xd8cdb8, a: .45 }, .9); } else if (pico.gd < 1.4) { SND.hammer(k * .6, 1, p); shake(.1 + k * .25); FX.dust(p, 2 + k * 5, { col: 0xd8cdb8, a: .35 }, .6); if (k > .4) FX.ring(p, 2, 0xffe2a6); } else SND.whiff();
      });
    },
    hold(dt) { if (plunge) return; if (this.q && cd <= 0) { this.q = 0; this.hit(0); return; } if (cd <= 0) { const o = pico.charge || 0; pico.charge = Math.min(1, o + dt / .62); if (o < 1 && pico.charge >= 1) { SND.beep(pico, 0); vib(14); FX.ring(pico, 1, 0xffd77a); } } },
    up() { if (this.q && cd > 0) { later(cd, () => { if (cur === 'marteau' && !I.act) this.hit(0); }); } this.q = 0; if (pico.charge > .25 && !plunge) this.hit(pico.charge); else if (!plunge) pico.charge = 0; },
    upd() { if (plunge) { pico.speedK = .3; if (pico.ground || pico.gd < 1.1) { plunge = false; pico.speedK = 1; pico.charge = 0; const p = { x: pico.x, y: pico.y - .8, z: pico.z }; energy.marteau = Math.max(0, energy.marteau - 2); hitSphere(p, 2.3 + stat('marteau', 'radius') * .8, stat('marteau', 'power') * 1.5, 34, null, { tool: 'marteau', up: .8, maxV: 12 }); emit('used', 'marteau'); strikeFx(p, 1, 1); SND.hammer(1, 1, p); FX.ring(p, 3.6, 0xffe2a6, true, .45); FX.dust(p, 12, { w: 2.4, h: .2, d: 2.4, col: 0xd8cdb8, a: .5 }, 1); pico.swing = .6; } } },
    off() { plunge = false; pico.speedK = 1; },
  },
  pelle: {
    down() { this.dig(); }, hold() { if (cd <= 0) this.dig(); },
    dig() {
      if (cd > 0) return; const t = meleeTarget(4.4); cd = stat('pelle', 'rate'); pico.swing = 1; pico.swingDur = .24; pico.heavy = 0; if (!t || !t.b) { face(.3); SND.whiff(); return; } pico.aimT = .4; pico.aimYaw = Math.atan2(t.x - pico.x, t.z - pico.z); if (!use('pelle')) return; SND.swing(0); emit('used', 'pelle');
      later(.07, () => { const b = t.b; if (b.dead) return; if (b.fixed) { SND.impact(b.mat.snd, .5, t); FX.sparks(t, null, 5); return; } if (b.vol <= stat('pelle', 'power') && b.mat.hp < 1500 && !b.noDig) { const more = []; let k = stat('pelle', 'radius'); if (k) for (const o of overlapBall(b, 1.3 + k * .15, GR.BLOCK)) if (o !== b && k > 0 && !o.fixed && o.mat === b.mat && o.vol <= stat('pelle', 'power') && !o.noDig && Math.abs(o.y - b.y) < .3) { more.push(o); k--; } for (const o of [b, ...more]) { flyIn(o); FX.dust(o, 2, o, .5); o.soft = true; const inf = { src: 'pelle', soft: true, tool: 'pelle' }; if (o.st && !o.st.t0) { o.st.t0 = G.time; emit('structHit', o.st); } o.st?.tools.add('pelle'); emit('toolHit', ['pelle', o]); remove(o); down(o); emit('break', [o, inf]); emit('extract', o); if (o.onBreak) o.onBreak(inf); } SND.extract(b); shake(.08); vib(12); hitstop(.02); } else { hitSphere(t, .3, 70 * stat('pelle', 'power') / 3, 3, null, { tool: 'pelle', main: b, maxV: 1 }); SND.impact(b.mat.snd, .7, t); FX.sparks(t, null, 7); shake(.12); emit('tooBig', b); } });
    },
  },
  canon: {
    down() { this.fire(); }, hold() { if (cd <= 0) this.fire(); face(.5); },
    fire() { if (cd > 0 || !use('canon')) return; cd = stat('canon', 'rate'); face(); const m = muzzle({}), r = stat('canon', 'radius'), sp = 34; m.x += aim.dx * .9; m.y += aim.dy * .9 + .1; m.z += aim.dz * .9; const v = ballistic(m, aim, sp); emit('used', 'canon'); const b = spawn({ m: 'metal', s: 'ball', x: m.x, y: m.y, z: m.z, w: r, h: r, d: r, c: 0x23282e, v, ccd: true, proj: 1, ttl: 5, mk: 11 / (.52 * r ** 3 * 2.8) * .9 * Math.sqrt(stat('canon', 'power')), rest: .2 }); if (b) { b.power = stat('canon', 'power') * 1.15; b.plough = .84; b.tool = 'canon'; } FX.flash(m, 1.5, 0xffb35a, .09); FX.dust(m, 5, { w: .2, h: .2, d: .2, col: 0xe8e0d2, a: .5 }, .8, { x: v.x * .08, y: 1, z: v.z * .08 }); FX.light(m, 6, 0xff9a4a, 1.2); SND.cannon(m); shake(.36); kick(.4); vib(30); pico.recoil = 1; if (pico.ground) pico.body.applyImpulse({ x: -v.x * .12, y: 0, z: -v.z * .12 }, true); },
  },
  bombe: {
    down() { if (cd > 0 || !use('bombe')) return; cd = stat('bombe', 'rate'); face(); const m = muzzle({}); const o = addBomb(m, null, null, false); o.vel = ballistic(m, aim, clamp(aim.dist * 1.5, 13, 26)); pico.swing = .7; pico.heavy = 0; SND.throw_(); emit('used', 'bombe'); },
    alt() { return bombs.some(b => !b.dyn && !b.vel) ? { n: 'Détoner', f: () => { let i = 0; for (const b of bombs) if (!b.dyn && !b.go) { b.go = true; later(i++ * .09, () => pop(b)); } } } : null; },
  },
  dynamite: {
    down() { if (cd > 0) return; if (aim.dist > 26 || !aim.hit) { SND.bad(); return; } if (!use('dynamite')) return; cd = .16; face(); const m = muzzle({}), o = addBomb(m, null, null, true); o.vel = ballistic(m, aim, clamp(aim.dist * 1.7, 14, 30)); pico.swing = .7; pico.heavy = 0; SND.throw_(); emit('used', 'dynamite'); }, hold() { if (cd <= -.12) this.down(); },
    alt() { return bombs.some(b => b.dyn) ? { n: 'Boum', hot: 1, f: () => { let i = 0; const L = bombs.filter(b => b.dyn && !b.go); if (L.length > 3) later(.3, () => slowmo(.3, .8)); mood('joie', 2); for (const b of L) { b.go = true; later(i++ * stat('dynamite', 'rate'), () => pop(b)); } } } : null; },
    off() {},
  },
  grappin: {
    down() { if (hook && !hook.fly) { hook.first = false; pico.hold = true; return; } if (hook || cd > 0) return; cd = .2; face(); const rg = stat('grappin', 'radius'), ok = aim.hit && aim.dist < rg, b = ok ? aim.obj : null, ring = b?.ring; hook = { fly: true, t: 0, p: ok ? { x: ring ? b.x : aim.x, y: ring ? b.y : aim.y, z: ring ? b.z : aim.z } : { x: pico.x + aim.dx * rg, y: pico.y + aim.dy * rg, z: pico.z + aim.dz * rg }, b: ok && !b.fixed ? b : null, miss: !ok || b.fixed && !ring, ring, first: true }; if (hook.b) hook.l = toLocalOf(hook.b, hook.p); hook.fix = ok && b.fixed; SND.throw_(); pico.recoil = .5; emit('used', 'grappin'); if (hook.b) emit('toolHit', ['grappin', hook.b]); },
    hold() { pico.hold = true; face(.3); if (hook && hook.first && !hook.fly) hook.first = false; }, up() { pico.hold = false; if (hook) hook.first = false; },
    alt() { if (!hook || hook.fly || hook.ring) return null; const o = aim.obj, ok = aim.hit && o && o !== hook.b && aim.dist < stat('grappin', 'radius') * 1.3 && cables.length < stat('grappin', 'dura'); return ok ? { n: 'Lier', f: () => { const p = { x: aim.x, y: aim.y, z: aim.z }, e = { p, b: o.fixed ? null : o, l: o.fixed ? null : toLocalOf(o, p) }; cables.push({ a: hook, b: e, t: 0 }); hook = null; SND.hook(p); vib(20); if (!o.fixed) emit('toolHit', ['grappin', o]); } } : { n: 'Lâcher', f: () => { hook = null; SND.stick(pico); } }; }, off() { hook = null; pico.hold = false; },
  },
  gravite: {
    down() { pico.hold = true; SND.suck(true); }, hold(dt) {
      face(.4); this.t = (this.t || 0) - dt; if (this.t <= 0) { this.t = .28; SND.suck(true); } const cap = stat('gravite', 'radius'), mm = stat('gravite', 'dura'), rt = stat('gravite', 'rate');
      if (held.length < cap && (this.g = (this.g || 0) - dt * rt) <= 0) { let best = null, bs = 1e9; const a = aim.dist < 15 ? aim : { x: pico.x + aim.dx * 7, y: pico.y + aim.dy * 7, z: pico.z + aim.dz * 7 }; for (const b of overlapBall(a, 2.6, GR.BLOCK | GR.DEBRIS)) { if (b.fixed || b.kin || b.mass > mm || held.includes(b) || b.proj || b.noGrab) continue; const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) + (b === aim.obj ? -9 : 0) + (b.debris ? 1.5 : 0); if (d < bs) { bs = d; best = b; } } if (best) { this.g = .13; held.push(best); best.held = true; best.body.wakeUp(); best.ttl = best.ttl ? 9 : 0; if (best.joints) for (const j of [...best.joints]) if (j.glue || j.rope) dropJoint(j); FX.ring(best, 1, 0xb58cff, false); SND.stick(best); vib(10); emit('used', 'gravite'); emit('toolHit', ['gravite', best]); if (best.st && !best.st.t0) best.st.t0 = G.time; wakeAround(best); } else if (aim.obj && !aim.obj.fixed && aim.obj.mass > mm && aim.dist < 14) { this.g = .8; emit('tooHeavy', aim.obj); } else this.g = .1; }
    },
    upd(dt) { const n = held.length; layRing ||= mkRing(); layRing.visible = n > 0 && this.soft(); if (layRing.visible) { layRing.position.set(aim.x, aim.y + .07, aim.z); layRing.scale.setScalar(.8 + Math.sin(G.time * 6) * .05); } for (let i = 0; i < n; i++) { const b = held[i]; if (b.dead) { held.splice(i, 1); return; } const a = G.time * 2.4 + i * 6.283 / n, r = n > 1 ? .75 + n * .1 : 0, ds = 3 + Math.max(b.w, b.d, b.h) * .4, rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw), tx = pico.x + aim.dx * ds + rx * Math.cos(a) * r, ty = pico.y + .75 + aim.dy * ds + Math.sin(a) * r, tz = pico.z + aim.dz * ds + rz * Math.cos(a) * r, k = 9 * stat('gravite', 'rate'), dx = tx - b.x, dy = Math.max(ty, .3) - b.y, dz = tz - b.z, l = Math.hypot(dx, dy, dz), m = Math.min(1, 20 / (l * k + .01)); b.body.setLinvel({ x: dx * k * m, y: dy * k * m + .3, z: dz * k * m }, true); b.body.setAngvel({ x: 1.2, y: 2, z: .7 }, true); setGlow(b, 2, .9); if (Math.random() < .2) drawCable(muzzle(MZ), b, .03, 0xb58cff, rand(-.4, .4), 5); } },
    // Viser le sol tout près = poser en douceur ; viser ailleurs = projeter.
    soft: () => aim.hit && aim.dist < 7.5 && aim.ny > .7,
    lay() { let y = aim.y; for (const b of held) { if (b.dead) continue; setGlow(b, 0, 0); laying.push({ b, x: aim.x, y: y + b.h / 2 + .06, z: aim.z, t: 0 }); y += b.h + .1; } held.length = 0; pico.hold = false; SND.throw_(); vib(18); },
    up() { pico.hold = false; if (!held.length) return; if (this.soft()) { this.lay(); return; } const v = stat('gravite', 'power'); for (const b of held) { if (b.dead) continue; b.held = false; const l = Math.hypot(aim.x - b.x, aim.y - b.y, aim.z - b.z) || 1, sp = v * clamp(1.15 - b.mass * .02, .55, 1.1); b.body.setLinvel({ x: (aim.x - b.x) / l * sp, y: (aim.y - b.y) / l * sp + l / sp * 10, z: (aim.z - b.z) / l * sp }, true); b.power = 2.2; later(1.2, () => { b.power = 0; }); b.body.enableCcd(true); setGlow(b, 0, 0); } held.length = 0; SND.fling(pico); shake(.35); kick(.5); vib(40); pico.recoil = 1.2; const m = muzzle(MZ); FX.ring(m, 1.6, 0xc9a8ff, false); FX.flash(m, 1.6, 0xb58cff, .12); },
    off() { for (const b of held) { b.held = false; setGlow(b, 0, 0); } held.length = 0; pico.hold = false; if (layRing) layRing.visible = false; },
  },
  laser: {
    down() { this.h = 0; }, hold(dt) {
      face(.4); if (energy.laser < .08) { this.stop(); if (cd <= 0) { emit('empty', 'laser'); SND.whiff(); cd = .5; } return; } energy.laser = Math.max(0, energy.laser - dt * 1.6 / Math.sqrt(stat('laser', 'rate'))); pico.hold = true; if (!beam) makeBeam(); beam.visible = true; SND.laser(true); emit('used', 'laser'); const m = muzzle(MZ), l = Math.hypot(aim.x - m.x, aim.y - m.y, aim.z - m.z); beam.position.set(m.x, m.y, m.z); beam.lookAt(aim.x, aim.y, aim.z); for (const c of beam.children) if (c.userData.r) c.scale.set(c.userData.r * rand(.8, 1.25), c.userData.r * rand(.8, 1.25), l); bDot.position.set(0, 0, l - .05); bDot.scale.setScalar(rand(.7, 1.1)); FX.light(aim, 4, 0xff5a2a, .5); if (Math.random() < .6) FX.sparks(aim, { x: aim.nx, y: aim.ny, z: aim.nz }, 1, true); shake(.02);
      const b = aim.obj; if (b && !b.fixed && !b.dead) { b.lh = (b.lh || 0) + dt * stat('laser', 'power') * stat('laser', 'rate') / (.2 + Math.min(.5, b.mat.hp / 5200)); emit('toolHit', ['laser', b]); setGlow(b, 0, Math.min(.9, b.lh * .8)); if (b.lh >= 1) this.cut(b); }
    },
    cut(b) { const n = stat('laser', 'radius'), L = [b]; if (n > 1) for (let i = 1, o = { x: aim.x, y: aim.y, z: aim.z }; i < n; i++) { const h = raycast(o, V.set(aim.dx, aim.dy, aim.dz), 9, GR.BLOCK, k => !L.includes(k) && !k.debris && !k.fixed); if (!h) break; h.obj.cp = { x: h.x, y: h.y, z: h.z }; L.push(h.obj); } let any = 0; for (const k of L) { if (k.dead) continue; if (k.boom) { damage(k, 1e9, { tool: 'laser' }); any = 1; continue; } if (k.st && !k.st.t0) { k.st.t0 = G.time; } const r = slice(k, k.cp || aim); k.cp = null; if (r) { any = 1; r.forEach(q => q.body.wakeUp()); FX.sparks(k, null, 16, true); } else { damage(k, 1e9, { tool: 'laser', src: 'laser' }); any = 1; } } if (any) { SND.cut(aim); shake(.14); vib(20); hitstop(.03); FX.flash(aim, 1.4, 0xff8a4a, .12); } },
    stop() { if (beam) beam.visible = false; SND.laser(false); pico.hold = false; }, up() { this.stop(); }, off() { this.stop(); },
  },
  boule: {
    down() { if (cd > 0) return; const rg = stat('boule', 'dura'); if (!aim.hit || aim.dist > rg + 4) { SND.bad(); emit('far'); cd = .3; return; } const d = stat('boule', 'radius'), T = { x: aim.x, y: Math.max(aim.y, d * .55 + .1), z: aim.z }, L = 8.5; if (!drone) makeDrone(); drone.visible = true; const an = { x: T.x, y: T.y + L, z: T.z }; const f = Math.hypot(aim.dx, aim.dz) || 1; if (!ball || ball.b.dead) { const b = spawn({ m: 'metal', s: 'ball', x: pico.x, y: pico.y + 7, z: pico.z, w: d, h: d, d, c: 0x2b3036, proj: 2, mk: 46 * stat('boule', 'power') / (.52 * d ** 3 * 2.8), ccd: true, damp: .05 }); if (!b) return; b.power = 1.3 * stat('boule', 'power') ** .5; b.plough = .93; b.tool = 'boule'; ball = { b, an: { ...an } }; } ball.T = T; ball.to = an; ball.L = L; ball.dir = { x: aim.dx / f, z: aim.dz / f }; ball.st = 'arm'; ball.k = 0; ball.life = 8; pico.hold = true; SND.winch(); emit('used', 'boule'); },
    hold(dt) { face(.4); if (ball && ball.st === 'arm') { const o = ball.k; ball.k = Math.min(1, ball.k + dt * 1.5 * stat('boule', 'rate')); if (o < 1 && ball.k >= 1) { SND.stick(pico); vib(14); } this.w = (this.w || 0) - dt; if (this.w <= 0 && ball.k < 1) { this.w = .12; SND.winch(); } } },
    up() { pico.hold = false; if (ball && ball.st === 'arm') { ball.st = ball.k > .35 ? 'swing' : 'wait'; if (ball.st === 'wait') return; cd = .35 / stat('boule', 'rate'); SND.swing(1); } },
    upd(dt) {
      if (!ball) return; const { b, an, to, L, dir } = ball; if (b.dead) { ball = null; drone.visible = false; return; } const k = 1 - Math.exp(-7 * dt); an.x += (to.x - an.x) * k; an.y += (to.y - an.y) * k; an.z += (to.z - an.z) * k; if (ball.st === 'wait') { ball.k += dt * 1.8 * stat('boule', 'rate'); if (ball.k >= .8) { ball.st = 'swing'; SND.swing(1); } }
      if (ball.st !== 'swing') { const a = 1.32 * Math.min(1, ball.k * 1.15), tx = an.x - dir.x * Math.sin(a) * L, ty = an.y - Math.cos(a) * L, tz = an.z - dir.z * Math.sin(a) * L, g = 9; let dx = (tx - b.x) * g, dy = (ty - b.y) * g, dz = (tz - b.z) * g; const l = Math.hypot(dx, dy, dz), m = Math.min(1, 34 / (l || 1)); b.body.setLinvel({ x: dx * m, y: dy * m, z: dz * m }, true); ball.s0 = false; b.col.setSensor(true); }
      else { if (!ball.s0) { ball.s0 = true; b.col.setSensor(false); const v = 6 + 6 * ball.k; b.body.setLinvel({ x: dir.x * v * .3, y: -v, z: dir.z * v * .3 }, true); } const dx = b.x - an.x, dy = b.y - an.y, dz = b.z - an.z, l = Math.hypot(dx, dy, dz) || 1; if (l > L) { const nx = dx / l, ny = dy / l, nz = dz / l, v = b.body.linvel(), r = v.x * nx + v.y * ny + v.z * nz, c = Math.max(0, r) + (l - L) * 9; b.body.setLinvel({ x: v.x - nx * c, y: v.y - ny * c, z: v.z - nz * c }, true); } ball.life -= dt; if (ball.life <= 0) dropBall(); }
      if (ball) { drone.position.set(an.x, an.y + .5, an.z); drone.rotation.y += dt * 2; drone.rotation.z = Math.sin(G.time * 3) * .05; drawCable({ x: an.x, y: an.y + .2, z: an.z }, b, .13, 0x4a545e, 0, 7); }
    },
    off() { dropBall(); pico.hold = false; },
  },
};
export function forceBall() { return ball; }
let hl = null;
export function updateTools(dt, rdt, enabled) {
  cd -= dt; for (const t of ORDER) { const c = stat(t, 'dura'); if (energy[t] === undefined) energy[t] = c; if (t !== 'dynamite' && energy[t] < c && !(t === cur && I.act && t === 'laser')) energy[t] = Math.min(c, energy[t] + dt * TOOLS[t].regen * (1 + lvl(t, 'dura') * .35) * (t === 'laser' ? 1.3 : 1)); }
  if (enabled) { if (I.actP) active.down?.(); else if (I.act) active.hold?.(dt); if (I.actR) active.up?.(); if (I.altP) { const a = toolAlt(); if (a) a.f(); } } else if (I.actR) active?.up?.();
  active?.upd?.(dt); updLaying(dt); updBombs(dt); updCables(dt);
  for (let i = 0; i < fly.length; i++) { const f = fly[i]; f.t += rdt * 3.4; const k = f.t; if (k >= 1) { scene.remove(f.m); f.m.material.dispose(); fly.splice(i--, 1); continue; } const e = k * k, s = (1 - e) * (1 + Math.sin(k * 3.14) * .25); f.m.position.set(lerp(f.s[0], pico.x, e), lerp(f.s[1], pico.y + .3, e) + Math.sin(k * 3.14) * 1.4, lerp(f.s[2], pico.z, e)); f.m.scale.set(f.k[0] * s, f.k[1] * s, f.k[2] * s); f.m.rotation.y += rdt * 9; }
  // surbrillance de la cible des outils de précision
  const near = cur === 'marteau' ? 3.4 : cur === 'pelle' ? 4.4 : cur === 'laser' || cur === 'grappin' || cur === 'gravite' ? 22 : 0; let t = enabled && near ? (near < 5 ? meleeTarget(near)?.b : aim.dist < near ? aim.obj : null) : null; if (t && (t.fixed && !t.ring || t.heat || held.includes(t))) t = null; if (hl && hl !== t) { if (!hl.dead && !held.includes(hl) && !hl.heat) setGlow(hl, hl.g0 ? 3 : 0, hl.g0 || 0); if (hl.lh) hl.lh = 0; } hl = t; if (t && !(cur === 'laser' && t.lh)) setGlow(t, 1, .8);
}
export const heldCount = () => held.length, bombCount = () => bombs.length;
