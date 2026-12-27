// Pico : modèle, animation procédurale, contrôleur physique (capsule flottante).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { G, clamp, damp, lerp, angDiff, emit, rand } from './state.js';
import { scene } from './render.js';
import { R, world, byCol, GR, groups, ID, raycast } from './physics.js';
import { cam, shake } from './cam.js';
import { FX } from './fx.js';
import { SND } from './audio.js';
import { water } from './blocks.js';
import { I } from './input.js';

export const SKINS = {
  chantier: { name: 'Chantier', a: 0xffc52e, b: 0xf4efe4, c: 0x2c3e4a, hat: 'casque', hc: 0xffc52e },
  marin: { name: 'Mousse', a: 0x2f6fb0, b: 0xf6f3ea, c: 0x20323f, hat: 'marin', hc: 0xf6f3ea },
  maraicher: { name: 'Maraîcher', a: 0x5f9c43, b: 0xf0e2c0, c: 0x4a3826, hat: 'paille', hc: 0xe8c468 },
  cuivre: { name: 'Cuivre', a: 0xc8763a, b: 0x8a4f2c, c: 0x2a211c, hat: 'cheminee', hc: 0x6a4a38 },
  goudron: { name: 'Goudron', a: 0x3a3f47, b: 0xffc52e, c: 0x17191d, hat: 'casque', hc: 0xe8553a },
  neon: { name: 'Enseigne', a: 0xff4f9a, b: 0x2a1f4a, c: 0x15102a, hat: 'helice', hc: 0x35d8e0, eye: '#ff9ad0' },
  verre: { name: 'Vitrail', a: 0x35b8c9, b: 0xbff0ee, c: 0x1f5e6a, hat: 'antenne', hc: 0xe8553a, eye: '#ffe9a0' },
  majordome: { name: 'Majordome', a: 0x26242e, b: 0xf7f4ee, c: 0x8d2436, hat: 'haut', hc: 0x26242e },
  fantome: { name: 'Fantôme', a: 0xe9ecf4, b: 0xd3d9ea, c: 0x7c86a8, hat: 'antenne', hc: 0xa9b4d8, eye: '#b9a4ff' },
  horloger: { name: 'Horloger', a: 0x6b3f2a, b: 0xe0c79a, c: 0x2b1a12, hat: 'haut', hc: 0x6b3f2a, eye: '#ffd77a' },
  or: { name: 'Doré', a: 0xffc23a, b: 0xffe9a8, c: 0x8a5a10, hat: 'couronne', hc: 0xffd75a, eye: '#fff2c0' },
  lou: { name: 'Le dessin de Lou', a: 0xff7a5c, b: 0xfff3d0, c: 0x4a6fd0, hat: 'papier', hc: 0xffffff, eye: '#7ff0c0' },
};
const PM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .08, envMapIntensity: .9 });
const RB = (w, h, d, r = .08) => new RoundedBoxGeometry(w, h, d, 2, r);
const mt = new THREE.Matrix4();
export function part(geo, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
  g.applyMatrix4(mt.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
export const meshOf = (...p) => { const m = new THREE.Mesh(mergeGeometries(p), PM); m.castShadow = true; m.receiveShadow = false; return m; };
const CY = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n), SPH = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);

