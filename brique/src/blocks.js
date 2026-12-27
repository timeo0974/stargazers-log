// Blocs : corps rigides + rendu instancié, dégâts, rupture par matériau, structures suivies, soudures, cordes.
import * as THREE from 'three';
import { G, rand, irand, pick, clamp, emit } from './state.js';
import { MATS } from './mats.js';
import { scene, blockMaterial, Q } from './render.js';
import { R, world, byCol, GR, groups, overlap, overlapBall, setContactHandler, raycast } from './physics.js';
import { FX } from './fx.js';
import { SND } from './audio.js';

const M4 = new THREE.Matrix4(), P = new THREE.Vector3(), QQ = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Color(), V = new THREE.Vector3();
export const list = new Set();
export let nDebris = 0;
export const structs = new Map();
export const joints = new Set();
export const ropes = new Set();
let uid = 1;

/* ---------- lots instanciés compacts ---------- */
class Pool {
  constructor(geo, mat, cap, shadow = true) {
    this.cap = cap; this.items = []; geo = geo.clone();
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.info.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aInfo', this.info);
    this.mesh = new THREE.InstancedMesh(geo, mat, cap); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  add(b) { const i = this.items.length; if (i >= this.cap) return false; this.items.push(b); b.pi = i; b.pool = this; this.mesh.count = i + 1; this.col(b); this.inf(b); this.mat(b); return true; }
  del(b) { const i = b.pi, L = this.items.pop(); this.mesh.count = this.items.length; if (L !== b) { this.items[i] = L; L.pi = i; this.col(L); this.inf(L); this.mat(L); } b.pool = null; }
  mat(b) { P.set(b.x, b.y, b.z); QQ.set(b.qx, b.qy, b.qz, b.qw); const k = b.sc; S.set(b.w * k, b.h * k, b.d * k); M4.compose(P, QQ, S); M4.toArray(this.mesh.instanceMatrix.array, b.pi * 16); this.mesh.instanceMatrix.needsUpdate = true; }
  col(b) { this.mesh.instanceColor.array.set([b.r, b.g, b.b], b.pi * 3); this.mesh.instanceColor.needsUpdate = true; }
  inf(b) { this.info.array.set([b.mat.id, 1 - clamp(b.hp / b.hp0, 0, 1), b.seed + (b.glued ? 1 : 0), b.glow], b.pi * 4); this.info.needsUpdate = true; }
}
let pools;
function wedgeGeo() { // rampe : monte vers -z
  const g = new THREE.BufferGeometry(), v = [], p = (a, b, c) => v.push(...a, ...b, ...c);
  const A = [-.5, -.5, .5], B = [.5, -.5, .5], CC = [.5, -.5, -.5], D = [-.5, -.5, -.5], E = [-.5, .5, -.5], F = [.5, .5, -.5];
  p(A, B, F); p(A, F, E); p(CC, D, E); p(CC, E, F); p(B, CC, F); p(D, A, E); p(A, D, CC); p(A, CC, B);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
}
function rockGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed(), a = g.attributes.position, h = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5; return s - Math.floor(s); };
  for (let i = 0; i < a.count; i++) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); const k = 1 - .24 * h(x, y, z), l = Math.hypot(x, y, z) || 1, s = l > .6 ? .82 : 1; a.setXYZ(i, x * k * s * 1.1, y * k * s * 1.1, z * k * s * 1.1); }
  g.computeVertexNormals(); return g;
}
export function initBlocks() {
  const m = blockMaterial(), gl = blockMaterial({ glass: true }), rd = blockMaterial({ round: true });
  pools = {
    box: new Pool(new THREE.BoxGeometry(1, 1, 1), m, 1300), glass: new Pool(new THREE.BoxGeometry(1, 1, 1), gl, 300, false),
    cyl: new Pool(new THREE.CylinderGeometry(.5, .5, 1, 18), rd, 200), wedge: new Pool(wedgeGeo(), m, 80),
    rock: new Pool(rockGeo(), m, 260), ball: new Pool(new THREE.SphereGeometry(.5, 20, 14), rd, 60),
  };
  pools.glass.mesh.renderOrder = 2; setContactHandler(contact);
}

