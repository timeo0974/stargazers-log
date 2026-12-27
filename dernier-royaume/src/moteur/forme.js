// Assemble des pièces simples (poutres, planches, pierres) en un seul maillage : couleur, matière et coordonnées en mètres par sommet.
// Trois rangs de triangles : 0 toujours, 1 détails vus de près seulement (jamais dans les ombres), 2 remplaçants vus de loin.
import * as THREE from 'three';
import { K, matiere } from './matieres.js';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3(), N = new THREE.Matrix3(), C = new THREE.Color(), L0 = new THREE.Vector3(), QI = new THREE.Quaternion(), S1 = new THREE.Vector3();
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
  constructor(alea = Math.random) { this.p = []; this.n = []; this.c = []; this.u = []; this.k = []; this.rangs = [[], [], []]; this.alea = alea; this.base = new THREE.Matrix4(); this.m = K.bois; }
  teinte(coul, var_ = .06) { C.set(coul); const k = 1 + (this.alea() - .5) * 2 * var_; return [C.r * k, C.g * k, C.b * k]; }
  mat(x, y, z, rx = 0, ry = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S).premultiply(this.base); }
  // Point local en mètres → texture : fil du bois dans la longueur, assises de pierre à l'horizontale, chaume dans la pente
  uv(k, a, q, long) { if (k === K.bois) { const [b, c] = [0, 1, 2].filter(i => i !== a), l = long[b] >= long[c] ? b : c; this.u.push(q.getComponent(l), q.getComponent(l === b ? c : b)); } else if (a === 1) this.u.push(q.x, q.z); else this.u.push(a === 0 ? q.z : q.x, -q.y); this.k.push(k); }
  // o : rx, ry, rz, b (biseau), v (variation de teinte), bas (assombrir le bas), m (matière), r (rang)
  boite(x, y, z, l, h, p, coul, o = {}) {
    const m = this.mat(x, y, z, o.rx, o.ry, o.rz), b = Math.min(o.b ?? .025, l / 3, h / 3, p / 3), d = [l / 2, h / 2, p / 2], [r, g, bl] = this.teinte(coul, o.v), o0 = this.p.length / 3, k0 = o.m ?? this.m, I = this.rangs[o.r || 0], long = [l, h, p]; N.setFromMatrix4(m); if (k0 === K.bois || k0 === K.pierre || k0 === K.chaume) L0.set(this.alea() * 7, this.alea() * 7, this.alea() * 7); else L0.set(x, y, z).applyQuaternion(QI.copy(Q).invert());
    for (const c of COINS) for (let a = 0; a < 3; a++) {
      V.set(...c.map((s, k) => s * (k === a ? d[k] : d[k] - b))); const k = o.bas && V.y < 0 ? 1 - o.bas : 1; this.uv(k0, a, S1.copy(V).add(L0), long); V.applyMatrix4(m); this.p.push(V.x, V.y, V.z);
      V.set(a === 0 ? c[0] : 0, a === 1 ? c[1] : 0, a === 2 ? c[2] : 0).applyMatrix3(N).normalize(); this.n.push(V.x, V.y, V.z); this.c.push(r * k, g * k, bl * k);
    }
    for (const f of FACES) I.push(o0 + f[0], o0 + f[1], o0 + f[2]);
    return this;
  }
  // Poutre d'un point à un autre
  poutre(a, b, e, coul, o = {}) {
    const d = new THREE.Vector3().subVectors(b, a), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()), eu = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return this.boite((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, L, o.h || e, e, coul, { ...o, rx: eu.x, ry: eu.y, rz: eu.z });
  }
  // Polygone extrudé (points 2D dans le plan XY, épaisseur selon Z)
  prisme(pts, ep, coul, x = 0, y = 0, z = 0, ry = 0, o = {}) {
    const m = this.mat(x, y, z, 0, ry, 0).clone(), col = this.teinte(coul, o.v); N.setFromMatrix4(m); const nm = N.clone(), k0 = o.m ?? this.m, I = this.rangs[o.r || 0], lo = pts.map(q => q[0]), long = [Math.max(...lo) - Math.min(...lo), 1, ep];
    const som = (px, py, pz, nx, ny, nz) => { V.set(px, py, pz); this.uv(k0, nz ? 2 : Math.abs(ny) > Math.abs(nx) ? 1 : 0, S1.set(px, py + y, pz), long); V.applyMatrix4(m); this.p.push(V.x, V.y, V.z); V.set(nx, ny, nz).applyMatrix3(nm).normalize(); this.n.push(V.x, V.y, V.z); this.c.push(...col); return this.p.length / 3 - 1; };
    for (const s of [1, -1]) { const k = pts.map(([a, b]) => som(a, b, s * ep / 2, 0, 0, s)); for (let i = 1; i < k.length - 1; i++) s > 0 ? I.push(k[0], k[i], k[i + 1]) : I.push(k[0], k[i + 1], k[i]); }
    pts.forEach(([a, b], i) => { const [c, d] = pts[(i + 1) % pts.length], nx = d - b, ny = a - c, q = [som(a, b, ep / 2, nx, ny, 0), som(a, b, -ep / 2, nx, ny, 0), som(c, d, -ep / 2, nx, ny, 0), som(c, d, ep / 2, nx, ny, 0)]; I.push(q[0], q[1], q[2], q[0], q[2], q[3]); });
    return this;
  }
  geometrie() {
    const g = new THREE.BufferGeometry(), [r0, r1, r2] = this.rangs, A = (n, d, t) => g.setAttribute(n, new THREE.Float32BufferAttribute(d, t)), I = new Uint32Array(r0.length + r1.length + r2.length); A('position', this.p, 3); A('normal', this.n, 3); A('color', this.c, 3); A('uvm', this.u, 2); A('couche', this.k, 1); I.set(r2); I.set(r0, r2.length); I.set(r1, r2.length + r0.length); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
    g.userData = { pres: [r2.length, r0.length + r1.length], loin: [0, r2.length + r0.length] }; g.setDrawRange(...g.userData.pres); return g;
  }
  // Maillage prêt à l'emploi : ombres portées avec la version allégée, détails coupés au loin (voir allegerForme)
  maille(mat = matiereForme) { const g = this.geometrie(), m = new THREE.Mesh(g, mat), D = g.userData; m.castShadow = m.receiveShadow = true; let av; m.onBeforeShadow = () => { av = { ...g.drawRange }; g.setDrawRange(...D.loin); }; m.onAfterShadow = () => g.setDrawRange(av.start, av.count); return m; }
}
export function allegerForme(m, oeil, portee) { const g = m.geometry, s = g.boundingSphere, d = Math.hypot(oeil.x - s.center.x, oeil.z - s.center.z) - s.radius * .6, loin = d > portee; if (loin !== m.userData.loin) { m.userData.loin = loin; g.setDrawRange(...(loin ? g.userData.loin : g.userData.pres)); } }
export const matiereForme = matiere({ genre: 'forme' }, { vertexColors: true });
