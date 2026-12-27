// Interactions : tout ce qu'on peut toucher s'inscrit ici (portes, objets, coffres, habitants, chevaux, lit…).
import * as THREE from 'three';
const v = new THREE.Vector3();
export class Interactions {
  constructor() { this.l = []; this.cible = null; }
  // o : { pos (Vector3 ou fonction), rayon, texte() -> libellé ou null, faire(), haut, priorite, secondaire (proposé seulement si rien d'autre n'est à portée) }
  ajouter(o) { this.l.push({ rayon: 1.7, haut: 0, priorite: 0, ...o }); return o; }
  viser(m, cam) {
    let mieux = null, note = Infinity; const fx = -Math.sin(cam.lacet), fz = -Math.cos(cam.lacet), rx = Math.sin(m.cap), rz = Math.cos(m.cap);
    for (const o of this.l) { const p = typeof o.pos === 'function' ? o.pos() : o.pos; if (!p) continue; v.copy(p).sub(m.pos); if (v.y > 2.6 || v.y < -1.4) continue; const d = Math.hypot(v.x, v.z); if (d > o.rayon + m.a.rayon) continue; const face = d < .35 ? 1 : Math.max((v.x * fx + v.z * fz) / d, (v.x * rx + v.z * rz) / d); if (face < .15) continue; const t = o.texte(); if (!t) continue; const n = d - face * 1.1 - o.priorite + (o.secondaire ? 10 : 0); if (n < note) { note = n; mieux = { o, t, p }; } }
    this.cible = mieux; return mieux;
  }
}