const HATS = {
  casque: c => [part(new THREE.SphereGeometry(.31, 18, 10, 0, 6.3, 0, 1.57), c, 0, .22, 0), part(CY(.38, .39, .04, 20), c, 0, .23, .03), part(RB(.08, .06, .56, .03), c, 0, .5, 0)],
  marin: c => [part(CY(.27, .22, .14, 20), c, 0, .3, 0, 0, 0, .14), part(CY(.23, .23, .06, 20), 0x2f6fb0, 0, .23, 0), part(SPH(.06), 0xe8553a, .02, .41, 0)],
  paille: c => [part(CY(.52, .55, .035, 22), c, 0, .24, 0), part(CY(.2, .27, .2, 18), c, 0, .34, 0), part(CY(.275, .28, .06, 18), 0xe8553a, 0, .27, 0)],
  cheminee: c => [part(CY(.15, .17, .34, 14), c, 0, .38, 0), part(CY(.19, .19, .07, 14), 0xc8763a, 0, .54, 0)],
  helice: c => [part(new THREE.SphereGeometry(.24, 16, 8, 0, 6.3, 0, 1.57), c, 0, .22, 0), part(CY(.02, .02, .16), 0xffffff, 0, .5, 0), part(RB(.62, .025, .09, .01), 0xffc52e, 0, .58, 0), part(RB(.09, .025, .62, .01), 0xff4f9a, 0, .58, 0)],
  antenne: c => [part(CY(.018, .018, .34, 6), 0xd8d8d8, 0, .38, 0), part(SPH(.075), c, 0, .58, 0)],
  haut: c => [part(CY(.36, .37, .035, 22), c, 0, .24, 0), part(CY(.24, .22, .4, 20), c, 0, .44, 0), part(CY(.226, .226, .07, 20), 0xc99a3f, 0, .3, 0)],
  couronne: c => [part(CY(.27, .24, .13, 20), c, 0, .29, 0), ...[0, 1, 2, 3, 4, 5].map(i => part(new THREE.ConeGeometry(.065, .15, 6), c, Math.cos(i * 1.047) * .24, .41, Math.sin(i * 1.047) * .24))],
  papier: c => [part(new THREE.ConeGeometry(.36, .4, 4), c, 0, .4, 0, 0, .785, 0), part(RB(.56, .1, .56, .02), 0xf3ede0, 0, .24, 0)],
};
const wood = 0xa8713f, steel = 0x9fb0bd, dark = 0x2c3e4a, brass = 0xd6a545;
export const TOOL_MESH = {
  marteau: () => [part(CY(.045, .05, .95), wood, 0, .38, 0), part(RB(.58, .3, .3, .05), steel, 0, .88, 0), part(CY(.19, .19, .08, 16), 0xe8553a, .32, .88, 0, 0, 0, 1.57), part(CY(.19, .19, .08, 16), 0xe8553a, -.32, .88, 0, 0, 0, 1.57)],
  pelle: () => [part(CY(.04, .045, 1.0), wood, 0, .4, 0), part(RB(.3, .36, .05, .04), steel, 0, 1.02, .02), part(new THREE.ConeGeometry(.08, .42, 6), 0x7f919e, 0, .82, -.22, -1.4, 0, 0), part(CY(.02, .02, .26), wood, 0, -.1, 0, 0, 0, 1.57)],
  canon: () => [part(CY(.15, .19, .95, 16), dark, 0, .1, .38, 1.57), part(CY(.2, .2, .1, 16), brass, 0, .1, .84, 1.57), part(CY(.21, .21, .08, 16), brass, 0, .1, .2, 1.57), part(SPH(.2), dark, 0, .1, -.06), part(RB(.1, .22, .12, .03), wood, 0, -.12, .1)],
  bombe: () => [part(SPH(.22), 0x252a30, 0, .16, .1), part(CY(.07, .07, .08), brass, 0, .39, .1), part(SPH(.05), 0xff5030, 0, .46, .1)],
  grappin: () => [part(RB(.2, .22, .5, .05), 0x3b6f8c, 0, .06, .16), part(CY(.13, .13, .14, 16), 0xc9a56b, .0, .02, -.02, 0, 0, 1.57), part(new THREE.ConeGeometry(.07, .24, 5), steel, 0, .08, .52, 1.57), ...[0, 1, 2].map(i => part(CY(.02, .02, .2), steel, Math.cos(i * 2.09) * .08, .08 + Math.sin(i * 2.09) * .08, .48, 1.0, 0, 0))],
  gravite: () => [part(RB(.22, .24, .46, .07), 0x4b3a86, 0, .06, .1), part(new THREE.TorusGeometry(.17, .035, 8, 18), 0xb58cff, 0, .08, .4), part(new THREE.TorusGeometry(.12, .03, 8, 18), 0xe0ccff, 0, .08, .54), part(SPH(.075), 0xf2e8ff, 0, .08, .4)],
  laser: () => [part(RB(.16, .2, .56, .05), 0xf4efe4, 0, .06, .16), part(CY(.05, .07, .3, 12), 0xe8553a, 0, .08, .55, 1.57), part(CY(.1, .1, .16, 14), dark, 0, .2, .02), part(RB(.03, .06, .4, .01), 0xff6a3c, .09, .08, .16)],
  boule: () => [part(RB(.34, .2, .22, .05), 0xffc52e, 0, .1, .08), part(CY(.025, .025, .22), dark, -.08, .26, .08), part(CY(.025, .025, .22), dark, .08, .26, .08), part(SPH(.045), 0xe8553a, -.08, .38, .08), part(SPH(.045), 0x35b8c9, .08, .38, .08)],
  dynamite: () => [...[-.09, 0, .09].map((x, i) => part(CY(.055, .055, .4, 10), 0xe23b2e, x, .16 + (i === 1 ? .05 : 0), .08)), part(RB(.32, .07, .15, .02), 0xf6e7c4, 0, .16, .08), part(CY(.012, .012, .16), 0xd9c28a, 0, .44, .08)],
  truelle: () => [part(CY(.035, .04, .3), wood, 0, .08, 0), part(RB(.24, .03, .36, .015), steel, 0, .26, .16)],
};

