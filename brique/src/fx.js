// Effets : poussière, éclats, étincelles, anneaux de choc, éclairs, cristaux à ramasser, câbles.
import * as THREE from 'three';
import { G, rand, pick, clamp, emit } from './state.js';
import { scene, camera, Q, flash as uflash, view, renderer } from './render.js';
import { SND } from './audio.js';

const M = new THREE.Matrix4(), P = new THREE.Vector3(), QN = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Color(), E3 = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3();
let dust, dn = 0, shard, spark, ringPool = [], flashPool = [], ecl, cable;
const DMAX = 340, SMAX = 820, KMAX = 220, EMAX = 160, CMAX = 420;
const D = [], SH = [], SK = [], EC = [];
export let groundAt = () => 0; export const setGround = f => { groundAt = f; };

function softTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? 12 : 0, cx = 32 + Math.cos(a) * r, cy = 32 + Math.sin(a) * r, g = x.createRadialGradient(cx, cy, 0, cx, cy, 19); g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c);
}
function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.7)'); g.addColorStop(.6, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
export let glowMap;

export function initFX() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DMAX * 3), 3)); g.setAttribute('col', new THREE.BufferAttribute(new Float32Array(DMAX * 4), 4)); g.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(DMAX * 2), 2));
  dust = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: softTex() }, k: { value: 1 } },
    vertexShader: 'attribute vec4 col; attribute vec2 sz; uniform float k; varying vec4 c; varying float r; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); c=col; r=sz.y; float s=sz.x*k/-m.z; gl_PointSize=min(s,300.); c.a*=smoothstep(.6,2.6,-m.z); gl_Position=projectionMatrix*m; }',
    fragmentShader: 'uniform sampler2D t; varying vec4 c; varying float r; void main(){ vec2 p=gl_PointCoord-.5; float s=sin(r),o=cos(r); p=vec2(o*p.x-s*p.y,s*p.x+o*p.y)+.5; float a=texture2D(t,p).a; gl_FragColor=vec4(c.rgb*(.82+.3*(1.-p.y)),a*c.a); if(gl_FragColor.a<.01) discard; \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
  }));
  dust.frustumCulled = false; dust.renderOrder = 5; scene.add(dust);
  const sg = new THREE.TetrahedronGeometry(.62); shard = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ roughness: .35, metalness: 0, flatShading: true }), SMAX);
  shard.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SMAX * 3), 3); shard.frustumCulled = false; shard.count = 0; shard.castShadow = false; scene.add(shard);
  spark = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), KMAX);
  spark.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(KMAX * 3), 3); spark.frustumCulled = false; spark.count = 0; spark.renderOrder = 6; scene.add(spark);
  ecl = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.16), new THREE.MeshStandardMaterial({ color: 0xffd45c, emissive: 0xff9d1f, emissiveIntensity: .9, roughness: .2, metalness: .3, flatShading: true }), EMAX); ecl.frustumCulled = false; ecl.count = 0; scene.add(ecl);
  cable = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5, .5, 1, 6, 1, true), new THREE.MeshStandardMaterial({ roughness: .8 }), CMAX); cable.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CMAX * 3), 3); cable.frustumCulled = false; cable.count = 0; cable.castShadow = true; scene.add(cable);
  glowMap = glowTex();
  const rg = new THREE.RingGeometry(.82, 1, 48); rg.rotateX(-Math.PI / 2);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })); m.visible = false; m.renderOrder = 6; scene.add(m); ringPool.push({ m, t: 1 }); }
  for (let i = 0; i < 8; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); m.visible = false; m.renderOrder = 7; scene.add(m); flashPool.push({ m, t: 1 }); }
}
const near = (p, d) => { const x = p.x - camera.position.x, y = p.y - camera.position.y, z = p.z - camera.position.z; return x * x + y * y + z * z < d * d; };

