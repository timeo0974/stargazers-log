// Monde Rapier : création, pas de temps, collecte des chocs.
import RAPIER from '@dimforge/rapier3d-simd-compat';
import { G } from './state.js';
export const R = RAPIER;
export const GRAV = 20;
export const GR = { TERRAIN: 1, BLOCK: 2, DEBRIS: 4, PICO: 8, PROJ: 16, CORE: 32 };
export const groups = (is, hits) => ((is << 16) | hits) >>> 0;
export let world = null, queue = null;
export const byCol = new Map();       // collider.handle -> objet du jeu
export async function initPhysics() { await RAPIER.init(); }
export function newWorld() {
  if (world) { byCol.clear(); try { world.free(); queue.free(); } catch (e) { console.warn('ancien monde abandonné', e); } }
  world = new R.World({ x: 0, y: -GRAV, z: 0 }); world.numSolverIterations = 4; queue = new R.EventQueue(true); return world;
}
/**
 * Quelques pas sans gravité ni dégâts : les contacts se créent et Rapier endort lui-même les îlots immobiles.
 * (Appeler body.sleep() bloc par bloc laisse des îlots actifs dont les contacts ne sont plus résolus : ils traversent le sol.)
 */
export function settle() { const g = world.gravity; world.gravity = { x: 0, y: 0, z: 0 }; world.timestep = .5; for (let i = 0; i < 6; i++) { world.step(queue); queue.drainContactForceEvents(() => {}); queue.drainCollisionEvents(() => {}); } world.gravity = g; }
export const setGravity = g => { world.gravity = { x: 0, y: -g, z: 0 }; };
const IDQ = { x: 0, y: 0, z: 0, w: 1 };
export const ID = IDQ;

let onHit = () => {}, pre = [];
export const setContactHandler = f => { onHit = f; };
export const preStep = f => { pre.push(f); };
export let physMs = 0;
export function stepWorld(dt) {
  if (dt <= 0) return;
  const n = dt > 1 / 45 ? 2 : 1, h = Math.min(dt / n, 1 / 50), t0 = performance.now();
  for (let i = 0; i < n; i++) {
    world.timestep = h; for (const f of pre) f(h);
    world.step(queue);
    queue.drainContactForceEvents(e => { const a = byCol.get(e.collider1()), b = byCol.get(e.collider2()); if (a && b) hits.push(a, b, e.totalForceMagnitude() * h); });
    if (hits.length) { for (let k = 0; k < hits.length; k += 3) onHit(hits[k], hits[k + 1], hits[k + 2]); hits.length = 0; }
  }
  physMs = physMs * .9 + (performance.now() - t0) * .1; G.physMs = physMs;
}
const hits = [];

const O = { x: 0, y: 0, z: 0 }, D = { x: 0, y: 0, z: 0 };
let ray = null;
/** Lancer de rayon. mask = groupes touchés. Renvoie {obj, t, x,y,z, nx,ny,nz} */
export function raycast(o, d, max, mask = GR.TERRAIN | GR.BLOCK, pred) {
  O.x = o.x; O.y = o.y; O.z = o.z; D.x = d.x; D.y = d.y; D.z = d.z; ray ||= new R.Ray(O, D); ray.origin = O; ray.dir = D;
  const h = world.castRayAndGetNormal(ray, max, true, undefined, groups(0xffff, mask), undefined, undefined, pred ? c => { const b = byCol.get(c.handle); return b ? pred(b) : true; } : undefined);
  if (!h) return null; const t = h.timeOfImpact ?? h.toi;
  return { obj: byCol.get(h.collider.handle), t, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z };
}
export function overlap(p, shape, mask, q = IDQ) {
  const out = []; world.intersectionsWithShape(p, q, shape, c => { const b = byCol.get(c.handle); if (b) out.push(b); return true; }, undefined, groups(0xffff, mask)); return out;
}
export const overlapBall = (p, r, mask = GR.BLOCK | GR.DEBRIS) => overlap(p, new R.Ball(r), mask);
