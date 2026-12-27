// Mode construction : fantôme aimanté, pièces, matériaux, colle, cordes, jouets.
import * as THREE from 'three';
import { G, clamp, damp, emit, lerp } from './state.js';
import { scene } from './render.js';
import { MATS } from './mats.js';
import { R, GR, overlap } from './physics.js';
import { spawn, remove, glue, rope, wakeAround, list } from './blocks.js';
import { cam, aim } from './cam.js';
import { pico } from './pico.js';
import { FX, drawCable } from './fx.js';
import { SND } from './audio.js';
import { vib, shake } from './juice.js';
import { I } from './input.js';

// Chaque orientation = [largeur, hauteur, profondeur] ; ry pour les rampes.
export const PIECES = {
  brique:  { name: 'Bloc long', o: [[2, 1, 1], [1, 1, 2], [1, 2, 1]] },
  cube:    { name: 'Cube', o: [[1, 1, 1]] },
  planche: { name: 'Planche', o: [[1.5, .25, 4], [4, .25, 1.5], [1.5, 4, .25], [.25, 4, 1.5]] },
  poutre:  { name: 'Poutre', o: [[.5, .5, 6], [6, .5, .5], [.5, 6, .5]] },
  pilier:  { name: 'Pilier', o: [[1, 3, 1], [3, 1, 1], [1, 1, 3]] },
  marche:  { name: 'Marche', o: [[2, .5, 1], [1, .5, 2]] },
  rampe:   { name: 'Rampe', s: 'wedge', o: [[2, 1, 2, 0], [2, 1, 2, Math.PI / 2], [2, 1, 2, Math.PI], [2, 1, 2, -Math.PI / 2]] },
  dalle:   { name: 'Dalle', o: [[3, .5, 3], [3, 3, .5], [.5, 3, 3]] },
  rondin:  { name: 'Colonne', s: 'cyl', o: [[1, 2, 1]] },
  corde:   { name: 'Corde', rope: 1, o: [[.2, .2, .2]] },
};
export const B = { on: false, piece: 'brique', mat: 'bois', rot: 0, glue: false, ok: false, need: 1, toy: null, a: null, free: false, mats: ['bois'], manual: false, mag: null };
const hist = []; let ghost, gm = {}, dot, cd = 0, last = '', sm = new THREE.Vector3(), vis = false, ring;
const gp = { x: 0, y: 0, z: 0 };
export function initBuild() {
  const mk = g => { const m = new THREE.Group(), f = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: .34, depthWrite: false })), l = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ transparent: true, opacity: .95 })); m.add(f, l); m.visible = false; m.renderOrder = 4; scene.add(m); return m; };
  const w = new THREE.BufferGeometry(), v = []; const t = (...p) => p.forEach(q => v.push(...q)); const A = [-.5, -.5, .5], Bb = [.5, -.5, .5], C = [.5, -.5, -.5], D = [-.5, -.5, -.5], E = [-.5, .5, -.5], F = [.5, .5, -.5]; t(A, Bb, F, A, F, E, C, D, E, C, E, F, Bb, C, F, D, A, E, A, D, C, A, C, Bb); w.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  gm = { box: mk(new THREE.BoxGeometry(1, 1, 1)), wedge: mk(w), cyl: mk(new THREE.CylinderGeometry(.5, .5, 1, 16)) };
  ring = new THREE.Mesh(new THREE.TorusGeometry(1, .06, 6, 32), new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: .85 })); ring.rotation.x = Math.PI / 2; ring.visible = false; scene.add(ring);
}
export const dims = () => { const p = PIECES[B.piece]; return p.o[B.rot % p.o.length]; };
export const cost = () => { if (B.toy || B.free) return 0; const p = PIECES[B.piece]; if (p.rope) return 1; const [w, h, d] = p.o[0]; return Math.max(1, Math.round(w * h * d * (p.s === 'wedge' ? .5 : 1) * .7)); };
export function rotate() { const n = PIECES[B.piece].o.length; B.rot = (B.rot + 1) % n; SND.roll(); vib(8); }
export function setPiece(p) { B.toy = null; B.manual = false; B.mag = null; B.piece = p; B.rot = 0; B.a = null; }
/** Rotation par défaut utile : les pièces longues pointent dans l'axe du regard. */
export function autoRot() { const p = PIECES[B.piece]; if (!['planche', 'poutre', 'brique', 'marche', 'rampe'].includes(B.piece) || B.manual) return; const s = Math.abs(Math.sin(cam.yaw)) > .707; if (B.piece === 'rampe') { B.rot = ((Math.round(cam.yaw / (Math.PI / 2)) % 4) + 4) % 4; B.rot = [0, 1, 2, 3][B.rot]; return; } if (B.piece === 'planche' || B.piece === 'poutre') B.rot = s ? 1 : 0; else B.rot = s ? 1 : 0; }