/* ---------- création / suppression ---------- */
const BL = groups(GR.BLOCK, GR.TERRAIN | GR.BLOCK | GR.DEBRIS | GR.PICO | GR.PROJ | GR.CORE);
const TE = groups(GR.TERRAIN, 0xffff);
export function spawn(s) {
  const mat = MATS[s.m], shape = s.s || 'box', b = {
    id: uid++, blk: true, mat, shape, w: s.w, h: s.h, d: s.d, x: s.x, y: s.y, z: s.z, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0,
    ox: s.x, oy: s.y, oz: s.z, moved: false, grp: s.g || null, fixed: !!s.fixed, debris: !!s.debris, ttl: s.ttl ?? 0, sc: 1, seed: s.seed ?? Math.random() * .98, glow: 0, glued: false,
    soul: s.soul ?? -1, spec: s, built: !!s.built, proj: s.proj || 0, joints: null, dead: false, frag: s.frag || 0, tag: s.tag || null, kin: !!s.kin, boom: s.boom || (s.m === 'tnt' ? 1 : 0), t0: G.time,
  };
  if (s.q) { b.qx = s.q.x; b.qy = s.q.y; b.qz = s.q.z; b.qw = s.q.w; } else if (s.ry) { b.qy = Math.sin(s.ry / 2); b.qw = Math.cos(s.ry / 2); }
  b.vol = shape === 'cyl' ? .785 * b.w * b.h * b.d : shape === 'ball' ? .52 * b.w ** 3 : shape === 'wedge' ? .5 * b.w * b.h * b.d : b.w * b.h * b.d;
  b.hp0 = b.hp = s.hp ?? (b.fixed ? 1e9 : Math.max(mat.hp * Math.max(b.vol, .3), 3) * (s.hpk || 1));
  C.setHex(s.c ?? mat.cols[Math.floor(b.seed * 97) % mat.cols.length]);
  if (!b.fixed && s.c === undefined) C.offsetHSL(0, 0, (b.seed * 13 % 1 - .5) * .05); b.r = C.r; b.g = C.g; b.b = C.b;
  const desc = b.fixed ? R.RigidBodyDesc.fixed() : b.kin ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic();
  desc.setTranslation(b.x, b.y, b.z).setRotation({ x: b.qx, y: b.qy, z: b.qz, w: b.qw });
  if (s.v) { desc.setLinvel(s.v.x, s.v.y, s.v.z); b.vx = s.v.x; b.vy = s.v.y; b.vz = s.v.z; }
  if (s.av) desc.setAngvel(s.av); if (s.ccd) desc.setCcdEnabled(true); if (s.damp) desc.setLinearDamping(s.damp).setAngularDamping(s.damp);
  if (s.off) desc.setEnabled(false);
  const cd = shape === 'cyl' ? R.ColliderDesc.cylinder(b.h / 2, b.w / 2) : shape === 'ball' ? R.ColliderDesc.ball(b.w / 2)
    : shape === 'wedge' ? R.ColliderDesc.convexHull(new Float32Array([-b.w / 2, -b.h / 2, b.d / 2, b.w / 2, -b.h / 2, b.d / 2, b.w / 2, -b.h / 2, -b.d / 2, -b.w / 2, -b.h / 2, -b.d / 2, -b.w / 2, b.h / 2, -b.d / 2, b.w / 2, b.h / 2, -b.d / 2]))
    : R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2);
  b.mass = mat.dens * b.vol * (s.mk || 1);
  cd.setDensity(mat.dens * (s.mk || 1)).setFriction(s.fric ?? mat.fric).setRestitution(s.rest ?? mat.rest)
    .setCollisionGroups(b.fixed || s.terrain ? TE : b.proj ? groups(GR.PROJ, GR.TERRAIN | GR.BLOCK | GR.DEBRIS) : b.debris ? groups(GR.DEBRIS, GR.TERRAIN | GR.BLOCK | GR.PROJ | (Q.chunkHit ? GR.DEBRIS : 0)) : BL);
  if (!b.fixed) cd.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(b.proj ? 1 : Math.max(8, b.mass * 45));
  b.body = world.createRigidBody(desc); b.body.userData = b; b.col = world.createCollider(cd, b.body); byCol.set(b.col.handle, b);
  const pool = mat.glass ? pools.glass : pools[s.look || shape];
  if (!pool.add(b)) { world.removeRigidBody(b.body); byCol.delete(b.col.handle); b.dead = true; return null; }
  list.add(b); if (b.debris) nDebris++;
  if (b.grp && !b.fixed && !b.frag && !b.debris) { let g = structs.get(b.grp); if (!g) structs.set(b.grp, g = { name: b.grp, total: 0, down: 0, t0: 0, tools: new Set(), collateral: 0, chain: false, done: false }); g.total++; b.st = g; }
  return b;
}
export function remove(b) {
  if (b.dead) return; b.dead = true; list.delete(b); if (b.debris) nDebris--;
  if (b.joints) for (const j of [...b.joints]) dropJoint(j, true);
  byCol.delete(b.col.handle); b.pool.del(b); wakeAround(b); world.removeRigidBody(b.body);
}
export function wakeAround(b, pad = .12) {
  if (b.debris || b.fixed && !b.wakeOnGone) return;
  for (const o of overlap({ x: b.x, y: b.y, z: b.z }, new R.Cuboid(b.w / 2 + pad, b.h / 2 + pad, b.d / 2 + pad), GR.BLOCK | GR.CORE, { x: b.qx, y: b.qy, z: b.qz, w: b.qw })) if (o !== b && !o.fixed && !o.dead) o.body.wakeUp();
}
export function clearAll() {
  for (const b of list) { b.dead = true; b.pool = null; } list.clear(); structs.clear(); joints.clear(); ropes.clear(); nDebris = 0;
  for (const k in pools) { pools[k].items.length = 0; pools[k].mesh.count = 0; }
}