export const pico = { pico: true, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, ground: false, air: 0, stun: 0, body: null, safe: { x: 0, y: 1, z: 0 }, aimT: 0, mode: 'idle', swing: 0, heavy: 0, tool: 'marteau', speedK: 1, frozen: false, hidden: false, face: 'ok' };
let root, bodyG, head, armL, armR, legL, legR, hand, key, faceC, faceT, faceX, toolM = null, hatM, phase = 0, squash = 0, blink = 2, stepAcc = 0, noGround = 0, buf = 0, coy = 0, eyeCol = '#7fe9ff', trail;
const RH = .95, IW = new THREE.Vector3();

function drawFace(f) {
  if (faceC.f === f + eyeCol) return; faceC.f = f + eyeCol; const x = faceX; x.fillStyle = '#10202a'; x.fillRect(0, 0, 128, 88); x.fillStyle = x.strokeStyle = eyeCol; x.lineWidth = 9; x.lineCap = x.lineJoin = 'round'; const e = (cx) => { x.beginPath();
    if (f === 'ok') { x.roundRect(cx - 11, 22, 22, 36, 11); x.fill(); } else if (f === 'blink') { x.moveTo(cx - 12, 42); x.lineTo(cx + 12, 42); x.stroke(); } else if (f === 'joie') { x.arc(cx, 50, 14, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); } else if (f === 'effort') { const s = cx < 64 ? 1 : -1; x.moveTo(cx - 11 * s, 28); x.lineTo(cx + 9 * s, 40); x.lineTo(cx - 11 * s, 52); x.stroke(); } else if (f === 'oh') { x.arc(cx, 40, 17, 0, 7); x.stroke(); } else if (f === 'sonne') { x.moveTo(cx - 11, 29); x.lineTo(cx + 11, 51); x.moveTo(cx + 11, 29); x.lineTo(cx - 11, 51); x.stroke(); } else if (f === 'triste') { const s = cx < 64 ? 1 : -1; x.moveTo(cx - 12, 40 + 6 * s); x.lineTo(cx + 12, 40 - 6 * s); x.stroke(); } }; e(38); e(90);
  if (f === 'joie') { x.lineWidth = 6; x.beginPath(); x.arc(64, 58, 11, .3, 2.84); x.stroke(); } faceT.needsUpdate = true;
}
export function setSkin(id) {
  const s = SKINS[id] || SKINS.chantier; eyeCol = s.eye || '#7fe9ff'; for (const [g, m] of [[bodyG, 0], [head, 0], [armL, 0], [armR, 0], [legL, 0], [legR, 0]]) for (const c of [...g.children]) if (c.isMesh && c.userData.sk) { g.remove(c); c.geometry.dispose(); }
  const add = (g, ...p) => { const m = meshOf(...p); m.userData.sk = 1; g.add(m); };
  add(bodyG, part(RB(.62, .5, .46, .13), s.a, 0, .02, 0), part(RB(.44, .26, .04, .02), s.b, 0, .04, .23), part(RB(.6, .1, .47, .04), s.c, 0, -.2, 0), part(CY(.05, .05, .03, 12), 0xe8553a, -.12, .08, .255, 1.57), part(CY(.05, .05, .03, 12), brass, .02, .08, .255, 1.57), part(RB(.12, .03, .03, .01), s.c, .13, -.01, .255), part(CY(.13, .13, .08, 14), s.c, 0, .27, 0));
  add(head, part(RB(.6, .42, .48, .14), s.b, 0, 0, 0), part(RB(.5, .32, .05, .05), s.c, 0, 0, .225), part(CY(.07, .07, .05, 12), s.a, .31, -.01, 0, 0, 0, 1.57), part(CY(.07, .07, .05, 12), s.a, -.31, -.01, 0, 0, 0, 1.57));
  if (hatM) head.remove(hatM); hatM = meshOf(...HATS[s.hat](s.hc)); head.add(hatM);
  for (const a of [armL, armR]) add(a, part(SPH(.1), s.c, 0, 0, 0), part(CY(.055, .05, .28), s.c, 0, -.15, 0), part(RB(.17, .15, .17, .05), s.a, 0, -.33, 0));
  for (const l of [legL, legR]) add(l, part(CY(.06, .06, .2), s.c, 0, -.06, 0), part(RB(.21, .13, .32, .05), s.a, 0, -.2, .04)); faceC.f = '';
}
export function setToolMesh(id) { if (toolM) { hand.remove(toolM); toolM.geometry.dispose(); toolM = null; } const f = TOOL_MESH[id]; if (f) { toolM = meshOf(...f()); hand.add(toolM); } pico.tool = id; }
export function initPico() {
  root = new THREE.Group(); bodyG = new THREE.Group(); head = new THREE.Group(); armL = new THREE.Group(); armR = new THREE.Group(); legL = new THREE.Group(); legR = new THREE.Group(); hand = new THREE.Group(); key = meshOf(part(CY(.03, .03, .14), brass, 0, 0, -.07, 1.57), part(new THREE.TorusGeometry(.08, .025, 6, 14), brass, .09, 0, -.15), part(new THREE.TorusGeometry(.08, .025, 6, 14), brass, -.09, 0, -.15));
  bodyG.position.y = .56; head.position.set(0, .52, 0); armL.position.set(.38, .16, 0); armR.position.set(-.38, .16, 0); legL.position.set(.16, .28, 0); legR.position.set(-.16, .28, 0); hand.position.set(0, -.34, .02); hand.rotation.x = 1.5; key.position.set(0, .02, -.24);
  armR.add(hand); bodyG.add(head, armL, armR, key); root.add(bodyG, legL, legR); scene.add(root);
  faceC = document.createElement('canvas'); faceC.width = 128; faceC.height = 88; faceX = faceC.getContext('2d'); faceT = new THREE.CanvasTexture(faceC); faceT.colorSpace = THREE.SRGBColorSpace; const fm = new THREE.Mesh(new THREE.PlaneGeometry(.44, .28), new THREE.MeshBasicMaterial({ map: faceT })); fm.position.z = .252; head.add(fm);
  setSkin('chantier'); setToolMesh('marteau'); drawFace('ok');
}
// Pico est léger : il bute contre un bloc posé au lieu de pousser l'escalier que le joueur vient de construire.
const PDENS = .8;
export function placePico(p, yaw = Math.PI) {
  if (pico.body && byCol.get(pico.col?.handle) === pico) { world.removeRigidBody(pico.body); byCol.delete(pico.col.handle); }
  pico.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + RH, p.z).lockRotations().setCanSleep(false).setCcdEnabled(true));
  pico.col = world.createCollider(R.ColliderDesc.capsule(.22, .34).setDensity(PDENS).setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0).setCollisionGroups(groups(GR.PICO, GR.TERRAIN | GR.BLOCK)).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(400), pico.body);
  byCol.set(pico.col.handle, pico); pico.body.userData = pico; Object.assign(pico, { x: p.x, y: p.y + RH, z: p.z, vx: 0, vy: 0, vz: 0, yaw, stun: 0, ground: false, zip: null }); pico.safe = { x: p.x, y: p.y, z: p.z }; noGround = 0;
}
export function respawn(silent) { const s = pico.safe; pico.body.setTranslation({ x: s.x, y: s.y + RH + .6, z: s.z }, true); pico.body.setLinvel({ x: 0, y: 0, z: 0 }, true); pico.zip = null; pico.x = s.x; pico.y = s.y + RH; pico.z = s.z; if (!silent) { FX.ring({ x: s.x, y: s.y, z: s.z }, 1.6, 0x7fe9ff); SND.bonk(); emit('respawn'); } }
const ballS = () => (ballS.s ||= new R.Ball(.24)), DOWN = { x: 0, y: -1, z: 0 }, UP = { x: 0, y: 1, z: 0 }; let hang = 0;
export function hitPico(b) { // un bloc lourd tombe sur Pico
  const rx = b.vx - pico.vx, ry = b.vy - pico.vy, rz = b.vz - pico.vz, rel = Math.hypot(rx, ry, rz); if (rel < 6.5 || b.mass < 2 || pico.stun > 0 || pico.zip) return;
  pico.stun = .75; SND.bonk(); shake(.35); FX.sparks({ x: pico.x, y: pico.y + .7, z: pico.z }, null, 10); pico.body.setLinvel({ x: pico.vx + clamp(rx, -6, 6), y: 3.2, z: pico.vz + clamp(rz, -6, 6) }, true); emit('vib', 60); emit('bonk');
}
export function physPico(dt) { // appelé à chaque sous-pas
  const b = pico.body; if (!b || pico.frozen) return; const v = b.linvel(), t = b.translation(); let vx = v.x, vy = v.y, vz = v.z; noGround -= dt;
  const was = pico.ground; const h = world.castShape(t, ID, DOWN, ballS(), 0, 1.15, true, undefined, groups(0xffff, GR.TERRAIN | GR.BLOCK), undefined, b);
  const gd = h ? (h.time_of_impact ?? h.timeOfImpact ?? h.toi ?? 0) + .24 : 9; pico.gd = gd; let gx = 0, gz = 0; const ob = h && byCol.get(h.collider.handle); pico.on = ob || null;
  pico.ground = noGround <= 0 && gd < RH + (was ? .34 : .06) && !pico.zip;
  if (pico.ground) { const e = RH - gd, up = ob && !ob.fixed ? ob.vy || 0 : 0; vy = clamp(e * 15, -7, 8) + clamp(up, -4, 4); if (ob && !ob.fixed && !ob.debris) { gx = ob.vx; gz = ob.vz; if (ob.kin && ob.spin) { gx += ob.spin * (t.z - ob.z); gz -= ob.spin * (t.x - ob.x); } if (Math.hypot(gx, gz) > 9) gx = gz = 0; if (ob.press) ob.body.applyImpulseAtPoint({ x: 0, y: -90 * dt, z: 0 }, { x: t.x, y: ob.y, z: t.z }, true); } if (ob?.belt) { gx += ob.belt.x; gz += ob.belt.z; } coy = .12; if (!was) { const k = clamp(-pico.vy / 14, 0, 1); squash = -.12 - k * .25; if (k > .25) { SND.land(k); FX.dust({ x: t.x, y: t.y - .85, z: t.z }, 2 + k * 5, { col: 0xd8cdb8, a: .35 }, .6); } emit('land', k); } }
  else { coy -= dt; if (vy < 0) vy -= 9 * dt; if (!I.jump && vy > 3 && !pico.launch) vy -= 26 * dt; }
  if (pico.zip) { const z = pico.zip, dx = z.x - t.x, dy = z.y - t.y, dz = z.z - t.z, l = Math.hypot(dx, dy, dz) || 1; z.t = (z.t || 0) + dt; const sp = Math.min(24, 8 + z.t * 40); vx = dx / l * sp; vy = dy / l * sp; vz = dz / l * sp; if (l < 1.3 || z.t > 1.8) { pico.zip = null; vy = 7; vx *= .25; vz *= .25; emit('zipEnd'); } b.setLinvel({ x: vx, y: vy, z: vz }, true); return; }
  if (pico.stun > 0) pico.stun -= dt;
  else {
    const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), sp = 6.6 * pico.speedK, wx = (I.mx * c + I.my * s) * sp + gx, wz = (-I.mx * s + I.my * c) * sp + gz, ac = (hang > .2 ? 9 : pico.ground ? 75 : 26) * dt, dx = wx - vx, dz = wz - vz, l = Math.hypot(dx, dz), k = l > ac ? ac / l : 1; vx += dx * k; vz += dz * k;
    buf -= dt; if (buf > 0 && coy > 0) { vy = 9.5; noGround = .2; coy = 0; buf = 0; pico.ground = false; squash = .22; SND.jump(); pico.launch = false; FX.dust({ x: t.x, y: t.y - .85, z: t.z }, 3, { col: 0xd8cdb8, a: .3 }, .5); }
  }
  // Rattrapage de rebord : en l'air, contre une arête à hauteur de taille, Pico se hisse.
  const im = Math.hypot(I.mx, I.my); hang -= dt;
  if (!pico.ground && im > .35 && vy < 4.5 && pico.stun <= 0 && !pico.launch) {
    const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), ux = (I.mx * c + I.my * s) / im, uz = (-I.mx * s + I.my * c) / im; let top = null;
    for (const k of [.5, .85]) { const q = raycast({ x: t.x + ux * k, y: t.y + .15, z: t.z + uz * k }, DOWN, .95, GR.TERRAIN | GR.BLOCK); if (q && q.t > .02 && q.ny > .75 && !q.obj?.debris) { top = q; break; } }
    if (top && top.t > .45 && !raycast(t, UP, 1.1, GR.TERRAIN | GR.BLOCK)) { const rise = top.y + RH - t.y; if (rise > .1) { vy = Math.max(vy, 2.6 + rise * 4.2); if (hang <= 0) { SND.step?.(); squash = .16; } hang = .3; } }
  }
  if (pico.ground) pico.launch = false; b.setLinvel({ x: vx, y: vy, z: vz }, true);
}
const armTo = (g, x, z, k, dt) => { g.rotation.x = damp(g.rotation.x, x, k, dt); g.rotation.z = damp(g.rotation.z, z, k, dt); };
export function updatePico(dt, rdt) {
  if (I.jumpP) buf = .16; if (!pico.body) return; root.visible = !pico.hidden;
  const t = pico.body.translation(), v = pico.body.linvel(); pico.x = t.x; pico.y = t.y; pico.z = t.z; pico.vx = v.x; pico.vy = v.y; pico.vz = v.z;
  if (pico.ground && pico.on?.fixed && !pico.on.belt && pico.air < .01 && !pico.on.noSafe) { pico.sT = (pico.sT || 0) + dt; if (pico.sT > .35) { pico.safe = { x: t.x, y: t.y - RH, z: t.z }; pico.sT = 0; } } else pico.sT = 0; pico.air = pico.ground ? 0 : pico.air + dt;
  const wet = water.on && t.y - .7 < water.y && water.test(t.x, t.z); if ((wet || t.y < -5) && !pico.frozen && G.mode === 'jeu') { if (wet) { FX.splash(pico, 2); SND.splash(.8, pico); } respawn(); return; }
  // orientation
  const sp = Math.hypot(v.x - (pico.on?.vx || 0) * 0, v.z), mv = Math.hypot(I.mx, I.my) > .08 && pico.stun <= 0; pico.aimT -= dt; let ty = pico.yaw; if (pico.aimT > 0) ty = pico.aimYaw ?? cam.yaw + Math.PI; else if (mv) ty = cam.yaw + Math.atan2(I.mx, I.my); pico.yaw += angDiff(pico.yaw, ty) * (1 - Math.exp(-(pico.aimT > 0 ? 22 : 13) * dt));
  root.position.set(t.x, t.y - RH, t.z); root.rotation.y = pico.yaw;
  // animation
  const run = clamp(sp / 6, 0, 1) * (mv ? 1 : .3); phase += dt * (6 + sp * 1.9) * (pico.ground ? 1 : .4); const s = Math.sin(phase), c = Math.cos(phase); squash = damp(squash, 0, 11, dt); const sq = 1 + squash;
  legL.rotation.x = pico.ground ? s * .95 * run : .5; legR.rotation.x = pico.ground ? -s * .95 * run : -.35; legL.position.y = .28 + (pico.ground ? Math.max(0, c) * .1 * run : .06); legR.position.y = .28 + (pico.ground ? Math.max(0, -c) * .1 * run : 0);
  bodyG.position.y = .56 + (pico.ground ? Math.abs(c) * .06 * run + Math.sin(G.time * 2.2) * .008 : .02); bodyG.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); bodyG.rotation.x = damp(bodyG.rotation.x, run * .16 + (pico.stun > 0 ? .3 : 0), 10, dt); bodyG.rotation.z = Math.sin(phase) * .05 * run + (pico.stun > 0 ? Math.sin(G.time * 22) * .12 : 0); head.rotation.x = clamp(pico.aimT > 0 ? cam.pitch * .6 : 0, -.5, .5) - run * .1; head.rotation.y = Math.sin(G.time * .9) * .1 * (1 - run); head.position.y = .52 + Math.sin(phase * 2) * .015 * run; key.rotation.z += dt * (1.2 + sp * .9);
  armTo(armL, pico.ground ? -s * .8 * run : -2.2, .16, 14, dt);
  // bras droit selon l'outil
  const W = pico.swing; if (W > 0) { pico.swing = Math.max(0, W - rdt / (pico.swingDur || .26)); const k = 1 - pico.swing; const hv = pico.heavy; const a = k < .32 ? lerp(-2.5 - hv * .4, .35, (k / .32) ** 1.6) : lerp(.35, -.5, (k - .32) / .68); armR.rotation.x = a; armR.rotation.z = -.1; bodyG.rotation.x += k < .32 ? -.2 + k * 1.8 : .4 * (1 - k); bodyG.rotation.y = lerp(.45, -.3, Math.min(1, k * 3)) * (1 - k); }
  else { bodyG.rotation.y = damp(bodyG.rotation.y, 0, 10, dt); if (pico.charge > 0) { armR.rotation.x = damp(armR.rotation.x, -2.3 - pico.charge * .6, 16, dt); armR.rotation.z = Math.sin(G.time * 46) * .05 * pico.charge; bodyG.rotation.y = damp(bodyG.rotation.y, .5, 10, dt); } else if (pico.aimT > 0 || pico.hold) armTo(armR, -1.45 + clamp(cam.pitch, -.6, .9) * .8 + (pico.recoil || 0) * .9, 0, 22, dt); else armTo(armR, (pico.ground ? s * .7 * run : -.9) - .35, -.12, 14, dt); }
  hand.rotation.x = damp(hand.rotation.x, pico.gun ? 0 : 1.5, 16, dt); if (pico.gun) hand.rotation.x = 1.45; pico.recoil = damp(pico.recoil || 0, 0, 12, dt);
  blink -= rdt; if (blink < -.12) blink = rand(1.6, 4.5); drawFace(pico.stun > 0 ? 'sonne' : pico.mood && pico.moodT > 0 ? pico.mood : pico.charge > .2 || W > .5 ? 'effort' : !pico.ground && v.y < -9 ? 'oh' : blink < 0 ? 'blink' : 'ok'); if (pico.moodT > 0) pico.moodT -= rdt;
  if (pico.ground && run > .4) { stepAcc += sp * dt; if (stepAcc > 1.7) { stepAcc = 0; SND.step(pico.on?.mat?.snd === 'wood' ? 'wood' : 'stone', pico); if (Math.random() < .5) FX.dust({ x: t.x, y: t.y - .85, z: t.z }, 1, { col: 0xd8cdb8, a: .22 }, .4); } }
}
export const mood = (m, t = 1) => { pico.mood = m; pico.moodT = t; };
export const muzzle = (o = {}) => { hand.getWorldPosition(IW); o.x = IW.x; o.y = IW.y; o.z = IW.z; return o; };
export const picoRoot = () => root;