const BXF = (w, h, d, s) => new R.Cuboid(Math.max(.05, w / 2 - s), Math.max(.05, h / 2 - s), Math.max(.05, d / 2 - s));
const hits = (p, w, h, d, s = .045) => overlap(p, BXF(w, h, d, s), GR.TERRAIN | GR.BLOCK | GR.PICO).filter(b => b.pico || (!b.debris && !b.proj));
const snap = (c, half, ref) => ref + Math.round((c - half - ref) * 2) / 2 + half;
const straight = b => { const m = Math.max(Math.abs(b.qx), Math.abs(b.qy), Math.abs(b.qz), Math.abs(b.qw)); return m > .9985; };
function solve() {
  if (B.mag && B.piece === 'cube') { Object.assign(gp, { x: B.mag.x, y: B.mag.y, z: B.mag.z }); return !hits(gp, 1, 1, 1, .12).length; }
  const [w, h, d] = dims(); let ok = false; const feet = pico.y - .95; let px = aim.x, py = aim.y, pz = aim.z, nx = aim.nx, ny = aim.ny, nz = aim.nz, o = aim.obj, far = aim.dist;
  // Au-dessus du vide : on propose la pièce à hauteur des pieds, posée depuis le bord.
  const long = Math.max(w, d) >= 2 && h < 1.1; if (long && aim.dy < -.04 && (!aim.hit || aim.y < feet - .9)) {
    const t = (feet + .1 - camY()) / aim.dy, dx = camX() + aim.dx * t - pico.x, dz = camZ() + aim.dz * t - pico.z, dd = Math.hypot(dx, dz) || 1;
    // on part du point visé et on revient vers Pico jusqu'à trouver un appui
    if (t > 0) for (let r = Math.min(dd, 7); r > .4; r -= .5) for (const up of [0, .1, .2, .3, .5]) { const p = { x: snap(pico.x + dx / dd * r, w / 2, 0), y: feet + h / 2 + up + .01, z: snap(pico.z + dz / dd * r, d / 2, 0) }; if (hits(p, w, h, d).length) continue; const sup = overlap({ x: p.x, y: p.y - .13, z: p.z }, BXF(w, h, d, .02), GR.TERRAIN | GR.BLOCK).filter(b => !b.debris); if (sup.length || (B.glue && overlap(p, BXF(w, h, d, -.06), GR.BLOCK).some(b => !b.debris))) { Object.assign(gp, p); return true; } break; }
  }
  if (!aim.hit || far > 13) return null;
  let rx = 0, ry = 0, rz = 0; if (o && !o.fixed && o.blk && straight(o)) { rx = o.x - ext(o, 0); rz = o.z - ext(o, 2); ry = o.y - ext(o, 1); }
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  // Viser le haut d'un bloc sur le côté = empiler dessus : on peut monter une tour depuis le sol.
  if (o && o.blk && !o.fixed && ay < .5 && straight(o)) { const top = o.y + ext(o, 1); if (py > top - Math.min(.42, ext(o, 1) * .7)) { const mw = Math.max(0, ext(o, 0) - w / 2), md = Math.max(0, ext(o, 2) - d / 2), p = { x: o.x + clamp(Math.round((px - o.x) * 2) / 2, -mw, mw), y: top + h / 2 + .005, z: o.z + clamp(Math.round((pz - o.z) * 2) / 2, -md, md) }; if (!hits(p, w, h, d).length) { Object.assign(gp, p); return true; } } }
  if (ay >= ax && ay >= az) { gp.x = snap(px, w / 2, rx); gp.z = snap(pz, d / 2, rz); gp.y = py + Math.sign(ny || 1) * h / 2 + (ny > 0 ? .005 : -.005); }
  else if (ax > az) { gp.x = px + Math.sign(nx) * (w / 2 + .01); gp.y = Math.max(snap(py, h / 2, ry), h / 2); gp.z = snap(pz, d / 2, rz); if (o && !o.fixed && Math.abs(ext(o, 2) - d / 2) < .01 && Math.abs(gp.z - o.z) < .6) gp.z = o.z; if (o && !o.fixed && Math.abs(ext(o, 1) - h / 2) < .01 && Math.abs(gp.y - o.y) < .6) gp.y = o.y; }
  else { gp.z = pz + Math.sign(nz) * (d / 2 + .01); gp.y = Math.max(snap(py, h / 2, ry), h / 2); gp.x = snap(px, w / 2, rx); if (o && !o.fixed && Math.abs(ext(o, 0) - w / 2) < .01 && Math.abs(gp.x - o.x) < .6) gp.x = o.x; if (o && !o.fixed && Math.abs(ext(o, 1) - h / 2) < .01 && Math.abs(gp.y - o.y) < .6) gp.y = o.y; }
  for (let i = 0; i < 9; i++) { const H = hits(gp, w, h, d); if (!H.length) { ok = true; break; } gp.y += H.some(b => b.pico) && H.length === 1 ? .5 : .25; } return ok;
}
function ext(o, k) { const r = [[o.w, 0, 0], [0, o.h, 0], [0, 0, o.d]].map(v => { const q = new THREE.Vector3(...v).applyQuaternion(new THREE.Quaternion(o.qx, o.qy, o.qz, o.qw)); return Math.abs([q.x, q.y, q.z][k]); }); return (r[0] + r[1] + r[2]) / 2; }
let cv = null; export const setCamPos = c => { cv = c; }; const camX = () => cv.x, camY = () => cv.y, camZ = () => cv.z;