export const FX = {
  dust(p, n, src, size = 1, vel) {
    if (!near(p, 75)) return; const w = src?.w ?? .6, h = src?.h ?? .6, d = src?.d ?? .6; let r = .8, g = .74, b = .66;
    if (src?.r !== undefined) { r = .62 + src.r * .3; g = .58 + src.g * .3; b = .53 + src.b * .3; } else if (src?.col) { C.set(src.col); r = C.r; g = C.g; b = C.b; }
    for (let i = 0; i < n; i++) { if (D.length >= Q.dust) D.shift(); D.push({ x: p.x + rand(-w, w) * .5, y: p.y + rand(-h, h) * .5, z: p.z + rand(-d, d) * .5, vx: rand(-1.6, 1.6) + (vel?.x || 0), vy: rand(.2, 1.7) + (vel?.y || 0), vz: rand(-1.6, 1.6) + (vel?.z || 0), s: size * rand(.8, 1.5), t: 0, L: rand(.8, 1.9), r, g, b, a: src?.a ?? .5, rot: rand(6.3), g0: src?.rise ?? .25 }); }
  },
  shards(b, n, v, spread = 3, light = false) {
    if (!near(b, 80)) return; n = Math.round(n * (Q.level < 2 ? .7 : 1)); const gl = b.mat?.glass;
    for (let i = 0; i < n; i++) {
      if (SH.length >= Q.shards) SH.shift(); const s = rand(.08, gl ? .3 : .22), k = rand(.7, 1.25);
      SH.push({ x: b.x + rand(-b.w, b.w) * .5, y: b.y + rand(-b.h, b.h) * .5, z: b.z + rand(-b.d, b.d) * .5, vx: v.x * rand(.4, 1.1) + rand(-spread, spread), vy: v.y * rand(.4, 1) + rand(0, spread * 1.3), vz: v.z * rand(.4, 1.1) + rand(-spread, spread), rx: rand(6), ry: rand(6), wx: rand(-14, 14), wy: rand(-14, 14), sx: s, sy: s * (gl ? .25 : .7), sz: s * rand(.5, 1), t: 0, L: rand(1.4, 3.2), r: gl ? .75 * k : b.r * k, g: gl ? .95 * k : b.g * k, b: gl ? k : b.b * k, lt: light, rest: false });
    }
  },
  crumbs(b, n) { FX.shards(b, n, { x: 0, y: 0, z: 0 }, 1.5); FX.dust(b, 1, b, .5); },
  sparks(p, dir, n, hot = false) { for (let i = 0; i < n; i++) { if (SK.length >= KMAX) SK.shift(); SK.push({ x: p.x, y: p.y, z: p.z, vx: rand(-6, 6) + (dir?.x || 0) * 6, vy: rand(0, 8) + (dir?.y || 0) * 5, vz: rand(-6, 6) + (dir?.z || 0) * 6, t: 0, L: rand(.18, .55), hot }); } },
  glint(b) { FX.sparks(b, null, 5); },
  ring(p, r, col = 0xffd9a0, y = true, L = .42) { const o = ringPool.reduce((a, b) => b.t > a.t ? b : a); o.t = 0; o.L = L; o.R = r; o.m.material.color.set(col); o.m.position.set(p.x, p.y + (y ? .08 : 0), p.z); o.m.visible = true; },
  flash(p, r, col = 0xffc070, L = .16) { const o = flashPool.reduce((a, b) => b.t > a.t ? b : a); o.t = 0; o.L = L; o.R = r; o.m.material.color.set(col); o.m.position.set(p.x, p.y, p.z); o.m.visible = true; },
  light(p, r, col, k) { uflash(p, r, col, k); },
  splash(p, k) { for (let i = 0; i < 6 + k * 5; i++) { if (SH.length >= Q.shards) SH.shift(); const s = rand(.07, .2); SH.push({ x: p.x + rand(-.4, .4), y: waterY(), z: p.z + rand(-.4, .4), vx: rand(-2, 2), vy: rand(3, 7) * Math.min(1.3, .6 + k * .3), vz: rand(-2, 2), rx: 0, ry: 0, wx: 5, wy: 5, sx: s, sy: s, sz: s, t: 0, L: rand(.5, .9), r: .75, g: .92, b: .95, lt: false }); } FX.ring({ x: p.x, y: waterY(), z: p.z }, .8 + k * .7, 0xbfeff5, true, .7); FX.dust({ x: p.x, y: waterY() + .2, z: p.z }, 3, { col: 0xe8fbff, a: .4 }, .8); },
  confetti(p, n = 60) { const cs = [0xffc52e, 0xe8553a, 0x35b8c9, 0xfff6e3, 0xff7fb0]; for (let i = 0; i < n; i++) { if (SH.length >= Q.shards) SH.shift(); C.set(pick(cs)); const s = rand(.1, .2); SH.push({ x: p.x, y: p.y, z: p.z, vx: rand(-5, 5), vy: rand(6, 13), vz: rand(-5, 5), rx: rand(6), ry: rand(6), wx: rand(-14, 14), wy: rand(-14, 14), sx: s, sy: s * .12, sz: s * .7, t: 0, L: rand(2, 3.6), r: C.r, g: C.g, b: C.b, lt: true }); } },
  /** Cristaux d'Éclats : jaillissent puis filent vers Pico. */
  eclats(p, value, n) { n = clamp(n ?? Math.ceil(value / 3), 1, 6); if (EC.length + n > EMAX) { emit('gain', value); return; } for (let i = 0; i < n; i++) EC.push({ x: p.x, y: p.y, z: p.z, vx: rand(-4, 4), vy: rand(4, 8), vz: rand(-4, 4), t: -rand(.12), v: value / n, r: rand(6) }); },
  clear() { D.length = SH.length = SK.length = EC.length = 0; for (const o of [...ringPool, ...flashPool]) { o.t = 1; o.m.visible = false; } },
  counts: () => ({ dust: D.length, shards: SH.length, sparks: SK.length, eclats: EC.length }),
};
let waterY = () => -1; export const setWaterY = f => { waterY = f; };
let cn = 0;
/** Câble/corde entre deux points, avec un peu de mou. */
export function drawCable(a, b, thick, col, slack = 0, seg = 1) {
  C.set(col); let px = a.x, py = a.y, pz = a.z;
  for (let i = 1; i <= seg; i++) {
    const t = i / seg, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t - slack * 4 * t * (1 - t), z = a.z + (b.z - a.z) * t; if (cn >= CMAX) return;
    const dx = x - px, dy = y - py, dz = z - pz, l = Math.hypot(dx, dy, dz) || .001; QN.setFromUnitVectors(UP, V.set(dx / l, dy / l, dz / l)); M.compose(P.set((x + px) / 2, (y + py) / 2, (z + pz) / 2), QN, S.set(thick, l * 1.02, thick)); M.toArray(cable.instanceMatrix.array, cn * 16); C.toArray(cable.instanceColor.array, cn * 3); cn++; px = x; py = y; pz = z;
  }
}
export const cableBegin = () => { cn = 0; };
export const cableEnd = () => { cable.count = cn; if (cn) { cable.instanceMatrix.needsUpdate = true; cable.instanceColor.needsUpdate = true; } };

