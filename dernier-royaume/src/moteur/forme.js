// Assemble des pièces simples (poutres, planches, pierres) en un seul maillage à couleurs par sommet.
import * as THREE from 'three';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3(), N = new THREE.Matrix3(), C = new THREE.Color();
// Boîte à arêtes biseautées : 24 sommets, normales des grandes faces, donc un arrondi doux pour presque rien.
const COINS = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) COINS.push([x, y, z]);
const FACES = [], idx = (c, a) => c * 3 + a;
{
  const coin = (x, y, z) => (x > 0 ? 4 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 1 : 0);
  const tri = (a, b, c) => FACES.push([a, b, c]);
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { // grandes faces
    const b = (a + 1) % 3, c = (a + 2) % 3, p = (u, v) => { const k = [0, 0, 0]; k[a] = s; k[b] = u; k[c] = v; return idx(coin(...k), a); };
    const q = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]; if (s < 0) q.reverse(); tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
  }
  for (let e = 0; e < 3; e++) for (const u of [-1, 1]) for (const v of [-1, 1]) { // arêtes
    const b = (e + 1) % 3, c = (e + 2) % 3, k = t => { const r = [0, 0, 0]; r[e] = t; r[b] = u; r[c] = v; return coin(...r); };
    const q = [idx(k(-1), b), idx(k(1), b), idx(k(1), c), idx(k(-1), c)]; if (u * v > 0) q.reverse(); tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
  }
  COINS.forEach(([x, y, z], c) => x * y * z > 0 ? tri(idx(c, 0), idx(c, 1), idx(c, 2)) : tri(idx(c, 0), idx(c, 2), idx(c, 1)));
}
export class Forme {
  constructor(alea = Math.random) { this.p = []; this.n = []; this.c = []; this.i = []; this.alea = alea; this.base = new THREE.Matrix4(); }
  teinte(coul, var_ = .06) { C.set(coul); const k = 1 + (this.alea() - .5) * 2 * var_; return [C.r * k, C.g * k, C.b * k]; }
  mat(x, y, z, rx = 0, ry = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S).premultiply(this.base); }
  // o : rx, ry, rz, b (biseau), v (variation de teinte), bas (assombrir le bas), sansBas
  boite(x, y, z, l, h, p, coul, o = {}) {
    const m = this.mat(x, y, z, o.rx, o.ry, o.rz), b = Math.min(o.b ?? .025, l / 3, h / 3, p / 3), d = [l / 2, h / 2, p / 2], [r, g, bl] = this.teinte(coul, o.v), o0 = this.p.length / 3; N.setFromMatrix4(m);
    for (const c of COINS) for (let a = 0; a < 3; a++) {
      V.set(...c.map((s, k) => s * (k === a ? d[k] : d[k] - b))); const k = o.bas && V.y < 0 ? 1 - o.bas : 1; V.applyMatrix4(m); this.p.push(V.x, V.y, V.z);
      V.set(a === 0 ? c[0] : 0, a === 1 ? c[1] : 0, a === 2 ? c[2] : 0).applyMatrix3(N).normalize(); this.n.push(V.x, V.y, V.z); this.c.push(r * k, g * k, bl * k);
    }
    for (const f of FACES) this.i.push(o0 + f[0], o0 + f[1], o0 + f[2]);
    return this;
  }
  // Poutre d'un point à un autre
  poutre(a, b, e, coul, o = {}) {
    const d = new THREE.Vector3().subVectors(b, a), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()), eu = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return this.boite((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, L, o.h || e, e, coul, { ...o, rx: eu.x, ry: eu.y, rz: eu.z });
  }
  // Polygone extrudé (points 2D dans le plan XY, épaisseur selon Z)
  prisme(pts, ep, coul, x = 0, y = 0, z = 0, ry = 0, o = {}) {
    const m = this.mat(x, y, z, 0, ry, 0).clone(), col = this.teinte(coul, o.v); N.setFromMatrix4(m); const nm = N.clone();
    const som = (px, py, pz, nx, ny, nz) => { V.set(px, py, pz).applyMatrix4(m); this.p.push(V.x, V.y, V.z); V.set(nx, ny, nz).applyMatrix3(nm).normalize(); this.n.push(V.x, V.y, V.z); this.c.push(...col); return this.p.length / 3 - 1; };
    for (const s of [1, -1]) { const k = pts.map(([a, b]) => som(a, b, s * ep / 2, 0, 0, s)); for (let i = 1; i < k.length - 1; i++) s > 0 ? this.i.push(k[0], k[i], k[i + 1]) : this.i.push(k[0], k[i + 1], k[i]); }
    pts.forEach(([a, b], i) => { const [c, d] = pts[(i + 1) % pts.length], nx = d - b, ny = a - c, q = [som(a, b, ep / 2, nx, ny, 0), som(a, b, -ep / 2, nx, ny, 0), som(c, d, -ep / 2, nx, ny, 0), som(c, d, ep / 2, nx, ny, 0)]; this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); });
    return this;
  }
  geometrie() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}
export const matiereForme = new THREE.MeshLambertMaterial({ vertexColors: true });
