// Caméra : orbite par-dessus l'épaule, secousses, zooms d'impact, plans de cinématique, visée.
import * as THREE from 'three';
import { G, clamp, damp, lerp, easeInOut, angDiff } from './state.js';
import { camera } from './render.js';
import { raycast, GR } from './physics.js';
export const cam = { yaw: 0, pitch: .32, dist: 8.2, want: 8.2, tx: 0, ty: 1.5, tz: 0, trauma: 0, shakeK: 1, fovKick: 0, cine: null, side: 1, aimT: 0, fov: 56 };
const T = new THREE.Vector3(), D = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
export const shake = (k, p) => { if (p) { const d = camera.position.distanceTo(T.set(p.x, p.y, p.z)); k *= 1 / (1 + Math.max(0, d - 9) * .06); } cam.trauma = Math.min(1, Math.max(cam.trauma, 0) + k); };
export const kick = k => { cam.fovKick = Math.max(cam.fovKick, k); };
export const fwd = () => D.set(-Math.sin(cam.yaw) * Math.cos(cam.pitch), -Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch));
export function snapCam(p, yaw) { cam.yaw = yaw; cam.pitch = .3; cam.tx = p.x; cam.ty = p.y + 1.1; cam.tz = p.z; cam.curD = cam.want; }
export function orbit(lx, ly, z) { cam.yaw -= lx; cam.pitch = clamp(cam.pitch + ly, -.62, 1.35); cam.want = clamp(cam.want + z, 4, 17); }
let n1 = 0;
export function updateCam(p, dt, rdt) {
  cam.trauma = Math.max(0, cam.trauma - rdt * 1.35); cam.fovKick = damp(cam.fovKick, 0, 7, rdt); n1 += rdt * 34;
  const s = cam.trauma ** 2 * cam.shakeK, nx = Math.sin(n1 * 1.3) * Math.cos(n1 * .71), ny = Math.sin(n1 * 1.7 + 2) * Math.cos(n1 * .9), nz = Math.sin(n1 * 1.1 + 5);
  if (cam.cine) {
    const c = cam.cine; c.t += rdt; const k = easeInOut(clamp(c.t / c.dur, 0, 1)); A.fromArray(c.from).lerp(B.fromArray(c.to), k); T.fromArray(c.look).lerp(B.fromArray(c.look2 || c.look), k);
    camera.position.copy(A); camera.lookAt(T); camera.fov = damp(camera.fov, c.fov || 44, 6, rdt); camera.rotateX(ny * s * .03); camera.rotateY(nx * s * .03); camera.updateProjectionMatrix(); cam.back = 1; return;
  }
  cam.tx = damp(cam.tx, p.x, 16, rdt); cam.tz = damp(cam.tz, p.z, 16, rdt); cam.ty = damp(cam.ty, p.y + 1.1, 11, rdt);
  cam.dist = damp(cam.dist, cam.want, 9, rdt); const f = fwd(), sx = Math.cos(cam.yaw), sz = -Math.sin(cam.yaw), sh = .95 * clamp(cam.dist / 8, .6, 1.2);
  T.set(cam.tx + sx * sh, cam.ty + .55, cam.tz + sz * sh); let d = cam.dist; A.copy(f).negate();
  const h = raycast(T, A, d + .3, GR.TERRAIN); if (h) d = Math.max(1.2, h.t - .3); cam.curD = d < (cam.curD ?? d) ? d : damp(cam.curD ?? d, d, 6, rdt);
  camera.position.copy(T).addScaledVector(A, cam.curD); E.set(-cam.pitch + ny * s * .055, cam.yaw + nx * s * .055, nz * s * .05); camera.quaternion.setFromEuler(E);
  camera.position.x += nx * s * .35; camera.position.y += ny * s * .3; const fv = cam.fov - cam.fovKick * 7; if (Math.abs(camera.fov - fv) > .01) { camera.fov = cam.back ? damp(camera.fov, fv, 5, rdt) : fv; if (Math.abs(camera.fov - fv) < .3) cam.back = 0; camera.updateProjectionMatrix(); }
}
/** Point visé au centre de l'écran, en ignorant ce qui se trouve entre la caméra et Pico. */
export const aim = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, obj: null, hit: false, dist: 0, dx: 0, dy: 0, dz: -1 };
export function updateAim(p) {
  const c = camera.position, f = fwd(), s = Math.max(0, (p.x - c.x) * f.x + (p.y + .6 - c.y) * f.y + (p.z - c.z) * f.z); aim.dx = f.x; aim.dy = f.y; aim.dz = f.z;
  A.copy(c).addScaledVector(f, s + .25); const h = raycast(A, f, 60, GR.TERRAIN | GR.BLOCK, b => !b.debris && !b.pico && !b.held);
  if (h) { aim.x = h.x; aim.y = h.y; aim.z = h.z; aim.nx = h.nx; aim.ny = h.ny; aim.nz = h.nz; aim.obj = h.obj; aim.hit = true; } else { aim.x = A.x + f.x * 40; aim.y = A.y + f.y * 40; aim.z = A.z + f.z * 40; aim.obj = null; aim.hit = false; aim.nx = aim.nz = 0; aim.ny = 1; }
  aim.dist = Math.hypot(aim.x - p.x, aim.y - p.y, aim.z - p.z); return aim;
}