export function updateFX(dt, rdt, target) {
  let i, n;
  // poussière
  const pa = dust.geometry.attributes.position.array, ca = dust.geometry.attributes.col.array, sa = dust.geometry.attributes.sz.array; n = 0;
  for (i = 0; i < D.length; i++) { const p = D[i]; p.t += dt; if (p.t >= p.L) { D[i] = D[D.length - 1]; D.pop(); i--; continue; } const f = Math.exp(-2.1 * dt); p.vx *= f; p.vy = p.vy * f + p.g0 * dt; p.vz *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const gy = groundAt(p.x, p.z) + .1; if (p.y < gy) { p.y = gy; p.vx *= 1.02; } }
  for (const p of D) { const k = p.t / p.L; pa[n * 3] = p.x; pa[n * 3 + 1] = p.y; pa[n * 3 + 2] = p.z; ca[n * 4] = p.r; ca[n * 4 + 1] = p.g; ca[n * 4 + 2] = p.b; ca[n * 4 + 3] = p.a * Math.min(1, k * 9) * (1 - k) * (1 - k * .3); sa[n * 2] = p.s * (.7 + 1.9 * Math.sqrt(k)); sa[n * 2 + 1] = p.rot + p.t * .3; if (++n >= DMAX) break; }
  dust.geometry.setDrawRange(0, n); for (const k of ['position', 'col', 'sz']) dust.geometry.attributes[k].needsUpdate = n > 0; dust.visible = n > 0;
  dust.material.uniforms.k.value = view.h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  // éclats de matière
  n = 0; const ma = shard.instanceMatrix.array, co = shard.instanceColor.array;
  for (i = 0; i < SH.length; i++) {
    const p = SH[i]; p.t += dt; if (p.t >= p.L) { SH[i] = SH[SH.length - 1]; SH.pop(); i--; continue; }
    if (!p.rest) { p.vy -= (p.lt ? 7 : 20) * dt; if (p.lt) { const f = Math.exp(-2.2 * dt); p.vx *= f; p.vz *= f; if (p.vy < -2.4) p.vy = -2.4; p.x += Math.sin(p.t * 7 + p.rx) * dt; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; const g = groundAt(p.x, p.z) + p.sy * .4; if (p.y < g && p.y > g - 1.2) { p.y = g; if (Math.abs(p.vy) < 1.6 || p.lt) p.rest = true; p.vy *= -.38; p.vx *= .55; p.vz *= .55; p.wx *= .5; p.wy *= .5; } }
    const k = Math.min(1, (p.L - p.t) * 3); QN.setFromEuler(E3.set(p.rx, p.ry, 0)); M.compose(P.set(p.x, p.y, p.z), QN, S.set(p.sx * k, p.sy * k, p.sz * k)); M.toArray(ma, n * 16); co[n * 3] = p.r; co[n * 3 + 1] = p.g; co[n * 3 + 2] = p.b; n++;
  }
  shard.count = n; if (n) { shard.instanceMatrix.needsUpdate = true; shard.instanceColor.needsUpdate = true; }
  // étincelles
  n = 0; for (i = 0; i < SK.length; i++) { const p = SK[i]; p.t += dt; if (p.t >= p.L) { SK[i] = SK[SK.length - 1]; SK.pop(); i--; continue; } p.vy -= 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const l = Math.hypot(p.vx, p.vy, p.vz) || 1, k = 1 - p.t / p.L; QN.setFromUnitVectors(UP, V.set(p.vx / l, p.vy / l, p.vz / l)); M.compose(P.set(p.x, p.y, p.z), QN, S.set(.035 + .02 * k, .1 + l * .035, .035 + .02 * k)); M.toArray(spark.instanceMatrix.array, n * 16); spark.instanceColor.array.set([1.6 * k + .5, (p.hot ? .5 : 1.1) * k, (p.hot ? .1 : .45) * k], n * 3); n++; }
  spark.count = n; if (n) { spark.instanceMatrix.needsUpdate = true; spark.instanceColor.needsUpdate = true; }
  for (const o of ringPool) if (o.t < 1) { o.t += rdt / o.L; const k = Math.min(o.t, 1), e = 1 - (1 - k) ** 3; o.m.scale.setScalar(Math.max(.01, o.R * e)); o.m.material.opacity = (1 - k) * .85; if (k >= 1) o.m.visible = false; }
  for (const o of flashPool) if (o.t < 1) { o.t += rdt / o.L; const k = Math.min(o.t, 1); o.m.scale.setScalar(o.R * (1.2 + k)); o.m.material.opacity = (1 - k) ** 1.5; if (k >= 1) o.m.visible = false; }
  // cristaux
  n = 0; for (i = 0; i < EC.length; i++) {
    const p = EC[i]; p.t += rdt; if (p.t > .42) { const dx = target.x - p.x, dy = target.y + .3 - p.y, dz = target.z - p.z, l = Math.hypot(dx, dy, dz) || 1, sp = 9 + (p.t - .42) * 48; if (l < .7 || p.t > 3) { emit('gain', p.v); SND.pling(); EC[i] = EC[EC.length - 1]; EC.pop(); i--; continue; } p.vx = p.vx * .8 + dx / l * sp * .2; p.vy = p.vy * .8 + dy / l * sp * .2; p.vz = p.vz * .8 + dz / l * sp * .2; const st = Math.min(1, l / (sp * rdt + .001)); p.x += dx / l * sp * rdt * st * .7 + p.vx * rdt * .3; p.y += dy / l * sp * rdt * st * .7 + p.vy * rdt * .3; p.z += dz / l * sp * rdt * st * .7 + p.vz * rdt * .3; }
    else { p.vy -= 20 * rdt; p.x += p.vx * rdt; p.y = Math.max(p.y + p.vy * rdt, groundAt(p.x, p.z) + .2); p.z += p.vz * rdt; }
    p.r += rdt * 9; QN.setFromEuler(E3.set(0, p.r, .3)); M.compose(P.set(p.x, p.y, p.z), QN, S.set(1, 1.5, 1)); M.toArray(ecl.instanceMatrix.array, n * 16); n++;
  }
  ecl.count = n; if (n) ecl.instanceMatrix.needsUpdate = true;
}