export function place() {
  if (B.toy) { if (!aim.hit || aim.dist > 40) { SND.bad(); return; } B.toy.make({ x: aim.x, y: aim.y, z: aim.z }, cam.yaw); SND.place('wood', aim); vib(20); FX.ring(aim, 2, 0x7fe9ff); emit('toy'); return; }
  const c = cost(), P = PIECES[B.piece];
  if (P.rope) { if (!aim.hit || aim.dist > 18) { SND.bad(); return; } const e = { b: aim.obj, p: { x: aim.x, y: aim.y, z: aim.z } }; if (!B.a || B.a.b.dead) { B.a = e; SND.stick(aim); FX.ring(aim, .6, 0xffd77a); vib(12); return; } const l = Math.hypot(e.p.x - B.a.p.x, e.p.y - B.a.p.y, e.p.z - B.a.p.z); if (e.b === B.a.b || l > 16 || l < .4) { SND.bad(); B.a = null; return; } if (!B.free && G.stock < c) { SND.bad(); emit('noStock'); return; } if (!B.free) G.stock -= c; rope(B.a.b, B.a.p, e.b, e.p, 1.01); SND.hook(aim); vib(18); B.a = null; emit('built', null); return; }
  if (!B.ok) { SND.bad(); return; } if (!B.free && G.stock < c) { SND.bad(); emit('noStock'); return; }
  const o = dims(), [w, h, d] = o; if (hits(gp, w, h, d, B.mag ? .12 : .045).length) { SND.bad(); return; } const b = spawn({ m: B.mat, s: P.s, x: gp.x, y: gp.y, z: gp.z, w: w - .012, h: h - .006, d: d - .012, ry: o[3] || 0, built: true, g: 'pico' }); if (!b) { SND.bad(); emit('full'); return; }
  b.st = null; b.grow = .22; if (!B.free) G.stock -= c; b.cost = c; hist.push(b); if (hist.length > 60) hist.shift();
  const near = overlap({ x: b.x, y: b.y, z: b.z }, BXF(w, h, d, -.05), GR.TERRAIN | GR.BLOCK).filter(k => k !== b && !k.debris && !k.proj && k.blk);
  if (B.glue) { let n = 0; for (const k of near) if (n < 6) { glue(b, k, 260); n++; } if (n) { SND.glue(b); FX.sparks(b, null, 4); } }
  // Sans colle, l'aimant tient quand même un bloc bien appuyé : assez pour grimper, trop peu pour un coup de marteau. En porte-à-faux, il faut coller.
  else if (overlap({ x: b.x, y: b.y - h / 2 - .03, z: b.z }, BXF(.3, .12, .3, 0), GR.TERRAIN | GR.BLOCK).some(k => k !== b && !k.debris)) { let n = 0; for (const k of near) if (n < 5 && (k.built || k.fixed)) { glue(b, k, 42, true); n++; } }
  SND.place(b.mat.snd, b); vib(14); shake(.045); FX.dust({ x: b.x, y: b.y - h / 2, z: b.z }, 3, { w, h: .1, d, col: 0xe8dcc4, a: .4 }, .5); if (G.stats) G.stats.built++; emit('built', b);
}
export function undo() { while (hist.length) { const b = hist.pop(); if (b.dead) continue; FX.dust(b, 3, b, .5); if (!B.free) G.stock += b.cost || 0; remove(b); SND.extract(b); vib(10); return true; } SND.bad(); return false; }
export const clearHist = () => { hist.length = 0; B.a = null; };
export function updateBuild(dt, rdt, on) {
  for (const k in gm) gm[k].visible = false; ring.visible = false; if (!on) { vis = false; return; } cd -= rdt; if (!B.toy) autoRot();
  pico.aimT = .3; pico.aimYaw = Math.atan2(aim.x - pico.x, aim.z - pico.z);
  if (B.toy) { if (aim.hit) { ring.visible = true; ring.position.set(aim.x, aim.y + .08, aim.z); const r = B.toy.r || 1.5; ring.scale.setScalar(r * (1 + Math.sin(G.time * 5) * .03)); } if (I.actP) place(); return; }
  if (PIECES[B.piece].rope) { if (aim.hit) { ring.visible = true; ring.position.set(aim.x, aim.y + .05, aim.z); ring.scale.setScalar(.3); if (B.a && !B.a.b.dead) drawCable(B.a.p, aim, .06, 0xffe08a, .1, 5); } if (I.actP) place(); return; }
  const r = solve(); B.ok = !!r; const P = PIECES[B.piece], g = gm[P.s || 'box'];
  if (r !== null) { const o = dims(); if (!vis) sm.set(gp.x, gp.y, gp.z); vis = true; sm.x = damp(sm.x, gp.x, 26, rdt); sm.y = damp(sm.y, gp.y, 26, rdt); sm.z = damp(sm.z, gp.z, 26, rdt); g.visible = true; g.position.copy(sm); g.scale.set(o[0], o[1], o[2]).multiplyScalar(1 + Math.sin(G.time * 6) * .006); g.rotation.set(0, o[3] || 0, 0); const ok = B.ok && (B.free || G.stock >= cost()), c = ok ? B.glue ? 0xffc52e : 0x7fe9ff : 0xff5a4a; g.children[0].material.color.set(c); g.children[1].material.color.set(c); } else vis = false;
  const key = `${gp.x.toFixed(1)},${gp.y.toFixed(1)},${gp.z.toFixed(1)}`; if (I.actP) { place(); cd = .38; last = key; } else if (I.act && cd <= 0 && B.ok && key !== last) { place(); cd = .16; last = key; }
}