/* ---------- soudures, charnières, cordes ---------- */
const inv = (b, p) => { V.set(p.x - b.x, p.y - b.y, p.z - b.z).applyQuaternion(QQ.set(-b.qx, -b.qy, -b.qz, b.qw)); return { x: V.x, y: V.y, z: V.z }; };
export const toLocalOf = inv;
export function toWorld(b, l, out = {}) { V.set(l.x, l.y, l.z).applyQuaternion(QQ.set(b.qx, b.qy, b.qz, b.qw)); out.x = b.x + V.x; out.y = b.y + V.y; out.z = b.z + V.z; return out; }
function link(j, a, b, extra) { const o = { j, a, b, ...extra }; joints.add(o); (a.joints ||= new Set()).add(o); (b.joints ||= new Set()).add(o); return o; }
export function dropJoint(o, bodyGone) {
  if (!joints.delete(o)) return; o.gone = true; o.a.joints?.delete(o); o.b.joints?.delete(o); if (o.rope) ropes.delete(o);
  world.removeImpulseJoint(o.j, true); if (o.onDrop) o.onDrop();
}
export function glue(a, b, strength = 240, soft = false) {
  if (a.joints) for (const o of a.joints) if (o.glue && (o.a === b || o.b === b)) return o;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, qa = new THREE.Quaternion(-a.qx, -a.qy, -a.qz, a.qw), qb = new THREE.Quaternion(-b.qx, -b.qy, -b.qz, b.qw);
  const o = link(world.createImpulseJoint(R.JointData.fixed(inv(a, mid), qa, inv(b, mid), qb), a.body, b.body, true), a, b, { glue: strength });
  o.j.setContactsEnabled(false);
  if (!soft) for (const k of [a, b]) if (!k.fixed && !k.glued) { k.glued = true; k.pool.inf(k); } return o;
}
export function hinge(a, b, at, axis, o = {}) {
  const j = world.createImpulseJoint(R.JointData.revolute(inv(a, at), inv(b, at), axis), a.body, b.body, false);
  if (o.limits) j.setLimits(...o.limits); if (o.motor !== undefined) j.configureMotorVelocity(o.motor, o.force ?? 40); if (o.spring !== undefined) j.configureMotorPosition(o.spring, o.k ?? 30, o.c ?? 4);
  if (o.free) j.setContactsEnabled(false); return link(j, a, b, { hinge: true });
}
export function hingeAxes(a, b, at, la, lb) { const j = world.createImpulseJoint(R.JointData.revoluteWithAxes(inv(a, at), inv(b, at), la, lb), a.body, b.body, false); j.setContactsEnabled(false); return link(j, a, b, { hinge: true }); }
export function rope(a, pa, b, pb, slack = 1.02, o = {}) {
  const len = Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z) * slack, la = inv(a, pa), lb = inv(b, pb);
  const r = link(world.createImpulseJoint(R.JointData.rope(len, la, lb), a.body, b.body, true), a, b, { rope: true, la, lb, len, thick: o.thick || .07, color: o.color || 0xc9a56b, chain: o.chain, onDrop: o.onDrop });
  ropes.add(r); return r;
}

