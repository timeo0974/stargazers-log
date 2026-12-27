// Niveau : enregistre les pièces, construit, rembobine ; noyaux, souvenirs, objectifs, mécanismes.
import * as THREE from 'three';
import { G, clamp, lerp, rand, rng, easeOut, backOut, emit, damp } from './state.js';
import { scene } from './render.js';
import { R, settle, world, newWorld, byCol, GR, groups, raycast } from './physics.js';
import { spawn, remove, clearAll, list, structs, hinge, rope, glue, water, setGlow, ropes, toWorld, joints } from './blocks.js';
import { FX, setGround, setWaterY, drawCable, glowMap } from './fx.js';
import { SND } from './audio.js';
import { pico, part, meshOf } from './pico.js';
import { shake, vib, slowmo } from './juice.js';
import { labels } from './score.js';
import { MATS } from './mats.js';

const V = new THREE.Vector3();
const GN = 200, GS = .5; // grille de hauteur du sol (100 x 100 unités)
export class Level {
  constructor(def) { this.def = def; this.specs = []; this.afters = []; this.ticks = []; this.cores = []; this.souls = []; this.meshes = []; this.gh = new Float32Array(GN * GN).fill(-20); this.wz = []; this.r = rng(def.seed || 11); this.steps = []; this.si = -1; this.data = {}; this.anims = []; }
  // -- pièces -------------------------------------------------------------
  add(s) { this.specs.push(s); return s; }
  box(m, x, y, z, w, h, d, o = {}) { return this.add({ m, x, y: y + h / 2, z, w, h, d, g: this.grp, ...o }); } // y = dessous
  cyl(m, x, y, z, r, h, o = {}) { return this.add({ m, s: 'cyl', x, y: y + h / 2, z, w: r * 2, h, d: r * 2, g: this.grp, ...o }); }
  wedge(m, x, y, z, w, h, d, ry, o = {}) { return this.add({ m, s: 'wedge', x, y: y + h / 2, z, w, h, d, ry, g: this.grp, ...o }); }
  ball(m, x, y, z, r, o = {}) { return this.add({ m, s: 'ball', x, y: y + r, z, w: r * 2, h: r * 2, d: r * 2, g: this.grp, ...o }); }
  group(name, label, f) { const o = this.grp; this.grp = name; if (label) labels[name] = label; f(); this.grp = o; }
  ground(x0, x1, z0, z1, top, m = 'pave', o = {}) { const th = o.th || 3; this.box(m, (x0 + x1) / 2, top - th, (z0 + z1) / 2, x1 - x0, th, z1 - z0, { fixed: true, terrain: true, g: null, ...o }); this.floor(x0, x1, z0, z1, top); return this; }
  floor(x0, x1, z0, z1, top) { for (let j = Math.max(0, Math.floor((z0 + 50) / GS)); j < Math.min(GN, (z1 + 50) / GS); j++) for (let i = Math.max(0, Math.floor((x0 + 50) / GS)); i < Math.min(GN, (x1 + 50) / GS); i++) { const k = j * GN + i; if (top > this.gh[k]) this.gh[k] = top; } }
  water(x0, x1, z0, z1, y, col = [0x1f7f92, 0x5fd0d0]) { this.wz.push([x0, x1, z0, z1]); this.wy = y; this.wcol = col; }
  after(f) { this.afters.push(f); } tick(f) { this.ticks.push(f); }
  mesh(m) { this.meshes.push(m); scene.add(m); return m; }
  // -- construction -------------------------------------------------------
  build() {
    const def = this.def; clearAll(); newWorld(); this.make0 = true; def.make(this);
    const gh = this.gh; setGround((x, z) => { const i = Math.floor((x + 50) / GS), j = Math.floor((z + 50) / GS); return i < 0 || j < 0 || i >= GN || j >= GN ? -20 : gh[j * GN + i]; });
    water.on = this.wz.length > 0; if (water.on) { water.y = this.wy; water.test = (x, z) => this.wz.some(w => x > w[0] && x < w[1] && z > w[2] && z < w[3]); setWaterY(() => this.wy); this.waterMesh(); }
    for (const s of this.specs) this.put(s, false); this.runAfters(); this.sleepAll(); return this;
  }
  put(s, off) { const b = spawn({ ...s, off: off && !s.fixed, }); s.ref = b; if (!b) return null; if (s.press) b.press = true; if (s.belt) b.belt = s.belt; if (s.ring) b.ring = true; if (s.noBreak) b.noBreak = true; if (s.noDig) b.noDig = true; if (s.noGrab) b.noGrab = true; if (s.noScore) b.noScore = true; if (s.onBreak) b.onBreak = s.onBreak; if (s.kin && s.spin) b.spin = s.spin; if (b.soul >= 0) { if (G.hasSoul?.(b.soul)) b.soul = -1; else { b.g0 = .5; setGlow(b, 3, .5); } } if (s.need) b.st && (b.st.need = s.need); return b; }
  /** Ajoute des pièces en cours de partie (jouets). */
  live(f) { const n = this.specs.length, a = this.afters.length; f(this); for (let i = n; i < this.specs.length; i++) { const s = this.specs[i]; const b = this.put(s, false); if (b && !b.fixed) { b.grow = .22; if (!b.kin) b.body.wakeUp(); } } for (let i = a; i < this.afters.length; i++) this.afters[i](this); }
  runAfters() { for (const f of this.afters) f(this); }
  sleepAll() { const P = pico.body, was = P && byCol.get(pico.col?.handle) === pico; if (was) P.setEnabled(false); settle(); if (was) P.setEnabled(true);
    for (const b of list) { if (b.fixed || b.kin) continue; const t = b.body.translation(); if (Math.hypot(t.x - b.x, t.y - b.y, t.z - b.z) > .02) { b.body.setTranslation({ x: b.x, y: b.y, z: b.z }, true); b.body.setRotation({ x: b.qx, y: b.qy, z: b.qz, w: b.qw }, true); } if (!b.body.isSleeping()) { b.body.setLinvel({ x: 0, y: 0, z: 0 }, true); b.body.setAngvel({ x: 0, y: 0, z: 0 }, true); } } }
  /** Remonte toute la maquette bloc par bloc. */
  rewind(dur = 1.5, done) {
    const old = new Map(); for (const s of this.specs) if (!s.fixed && s.ref && !s.ref.dead) old.set(s, { x: s.ref.x, y: s.ref.y, z: s.ref.z, q: [s.ref.qx, s.ref.qy, s.ref.qz, s.ref.qw] });
    for (const b of [...list]) if (!b.fixed) remove(b); structs.clear(); for (const s of this.specs) if (s.fixed && s.ref) s.ref.st = null; const A = []; let my = 1; for (const s of this.specs) if (!s.fixed) my = Math.max(my, s.y);
    for (const s of this.specs) { if (s.fixed) continue; const o = old.get(s), b = this.put(s, true); if (!b) continue; const a = rand(6.28), f = o || { x: s.x + Math.cos(a) * rand(2, 5), y: Math.max(.2, rand(.2, .6)), z: s.z + Math.sin(a) * rand(2, 5), q: [rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)] }; const q0 = new THREE.Quaternion(...f.q).normalize(), q1 = new THREE.Quaternion(b.qx, b.qy, b.qz, b.qw); A.push({ b, f, q0, q1, t: { x: b.x, y: b.y, z: b.z }, d: (s.y / my) * .55 + rand(.12), born: !o }); b.x = f.x; b.y = f.y; b.z = f.z; b.sc = o ? 1 : .01; b.pool.mat(b); }
    SND.rewind(dur); this.anim = { A, t: 0, dur, done };
  }
  updAnim(rdt) {
    const n = this.anim; if (!n) return; n.t += rdt / n.dur; const q = new THREE.Quaternion();
    for (const a of n.A) { const k = clamp((n.t - a.d * .6) / (1 - .67 * .6), 0, 1), e = k * k * (3 - 2 * k), b = a.b; if (b.dead) continue; b.x = lerp(a.f.x, a.t.x, e); b.y = lerp(a.f.y, a.t.y, e) + Math.sin(e * Math.PI) * 2.2; b.z = lerp(a.f.z, a.t.z, e); q.slerpQuaternions(a.q0, a.q1, e); b.qx = q.x; b.qy = q.y; b.qz = q.z; b.qw = q.w; b.sc = a.born ? clamp(k * 3, .01, 1) : 1; b.pool.mat(b); }
    if (n.t >= 1) { for (const a of n.A) { const b = a.b; if (b.dead) continue; Object.assign(b, a.t, { qx: a.q1.x, qy: a.q1.y, qz: a.q1.z, qw: a.q1.w, sc: 1 }); b.pool.mat(b); b.body.setEnabled(true); } this.anim = null; this.runAfters(); this.sleepAll(); shake(.3); n.done?.(); }
  }
  waterMesh() {
    const m = new THREE.ShaderMaterial({ transparent: true, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), t: { value: 0 }, a: { value: new THREE.Color(this.wcol[0]) }, b: { value: new THREE.Color(this.wcol[1]) } }, vertexShader: 'varying vec3 p; \n#include <fog_pars_vertex>\n void main(){ vec4 w=modelMatrix*vec4(position,1.); p=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; \n#include <fog_vertex>\n }',
      fragmentShader: 'varying vec3 p; uniform float t; uniform vec3 a,b; \n#include <fog_pars_fragment>\n float w(vec2 q){ return sin(q.x*1.3+t*1.1+sin(q.y*.9+t*.7))*sin(q.y*1.5-t*.9+sin(q.x*1.1)); } void main(){ vec2 q=p.xz; float n=w(q*.55)*.5+w(q*1.25+3.)*.35+w(q*2.7)*.15; float l=smoothstep(.30,.36,n)-smoothstep(.42,.5,n); vec3 v=normalize(cameraPosition-p); float f=pow(1.-max(v.y,0.),2.5); vec3 c=mix(a,b,.35+.4*n+f*.45)+l*.28; gl_FragColor=vec4(c,.86); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n }' });
    for (const w of this.wz) { const g = new THREE.PlaneGeometry(w[1] - w[0], w[3] - w[2]); g.rotateX(-Math.PI / 2); const k = new THREE.Mesh(g, m); k.position.set((w[0] + w[1]) / 2, this.wy, (w[2] + w[3]) / 2); k.renderOrder = 1; this.mesh(k); } this.tick(() => { m.uniforms.t.value = G.time; });
  }
  // -- noyaux --------------------------------------------------------------
  core(x, y, z, o = {}) {
    const m = new THREE.Group(), a = new THREE.Mesh(coreG.i ||= new THREE.IcosahedronGeometry(.3, 1), coreG.m ||= new THREE.MeshStandardMaterial({ color: 0xbff8ff, emissive: 0x3fd6ea, emissiveIntensity: 1.6, roughness: .15, flatShading: true })), g = new THREE.Mesh(coreG.g ||= gearGeo(.5, .09, 10), coreG.b ||= new THREE.MeshStandardMaterial({ color: 0xe0b04a, metalness: .85, roughness: .28 })), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: 0x4fdcf0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: .75 })); s.scale.setScalar(2.6); g.castShadow = true; m.add(a, g, s);
    const col = new THREE.Mesh(coreG.c ||= new THREE.CylinderGeometry(.16, .3, 26, 10, 1, true).translate(0, 13, 0), new THREE.MeshBasicMaterial({ color: 0x4fdcf0, transparent: true, opacity: .13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.add(col);
    const c = { core: true, m, a, g, s, col, home: { x, y: y + .46, z }, x, y: y + .46, z, got: false, t: 0, ...o }; this.mesh(m);
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y + .46, z).setLinearDamping(.25).setAngularDamping(3)); c.body = body; c.colr = world.createCollider(R.ColliderDesc.ball(.44).setDensity(2.2).setFriction(1).setRestitution(.1).setCollisionGroups(groups(GR.CORE, GR.TERRAIN | GR.BLOCK)), body); byCol.set(c.colr.handle, c);
    c.push = (d, k) => { if (d) body.applyImpulse({ x: d.x * k * .1, y: 1, z: d.z * k * .1 }, true); }; this.cores.push(c); if (o.hidden) { body.setEnabled(false); m.visible = false; } return c;
  }
  showCore(c) { c.hidden = false; c.body.setEnabled(true); c.m.visible = true; }
  updCores(dt) {
    for (const c of this.cores) {
      if (c.got || c.hidden) continue; c.t += dt; const p = c.body.translation(); c.x = p.x; c.y = p.y; c.z = p.z; if (p.y < -5 || (water.on && p.y < water.y - .5 && water.test(p.x, p.z))) { const h = c.safe || c.home; c.body.setTranslation({ x: h.x, y: h.y + 1, z: h.z }, true); c.body.setLinvel({ x: 0, y: 0, z: 0 }, true); FX.ring(h, 2, 0x7fe9ff); }
      c.m.position.set(p.x, p.y, p.z); c.a.rotation.set(c.t * 1.1, c.t * 1.7, 0); c.a.position.y = Math.sin(c.t * 2.4) * .05; c.g.rotation.set(Math.sin(c.t) * .35 + 1.2, c.t * 1.3, 0); c.s.scale.setScalar(2.4 + Math.sin(c.t * 3) * .3);
      const d = Math.hypot(p.x - pico.x, p.y - pico.y, p.z - pico.z); c.col.material.opacity = .13 * clamp((d - 4) / 8, 0, 1); if (d < 1.38 && G.mode === 'jeu' && !G.lock) { this.take(c); continue; }
      // Un Noyau délogé file vers Pico dès qu'il est à portée et que rien ne les sépare.
      if (d < 4 && G.mode === 'jeu' && !G.lock && ((c.loose ||= Math.hypot(p.x - c.home.x, p.y - c.home.y, p.z - c.home.z) > 1.2) || d < 2.7)) { c.lt = (c.lt || 0) - dt; if (c.lt <= 0) { c.lt = .1; const q = { x: (pico.x - p.x) / d, y: (pico.y + .2 - p.y) / d, z: (pico.z - p.z) / d }; c.pull = !raycast(p, q, d - .7, GR.TERRAIN | GR.BLOCK); } if (c.pull) { const k = 6 + (4 - d) * 3; c.body.setLinvel({ x: (pico.x - p.x) / d * k, y: (pico.y + .4 - p.y) / d * k, z: (pico.z - p.z) / d * k }, true); } }
    }
  }
  take(c) { c.got = true; c.m.visible = false; c.body.setEnabled(false); byCol.delete(c.colr.handle); FX.flash(c, 5, 0x7fe9ff, .4); FX.ring(c, 5, 0x7fe9ff, false, .8); FX.sparks(c, null, 24); FX.confetti(c, 30); SND.memory(); shake(.3); vib([30, 40, 30, 40, 90]); slowmo(.25, .7, true); emit('core', c); }
  // -- souvenirs -----------------------------------------------------------
  soul(i, x, y, z) { if (G.hasSoul?.(i)) return; const m = meshOf(part(new THREE.BoxGeometry(.5, .6, .04), 0xfffaf0), part(new THREE.BoxGeometry(.4, .36, .05), [0x57b8c4, 0xe8796a, 0xf2c14e, 0x8c7ac0, 0x7fb069][i % 5], 0, .06, 0)), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: 0xffd98a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .5, toneMapped: false })); s.scale.setScalar(1.5); m.add(s); m.position.set(x, y, z); this.mesh(m); this.souls.push({ i, m, x, y, z, t: rand(6), got: false }); }
  updSouls(dt) { for (const s of this.souls) { if (s.got) continue; s.t += dt; if (s.vy !== undefined) { s.vy -= 9 * dt; s.y += s.vy * dt; const g = raycast({ x: s.x, y: s.y, z: s.z }, { x: 0, y: -1, z: 0 }, 1, GR.TERRAIN)?.y ?? -99; if (s.y < g + .8 && s.vy < 0) { s.y = g + .8; s.vy = undefined; } if (s.y < -4) { s.y = 2; s.x = pico.x; s.z = pico.z; } } s.m.position.set(s.x, s.y + Math.sin(s.t * 2) * .1, s.z); s.m.rotation.y = s.t * 1.4; if (Math.hypot(s.x - pico.x, s.y - pico.y, s.z - pico.z) < 1.25 && G.mode === 'jeu') { s.got = true; s.m.visible = false; FX.sparks(s, null, 14); FX.ring(s, 2, 0xffd98a, false); SND.memory(); vib([20, 30, 40]); emit('soulGot', s.i); } } }
  // -- mécanismes ------------------------------------------------------------
  move(s, to, dur, o = {}) { const b = s.ref; if (!b) return; this.anims.push({ b, f: { x: b.x, y: b.y, z: b.z }, to, dur, t: 0, ...o }); SND.gate(b); }
  spinner(s, ay, o = {}) { this.tick(dt => { const b = s.ref; if (!b || b.dead || this.anim) return; s.a = (s.a || 0) + dt * (typeof ay === 'function' ? ay() : ay); const h = s.a / 2, q = o.axis === 'z' ? { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) } : o.axis === 'x' ? { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) } : { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }; b.body.setNextKinematicRotation(q); b.spin = o.axis ? 0 : (typeof ay === 'function' ? ay() : ay); }); }
  /** Plaque de pression : fn(ouvert) quand la masse posée dépasse « need ». */
  plate(x, z, y, w, need, o = {}) { const p = { x, z, y, w, need, load: 0, on: false, ...o }; const base = this.box('laiton', x, y, z, w + .3, .08, w + .3, { fixed: true, g: null }), top = new THREE.Mesh(new THREE.BoxGeometry(w, .12, w), new THREE.MeshStandardMaterial({ color: 0xe8553a, emissive: 0xe8553a, emissiveIntensity: .15, roughness: .5 })); top.position.set(x, y + .12, z); top.receiveShadow = true; this.mesh(top); this.plates ||= []; this.plates.push(p); p.top = top; this.tick(dt => { p.ct = (p.ct || 0) - dt; if (p.ct > 0) return; p.ct = .12; let L = 0; for (const b of list) if (!b.fixed && !b.kin && Math.abs(b.x - x) < w / 2 + Math.min(b.w, 1) * .3 && Math.abs(b.z - z) < w / 2 + Math.min(b.d, 1) * .3 && b.y > y && b.y < y + 9 && b.vy > -3) L += b.mass; if (Math.abs(pico.x - x) < w / 2 && Math.abs(pico.z - z) < w / 2 && pico.y < y + 2.2 && pico.y > y) L += .6; p.load = L; const on = L >= need || p.lock; if (on !== p.on) { p.on = on; SND.stick(p); FX.ring({ x, y: y + .1, z }, w, on ? 0x7ff0a0 : 0xff7050); p.fn?.(on); if (on) vib(20); } top.material.color.set(on ? 0x6fcf6a : 0xe8553a); top.material.emissive.copy(top.material.color); top.material.emissiveIntensity = .15 + .5 * clamp(L / need, 0, 1); top.position.y = y + .12 - .07 * clamp(L / need, 0, 1); }); return p; }
  // -- boucle ----------------------------------------------------------------
  update(dt, rdt) {
    this.updAnim(rdt); if (!this.anim) for (const f of this.ticks) f(dt); this.updCores(dt); this.updSouls(dt);
    for (let i = 0; i < this.anims.length; i++) { const a = this.anims[i]; a.t += dt / a.dur; const k = clamp(a.t, 0, 1), e = k * k * (3 - 2 * k), b = a.b; if (b.dead) { this.anims.splice(i--, 1); continue; } const p = { x: lerp(a.f.x, a.to.x ?? a.f.x, e), y: lerp(a.f.y, a.to.y ?? a.f.y, e), z: lerp(a.f.z, a.to.z ?? a.f.z, e) }; if (b.kin) b.body.setNextKinematicTranslation(p); else { b.body.setTranslation(p, true); Object.assign(b, p); b.pool.mat(b); } if (k >= 1) this.anims.splice(i--, 1); }
    for (const r of ropes) { const a = toWorld(r.a, r.la, {}), b = toWorld(r.b, r.lb, {}), l = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); drawCable(a, b, r.thick, r.color, Math.max(0, r.len - l) * .45, r.len - l > .15 ? 6 : 1); }
  }
  dispose() { for (const m of this.meshes) { scene.remove(m); m.traverse?.(o => { if (o.geometry && !Object.values(coreG).includes(o.geometry)) o.geometry.dispose(); }); } this.meshes.length = 0; }
}
const coreG = {};
export function gearGeo(r, th, n) { const s = new THREE.Shape(), st = Math.PI * 2 / n; for (let i = 0; i < n; i++) { const a = i * st, P = (k, q) => [Math.cos(a + st * k) * q, Math.sin(a + st * k) * q]; const f = i ? 'lineTo' : 'moveTo'; s[f](...P(0, r * .8)); s.lineTo(...P(.18, r)); s.lineTo(...P(.42, r)); s.lineTo(...P(.6, r * .8)); } s.closePath(); const h = new THREE.Path(); h.absarc(0, 0, r * .56, 0, Math.PI * 2, true); s.holes.push(h); const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 14 }); g.translate(0, 0, -th / 2); return g; }
