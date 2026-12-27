// Ce qui bouge pour de vrai dans un monde figé : Braise, les oiseaux, l'air de chaque décor, la lueur des cœurs, le Souffleur.
import * as THREE from 'three';
import { G, clamp, damp, rand, on } from './state.js';
import { scene, camera, U, eye, glowMap, chips, glow, pan } from './gfx.js';
import { topAt } from './grid.js';
import { me } from './player.js';
import { M } from './monde.js';
import { make } from './models.js';
import { SND } from './audio.js';

/* ---------- l'air : 240 grains qui suivent le joueur. Avant que le vent revienne, ils restent suspendus. ---------- */
const N = 240, AIR = { neige: { c: [['#ffffff', 1]], v: [3.4, -2.6, 1.2], s: 1.5, q: 1, vie: 0 }, jardin: { c: [['#ffd9ec', 2], ['#fff6b8', 1]], v: [1.6, -.7, .8], s: 1.25, q: .5, vie: 'oiseaux' }, bonbon: { c: [['#ff5fac', 1], ['#ffdc2a', 1], ['#3cbcf7', 1], ['#ffffff', 1]], v: [.8, -3, .5], s: 1.7, q: .8, vie: 'fete' }, volcan: { c: [['#ff7a1a', 2], ['#ffdc2a', 1]], v: [1, 4.5, .4], s: 1.3, q: .7, vie: 'feu', add: 1 }, lune: { c: [['#cfe0ff', 1], ['#fff0b8', 1]], v: [0, -.25, .1], s: 1.2, q: .6, vie: 'etoiles', add: 1 } };
let air = null, airK = 0, airQ = null; const AU = { uO: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uA: { value: 0 }, uS: { value: 1 }, uP: { value: 1 }, uT: U.uT };
function initAir() {
  const g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), c = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) p[i] = Math.random(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  air = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: AU, transparent: true, depthWrite: false, vertexShader: 'attribute vec3 color; uniform vec3 uO,uC; uniform float uS,uP,uT; varying vec3 vC; varying float vA; void main(){ vec3 L=vec3(56.,30.,56.); vec3 q=mod(position*L+uO-uC+vec3(sin(uT*.7+position.y*40.),0.,cos(uT*.6+position.x*40.))*.8*step(.01,length(uO))+L*.5,L)-L*.5; vA=smoothstep(28.,18.,length(q.xz))*smoothstep(.8,3.,length(q)); vC=color; vec4 v=viewMatrix*vec4(q+uC,1.); gl_Position=projectionMatrix*v; gl_PointSize=uS*uP*(.6+fract(position.x*91.)*.7)/max(-v.z,.5); }', fragmentShader: 'varying vec3 vC; varying float vA; uniform float uA; void main(){ vec2 p=gl_PointCoord-.5; float a=smoothstep(.5,.32,abs(p.x)*.9+abs(p.y)); gl_FragColor=vec4(vC,a*vA*uA); }' })); air.frustumCulled = false; air.renderOrder = 3; air.visible = false; scene.add(air);
}
function teinte(q) { const a = air.geometry.attributes.color, L = q.c.flatMap(([c, n]) => Array(n).fill(new THREE.Color(c).convertLinearToSRGB())); for (let i = 0; i < N; i++) { const c = L[i % L.length]; a.setXYZ(i, c.r, c.g, c.b); } a.needsUpdate = true; air.material.blending = q.add ? THREE.AdditiveBlending : THREE.NormalBlending; }
function updAir(dt) {
  const q = AIR[SND.lieu], ok = G.mode !== 'title' && M.on && q && (!q.vie || SND.vie[q.vie]); if (q !== airQ && airK < .02) { airQ = q; if (q) teinte(q); } airK = damp(airK, ok && q === airQ ? 1 : 0, 2.2, dt); air.visible = airK > .02 && !!airQ; if (!air.visible) return;
  const w = SND.vie.vent ? 1 : airQ === AIR.neige ? 0 : .25, o = AU.uO.value; o.x += airQ.v[0] * dt * w; o.y += airQ.v[1] * dt * (airQ === AIR.neige ? w : 1); o.z += airQ.v[2] * dt * w; AU.uC.value.set(eye.x, eye.y, eye.z); AU.uA.value = airK * airQ.q; AU.uS.value = airQ.s; AU.uP.value = innerHeight * (window.devicePixelRatio > 1 ? 1.6 : 1) * .16;
}
on('shift', d => { AU.uO.value.x -= d.x; AU.uO.value.z -= d.z; });