/* ---------- chocs ---------- */
const SP = { x: 0, y: 0, z: 0 };
function contact(a, b, J) {
  if (a.dead || b.dead) return;
  if (!a.blk || !b.blk) { emit('contactOther', [a.blk ? b : a, a.blk ? a : b, J]); return; }
  const dvx = a.vx - b.vx, dvy = a.vy - b.vy, dvz = a.vz - b.vz, rel = Math.hypot(dvx, dvy, dvz);
  if (rel < 1.6) return;
  const im = (a.fixed || a.kin ? 0 : 1 / a.mass) + (b.fixed || b.kin ? 0 : 1 / b.mass); if (!im) return;
  const mu = 1 / im, kj = clamp(J / (mu * rel), 0, 1), E = .5 * mu * Math.max(0, rel * rel - 5) * kj; if (kj < .08) return;
  const s = a.mass < b.mass && !a.fixed || b.fixed ? a : b; SP.x = s.x; SP.y = s.y; SP.z = s.z;
  if (a.proj || b.proj) { const p = a.proj ? a : b; SP.x = p.x + (p === a ? b.x - a.x : a.x - b.x) * .2; SP.y = p.y; SP.z = p.z; }
  if ((a.tool || b.tool) && rel > 6) { const p = a.tool ? a : b; if (G.time - (p.hitT || -1) > .3) { p.hitT = G.time; emit('projHit', [{ x: SP.x, y: SP.y, z: SP.z }, rel, p.tool]); } }
  const loud = clamp(mu * rel * kj / 26, 0, 1.4);
  if (rel > 2.4 && G.time - (s.sndT || -1) > .11) { s.sndT = G.time; SND.impact(s.mat.snd, loud * (a.debris || b.debris ? .4 : 1), SP, s.vol); if (rel > 6 && !s.debris) FX.dust(SP, Math.min(5, 1 + mu * .4), s, .5 + Math.min(1, mu * .08)); if ((a.mat.snd === 'metal' || b.mat.snd === 'metal') && rel > 5) FX.sparks(SP, null, irand(4, 9)); }
  if (E > .5) {
    const ha = a.mat.hp, hb = b.mat.hp, ka = clamp(2 * hb / (ha + hb), .25, 1.5), kb = clamp(2 * ha / (ha + hb), .25, 1.5);
    const pw = a.power || b.power || 1, info = { src: 'choc', dir: null, v: rel, e: E };
    if (a.grp !== b.grp && a.st && b.st) { const hit = a.moved ? b : b.moved ? a : null; if (hit && hit.st && !hit.st.t0) hit.st.chain = true; }
    const dieA = !a.fixed && damage(a, E * ka * (b.power ? pw : 1) * .55, { ...info, by: b, vel: b }), dieB = !b.fixed && damage(b, E * kb * (a.power ? pw : 1) * .55, { ...info, by: a, vel: a });
    if (dieA && b.plough && !b.dead) keep(b); if (dieB && a.plough && !a.dead) keep(a);
  }
  if (a.onTouch) a.onTouch(b, rel); if (b.onTouch) b.onTouch(a, rel);
  for (const k of [a, b]) if (!k.dead && !k.fixed) { const v = k.body.linvel(); k.vx = v.x; k.vy = v.y; k.vz = v.z; if (k.joints && E > 1) for (const j of [...k.joints]) if (j.glue && E > j.glue) { dropJoint(j); SND.impact('wood', .5, k); } }
}
function keep(b) { const k = b.plough; b.body.setLinvel({ x: b.vx * k, y: b.vy * k, z: b.vz * k }, true); }

/** Applique des dégâts ; renvoie true si le bloc casse. */
export function damage(b, amt, info = {}) {
  if (b.dead || b.fixed || b.proj || b.noBreak || b.held) return false;
  if (b.st) { if (!b.st.t0) { b.st.t0 = G.time; emit('structHit', b.st); } if (info.tool) b.st.tools.add(info.tool); }
  if (info.tool) emit('toolHit', [info.tool, b]); if (b.onHurt) b.onHurt(amt, info);
  const was = b.hp; b.hp -= amt;
  if (b.hp <= 0) { shatter(b, info); return true; }
  if (Math.floor(was / b.hp0 * 4) !== Math.floor(b.hp / b.hp0 * 4)) { b.pool.inf(b); if (b.mat.snd === 'stone' || b.mat.snd === 'brick') FX.crumbs(b, 3); }
  return false;
}

function cutBox(parts, n, wood) {
  while (parts.length < n) {
    parts.sort((p, q) => q.w * q.h * q.d - p.w * p.h * p.d); const p = parts.shift(), ax = [['w', 'x'], ['h', 'y'], ['d', 'z']].sort((a, b) => p[b[0]] - p[a[0]]);
    let [k, c] = ax[0]; if (wood && p[ax[1][0]] > .34 && p[k] < 2.2 && !p.sp) { [k, c] = ax[1]; p.sp = 1; }
    const f = rand(.34, .66), A = { ...p, [k]: p[k] * f }, B = { ...p, [k]: p[k] * (1 - f) }; A[c] = p[c] - p[k] * (1 - f) / 2; B[c] = p[c] + p[k] * f / 2; parts.push(A, B);
  } return parts;
}
const q4 = b => ({ x: b.qx, y: b.qy, z: b.qz, w: b.qw });
export function shatter(b, info = {}) {
  if (b.dead) return; const m = b.mat, vel = { x: b.vx, y: b.vy, z: b.vz }, big = clamp(b.vol / 2, .3, 3);
  if (b.body && !b.fixed) { const v = b.body.linvel(); vel.x = v.x; vel.y = v.y; vel.z = v.z; }
  let px = 0, py = 0, pz = 0; const src = info.dir ? info.dir : info.vel ? { x: info.vel.vx * .4, y: info.vel.vy * .4, z: info.vel.vz * .4 } : null;
  if (src) { const l = Math.hypot(src.x, src.y, src.z) || 1, k = Math.min(l, 11) / l; px = src.x * k; py = src.y * k; pz = src.z * k; }
  const soft = info.soft, spread = soft ? 1 : 2.6 + Math.min(4, (info.v || 5) * .25);
  remove(b);
  const V0 = { x: vel.x * .7 + px, y: vel.y * .7 + py, z: vel.z * .7 + pz };
  if (m.glass) { FX.shards(b, Math.min(34, 12 + b.w * b.h * b.d * 22), V0, spread + 1.5); FX.glint(b); }
  else if (m.snd === 'leaf') FX.shards(b, 10 + big * 8, V0, spread, true);
  else {
    FX.shards(b, 5 + big * (m.id === 1 || m.id === 4 ? 6 : 5), V0, spread + 1);
    if (m.id !== 3) FX.dust(b, 2 + big * (m.id === 0 ? 2 : 4), b, .8 + big * .45);
    else FX.sparks(b, null, 14);
    let n = m.id === 0 ? 2 + (b.vol > 1.5 ? 1 : 0) : m.id === 1 || m.id === 7 ? 2 + (b.vol > 1.2 ? 1 : 0) + (b.vol > 2.5 ? 1 : 0) : m.id === 4 ? clamp(Math.round(2 + b.vol * .6), 3, 7) : b.vol > .8 ? 2 : 0;
    if (b.debris || b.vol < .22) n = 0; if (nDebris > Q.debris) n = b.vol > 4 ? 2 : 0; else if (nDebris > Q.debris * .7) n = Math.min(n, 2);
    if (n && b.shape !== 'ball') {
      const k = b.shape === 'cyl' ? .8 : 1, parts = cutBox([{ x: 0, y: 0, z: 0, w: b.w * k, h: b.h, d: b.d * k }], n, m.id === 0);
      for (const p of parts) {
        const vol = p.w * p.h * p.d, w = toWorld(b, p), real = vol > .95, l = Math.hypot(p.x, p.y, p.z) || 1; const o = V.set(p.x, p.y, p.z).applyQuaternion(QQ.set(b.qx, b.qy, b.qz, b.qw)); const kx = o.x / l * spread, ky = o.y / l * spread, kz = o.z / l * spread;
        spawn({ m: m.key, s: 'box', look: m.id === 0 || real || m.id === 3 ? undefined : 'rock', x: w.x, y: w.y, z: w.z, w: p.w * .97, h: p.h * .97, d: p.d * .97, q: q4(b), c: new THREE.Color(b.r, b.g, b.b).getHex(), g: b.grp, frag: b.frag + 1, debris: !real, ttl: real ? 0 : rand(4, 8),
          v: { x: V0.x + kx + rand(-1, 1), y: V0.y + ky + rand(0, 1.6), z: V0.z + kz + rand(-1, 1) }, av: { x: rand(-7, 7), y: rand(-7, 7), z: rand(-7, 7) } });
      }
    }
  }
  SND.shatter(m.snd, clamp(.45 + big * .3, 0, 1.3), b);
  down(b); if (!b.debris) emit('break', [b, info]); if (b.boom) emit('boom', b); if (b.onBreak) b.onBreak(info);
}
export function down(b) { // compte la destruction d'une structure
  if (b.counted || !b.st) return; b.counted = true; const g = b.st; g.down++;
  if (!g.done && g.total >= 8 && g.down >= g.total * (g.need || .62)) { g.done = true; emit('structDown', g); }
}