/* ---------- les oiseaux : un vol qui tourne haut autour du joueur ---------- */
const NB = 26; let vol = null, volK = 0;
function initVol() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1.1, -.35, 0, .5, .35, 0, .5, /* aile gauche */ -.1, 0, -.5, -2.1, 0, .35, -.1, 0, .55, /* aile droite */ .1, 0, -.5, .1, 0, .55, 2.1, 0, .35, /* queue */ 0, 0, .3, -.5, 0, 1.3, .5, 0, 1.3], 3));
  const s = new Float32Array(NB * 4), c = new Float32Array(NB * 3), P = ['#3cbcf7', '#ff5fac', '#8c36e6', '#ffffff', '#ff7414'].map(h => new THREE.Color(h).convertLinearToSRGB()); for (let i = 0; i < NB; i++) { s.set([Math.random() * 6.283, 26 + Math.random() * 44, 20 + Math.random() * 22, .75 + Math.random() * .6], i * 4); P[i % 5].toArray(c, i * 3); }
  const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', g.attributes.position); q.setAttribute('s', new THREE.InstancedBufferAttribute(s, 4)); q.setAttribute('col', new THREE.InstancedBufferAttribute(c, 3)); q.instanceCount = NB;
  vol = new THREE.Mesh(q, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: U.uT, uC: AU.uC, uK: { value: 0 }, uFog: U.uFog }, vertexShader: 'attribute vec4 s; attribute vec3 col; uniform float uT,uK; uniform vec3 uC; varying vec3 vC; varying float vD; void main(){ float a=s.x+uT*.16*(1.+s.w*.4), f=sin(uT*(7.+s.w*3.)+s.x*9.)*step(-.35,sin(uT*.6+s.x*5.)); vec3 p=position*s.w*1.15; p.y+=abs(p.x)*f*.75; float c=cos(-a), d=sin(-a); p=vec3(p.x*c+p.z*d,p.y,-p.x*d+p.z*c); vec3 o=vec3(cos(a)*s.y,s.z+sin(uT*.8+s.x*4.)*2.5+(1.-uK)*-26.,sin(a)*s.y*.8)+vec3(uC.x,0.,uC.z); vC=col*(.72+.28*step(0.,f)); vec4 v=viewMatrix*vec4(p+o,1.); vD=length(v.xyz); gl_Position=projectionMatrix*v; }', fragmentShader: 'varying vec3 vC; varying float vD; uniform vec4 uFog; void main(){ gl_FragColor=vec4(mix(vC,uFog.rgb,clamp(vD*.004,0.,.6)),1.); }' })); vol.frustumCulled = false; vol.visible = false; scene.add(vol);
}

/* ---------- Braise : une petite flamme qui vole devant toi et regarde là où il faut aller ---------- */
export const B = { on: false, plein: 1, p: 1, fete: 0, parle: 0, but: null, x: 0, y: 0, z: 0, k: 0, m: null, s: null }; const v = new THREE.Vector3(), w = new THREE.Vector3();
function initBraise() { B.m = make.braise(); B.m.visible = false; B.m.traverse(o => { if (o.material) { o.material.depthTest = false; o.material.transparent = true; o.renderOrder = 8 + (o.userData.o || 0); } }); B.s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), color: 0xffa030, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: .55 })); B.s.renderOrder = 7; B.s.visible = false; scene.add(B.m, B.s); }
function updBraise(dt) {
  const vu = B.on && G.mode === 'play' && !me.hop; B.k = damp(B.k, vu ? 1 : 0, 6, dt); B.m.visible = B.s.visible = B.k > .03 && G.mode !== 'title'; if (!B.m.visible) return;
  const t = U.uT.value, h = Math.tan(camera.fov * Math.PI / 360), a = camera.aspect, D = 6; let sx = -.58, sy = .1; if (B.but) { const dx = B.but.x - eye.x, dz = B.but.z - eye.z, r = dx * eye.rx + dz * eye.rz, f = dx * eye.rz - dz * eye.rx, l = Math.hypot(r, f) || 1; sx = f > 0 ? clamp(r / l * 1.5, -.62, .62) : r > 0 ? .62 : -.62; if (Math.abs(sx) < .3) sx = sx < 0 ? -.3 : .3; } if (B.parle > 0) sx = -.42; if (a < 1) sy = .2;
  if (a > 1) sx = clamp(sx, -.46, .46); B.sx = damp(B.sx ?? sx, sx, 3.2, dt); B.sy = damp(B.sy ?? sy, sy, 3, dt); v.set(B.sx * h * a * D, (B.sy + Math.sin(t * 2.1) * .035) * h * D, -D).applyMatrix4(camera.matrixWorld); if (!B.k0) { B.x = v.x; B.y = v.y; B.z = v.z; } B.k0 = 1; const q = 1 - Math.exp(-11 * dt); B.x += (v.x - B.x) * q; B.y += (v.y - B.y) * q; B.z += (v.z - B.z) * q;
  B.p = damp(B.p, B.plein, 4, dt); B.fete = Math.max(0, B.fete - dt); const s = .34 * B.k * B.p * (1 + Math.sin(B.fete * 9.4) * B.fete * .5) * (1 + Math.max(0, Math.sin(t * 13)) * .1 * Math.min(1, B.parle * 4)), wi = SND.vie.vent ? .32 : .12; B.m.position.set(B.x, B.y, B.z); B.m.quaternion.copy(camera.quaternion); B.m.rotateZ(Math.sin(t * 3.4) * .1 + (SND.vie.vent ? -.22 : 0)); B.m.scale.set(s * (1 + Math.sin(t * 9) * .05), s * (1 + Math.sin(t * 9 + 1.6) * .08), s); B.m.flamme.rotation.z = Math.sin(t * 7) * wi; B.s.position.set(B.x, B.y, B.z); B.s.scale.setScalar(2.5 * B.k * B.p * (1 + Math.sin(t * 11) * .05)); B.parle = Math.max(0, B.parle - dt);
}
on('shift', d => { B.x -= d.x; B.z -= d.z; });