/** Frappe sphérique : dégâts dégressifs + impulsion. */
const OB = {};
export function hitSphere(p, r, dmg, push, dir, o = {}) {
  let n = 0, hard = 0; const L = overlapBall(p, r, GR.BLOCK | GR.DEBRIS | GR.CORE);
  for (const b of L) {
    if (b.dead || b === o.skip) continue; if (!b.blk) { if (b.push) b.push(dir, push); continue; }
    if (b.fixed) continue; b.body.wakeUp();
    const cx = clamp(p.x, b.x - b.w / 2, b.x + b.w / 2), cy = clamp(p.y, b.y - b.h / 2, b.y + b.h / 2), cz = clamp(p.z, b.z - b.d / 2, b.z + b.d / 2);
    const d = Math.min(Math.hypot(cx - p.x, cy - p.y, cz - p.z) / r, 1), f = o.main === b ? 1 : 1 - d * .7; n++;
    let dx = dir ? dir.x : b.x - p.x, dy = dir ? dir.y : b.y - p.y, dz = dir ? dir.z : b.z - p.z; if (!dir) { const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy = dy / l + (o.up || 0); dz /= l; }
    const dv = Math.min(push * f / Math.max(b.mass, .15), o.maxV || 15), J = dv * b.mass; hard = Math.max(hard, b.mat.dens);
    const dead = damage(b, dmg * f, { tool: o.tool, dir: { x: dx * dv * .8, y: dy * dv * .8, z: dz * dv * .8 }, v: dv, src: o.src || 'outil' });
    if (!dead) { b.body.applyImpulseAtPoint({ x: dx * J, y: dy * J, z: dz * J }, { x: lerpc(b.x, cx), y: lerpc(b.y, cy), z: lerpc(b.z, cz) }, true); const v = b.body.linvel(); b.vx = v.x; b.vy = v.y; b.vz = v.z; if (b.joints) for (const j of [...b.joints]) if (j.glue && dmg * f > j.glue) dropJoint(j); }
  }
  OB.n = n; OB.hard = hard; return n;
}
const lerpc = (a, b) => a + (b - a) * .55;