/* ---------- lueur des cœurs, visible à travers la paille ---------- */
const HL = []; let bat = 0;
/** L : cœurs encore enfermés [{ x, y, z, cache }], en repère de la fenêtre. Un cœur « caché » ne se voit pas : il s'entend. */
export function lueurs(L, dt) {
  let m = 1e9, P = null; for (let i = 0; i < 6; i++) { const h = L[i]; let o = HL[i]; if (!o) { if (!h) break; o = HL[i] = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), color: 0xffc860, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); o.renderOrder = 6; scene.add(o); } if (!h) { o.visible = false; continue; }
    const d = Math.hypot(h.x - eye.x, h.y - eye.y, h.z - eye.z), near = h.cache ? clamp(1.25 - d / 11, 0, 1) * .8 : clamp(1.5 - d / 110, 0, 1); if (d < m) { m = d; P = h; } o.visible = near > 0; if (o.visible) { const k = 1 + bat * .5; o.position.set(h.x, h.y, h.z); o.scale.setScalar((3.4 + d * .05) * k); o.material.opacity = near * (.42 + bat * .5); } }
  bat = damp(bat, 0, 5, dt); if (!P || m > 46) return null; const p = clamp(1 - m / 46, 0, 1); lueurs.t = (lueurs.t || 0) - dt; if (lueurs.t <= 0) { lueurs.t = 1.55 - p * 1.05; bat = 1; SND.bat(.18 + p * p * .85, pan(P.x, P.z)); return { p, d: m }; } return { p: -1, d: m };
}

/* ---------- le Souffleur, une fois libéré ---------- */
export const S = { m: null, x: 0, z: 0, on: false }; on('shift', d => { S.x -= d.x; S.z -= d.z; });
export function pose(x, z) { if (!S.m) { S.m = make.souffleur(); scene.add(S.m); } S.x = x; S.z = z; S.on = true; S.y = Math.max(0, topAt(x, z)) * 1.2 + 14; S.v = 0; }
export const retire = () => { S.on = false; if (S.m) S.m.visible = false; };
function updS(dt) { if (!S.m) return; S.m.visible = S.on && G.mode !== 'title'; if (!S.on) return; const t = U.uT.value, sol = Math.max(0, topAt(S.x, S.z)) * 1.2; S.v = (S.v || 0) - 30 * dt; S.y += S.v * dt; if (S.y < sol) { S.y = sol; S.v = 0; } S.m.position.set(S.x, S.y, S.z); S.m.rotation.y = Math.atan2(me.x - S.x, me.z - S.z); S.m.scale.setScalar(1.15); S.m.scale.y *= 1 + Math.sin(t * 1.8) * .012; S.m.bras.rotation.x = -2.5 + Math.sin(t * 5) * .22; }

export function initVivant() { initAir(); initVol(); initBraise(); }
let fT = 3; export function updVivant(dt) {
  AU.uC.value.set(eye.x, eye.y, eye.z); updAir(dt); volK = damp(volK, SND.vie.oiseaux && SND.lieu !== 'lune' && G.mode !== 'title' ? 1 : 0, 1.1, dt); vol.visible = volK > .03; vol.material.uniforms.uK.value = volK; updBraise(dt); updS(dt);
  if (SND.vie.fete && SND.lieu === 'bonbon' && G.mode === 'play' && (fT -= dt) < 0) { fT = rand(3, 6); feu(me.x + rand(-40, 40), me.z + rand(-40, 40)); }
}
/** Un feu d'artifice en brins de paille. */
export function feu(x, z, y = rand(26, 40)) { const c = [[1, .08, .4], [1, .7, .05], [.1, .6, 1], [.4, 1, .3], [1, 1, 1]][Math.random() * 5 | 0]; glow(x, y, z, 26, new THREE.Color(...c), .7); chips(x, y, z, 34, c, 20, 20); }