/** Découpe nette d'une boîte en deux. */
export function slice(b, p, minSize = .22) {
  if (b.dead || b.fixed || b.shape === 'ball') return null; const l = inv(b, p), dims = [['w', 'x'], ['h', 'y'], ['d', 'z']].sort((a, c) => b[c[0]] - b[a[0]]); const [k, c] = dims[0];
  if (b[k] < minSize * 2) return null; const cut = clamp(l[c], -b[k] / 2 + minSize, b[k] / 2 - minSize), a1 = cut + b[k] / 2, a2 = b[k] - a1, out = [], q = q4(b), v = b.fixed ? { x: 0, y: 0, z: 0 } : b.body.linvel(), hx = new THREE.Color(b.r, b.g, b.b).getHex(), pos = { x: b.x, y: b.y, z: b.z };
  const old = b; remove(b); let i = 0;
  for (const [len, off] of [[a1, -b[k] / 2 + a1 / 2], [a2, b[k] / 2 - a2 / 2]]) {
    const w = toWorld(old, { x: 0, y: 0, z: 0, [c]: off }), sg = i++ ? 1 : -1, ax = toWorld(old, { x: 0, y: 0, z: 0, [c]: sg });
    const n = spawn({ m: old.mat.key, s: old.shape === 'wedge' ? 'box' : old.shape, x: w.x, y: w.y, z: w.z, w: old.w, h: old.h, d: old.d, [k]: Math.max(len - .02, .1), q, c: hx, g: old.grp, frag: old.frag + 1, v: { x: v.x + (ax.x - pos.x) * .5, y: v.y + (ax.y - pos.y) * .3, z: v.z + (ax.z - pos.z) * .5 }, debris: old.debris, ttl: old.debris ? 5 : 0, built: old.built });
    if (n) { n.hp = n.hp0 * Math.max(.25, old.hp / old.hp0); n.glow = .95; n.heat = 1; n.soul = i === 1 ? old.soul : -1; n.pool.inf(n); out.push(n); }
  }
  down(old); emit('cut', old); return out;
}

export function setGlow(b, type, k) { const g = k <= 0 ? 0 : type + clamp(k, .01, .97); if (b.glow !== g && !b.dead) { b.glow = g; b.pool.inf(b); } }

/* ---------- synchronisation par image ---------- */
export const water = { on: false, y: -1, test: null };
const T = { x: 0, y: 0, z: 0 }, RT = { x: 0, y: 0, z: 0, w: 1 }, LV = { x: 0, y: 0, z: 0 };
const gone = []; export let rumble = 0, awake = 0;
export function syncBlocks(dt) {
  let ke = 0, n = 0;
  world.forEachActiveRigidBody(body => {
    const b = body.userData; if (!b || !b.blk || b.dead) return; n++;
    body.translation(T); body.rotation(RT); body.linvel(LV);
    b.x = T.x; b.y = T.y; b.z = T.z; b.qx = RT.x; b.qy = RT.y; b.qz = RT.z; b.qw = RT.w; b.vx = LV.x; b.vy = LV.y; b.vz = LV.z;
    const v2 = LV.x * LV.x + LV.y * LV.y + LV.z * LV.z; if (v2 > 2 && !b.proj && !b.kin) ke += Math.min(b.mass, 14) * Math.min(v2, 120);
    if (!b.moved && !b.kin && !b.proj) { const dx = b.x - b.ox, dy = b.y - b.oy, dz = b.z - b.oz; if (dx * dx + dy * dy + dz * dz > 1.7) { b.moved = true; if (!b.debris && !b.built && !b.frag && !b.noScore) { emit('topple', b); down(b); } } }
    if (b.y < -9) gone.push(b);
    else if (water.on && b.y - b.h * .3 < water.y && water.test(b.x, b.z)) floatIt(b, body, dt);
    b.pool.mat(b);
  });
  for (const b of list) {
    if (b.ttl > 0) { b.ttl -= dt; if (b.ttl <= 0) { b.fade = .35; } }
    if (b.fade) { b.fade -= dt; b.sc = clamp(b.fade / .35, .01, 1); if (b.fade <= 0) gone.push(b); else b.pool.mat(b); }
    if (b.heat) { b.heat -= dt * .7; setGlow(b, 0, Math.max(0, b.heat)); if (b.heat <= 0) b.heat = 0; }
    if (b.grow) { b.grow -= dt; const t = 1 - clamp(b.grow / .22, 0, 1); b.sc = 1 + Math.sin(t * Math.PI) * .16; if (b.grow <= 0) { b.grow = 0; b.sc = 1; } b.pool.mat(b); }
  }
  for (const b of gone) { if (b.dead) continue; const lost = b.y < -9; if (lost && !b.debris && !b.proj) { down(b); emit('lost', b); } remove(b); } gone.length = 0;
  rumble = rumble * .86 + ke * .14; awake = n; G.awake = n;
}
function floatIt(b, body, dt) {
  const sub = clamp((water.y - (b.y - b.h / 2)) / Math.max(b.h, .3), 0, 1);
  if (!b.wet) { b.wet = true; if (Math.abs(b.vy) > 1.5) { FX.splash(b, clamp(b.vol, .3, 3)); SND.splash(clamp(b.mass * .2, .2, 1), b); } }
  const fl = b.mat.dens < 1 ? 1 / b.mat.dens * .62 : .35, m = b.mass; if (b.mat.dens >= 1 && !b.built) { b.sink = (b.sink || 0) + dt; if (b.sink > 5) b.ttl ||= .1; }
  body.applyImpulse({ x: -b.vx * m * dt * 1.6 * sub, y: m * dt * (20 * fl * sub * 1.6 - b.vy * 3 * sub), z: -b.vz * m * dt * 1.6 * sub }, true);
  // couple de redressement : une coque plate revient toujours à plat
  const a = body.angvel(), ux = 2 * (b.qx * b.qy - b.qw * b.qz), uz = 2 * (b.qy * b.qz + b.qw * b.qx), L = Math.max(b.w, b.d), k = b.h < L * .7 ? m * dt * L * L * 3 * sub : 0, c = m * dt * (.5 + (k ? L * L * .25 : 0));
  body.applyTorqueImpulse({ x: -a.x * c - uz * k, y: -a.y * m * dt * .5, z: -a.z * c + ux * k }, true);
}
/** Libère de la place : supprime les plus vieux débris au-delà du quota. */
export function trimDebris() { if (nDebris <= Q.debris * 1.15) return; let k = nDebris - Q.debris; for (const b of list) if (b.debris && !b.fade && k-- > 0) b.fade = .3; }
export { raycast };
