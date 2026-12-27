// Caméra à la troisième personne : tourne autour du corps commandé, évite les murs, cadre les dialogues.
import * as THREE from 'three';
import { borne, vers, mel } from './maths.js';
import { hauteur } from '../monde/terrain.js';
const v = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Vector3();
export class Camera {
  constructor(cam, col) { this.cam = cam; this.col = col; this.lacet = 0; this.tangage = .22; this.zoom = 1; this.dist = 4; this.cible = new THREE.Vector3(); this.pos = new THREE.Vector3(); this.scene = null; this.k = 0; this.sens = 1; this.inverse = false; this.int = 0; }
  tourner(dx, dy) { this.lacet -= dx * .0024 * this.sens; this.tangage = borne(this.tangage + dy * .0021 * this.sens * (this.inverse ? -1 : 1), -.55, 1.25); }
  zoomer(k) { this.zoom = borne(this.zoom * k, .5, 1.75); }
  caler(m) { this.lacet = m.cap + Math.PI; this.tangage = .2; this.cible.copy(m.pos); this.cible.y += m.a.camera.hauteur; this.dist = m.a.camera.distance; }
  // Rayon épaissi : cinq rayons, pour que les bords d'un mur ne coupent pas l'image
  libre(p, dir, max) { let t = max; const dr = v.set(-dir.z, 0, dir.x).normalize(), dx = dr.x * .17, dz = dr.z * .17; for (const [k, h] of [[0, 0], [1, 0], [-1, 0], [0, .15], [0, -.15]]) { o.set(p.x + dx * k, p.y + h, p.z + dz * k); t = Math.min(t, this.col.rayon(o, dir, max)); } return t; }
  avancer(dt, m, dedans) {
    const c = m.a.camera, cam = this.cam; this.int = vers(this.int, dedans ? 1 : 0, 3.2, dt); const y = m.pos.y + c.hauteur + .2 * this.int + .34 * borne(1 - this.dist / 2.4, 0, 1), fov = (cam.aspect < 1 ? 68 : 55) + 11 * this.int; if (Math.abs(cam.fov - fov) > .02) { cam.fov = fov; cam.updateProjectionMatrix(); } this.cible.x = vers(this.cible.x, m.pos.x, 16, dt); this.cible.z = vers(this.cible.z, m.pos.z, 16, dt); this.cible.y = vers(this.cible.y, y, 9, dt); if (this.cible.distanceTo(m.pos) > 6) this.cible.set(m.pos.x, y, m.pos.z);
    const ct = Math.cos(this.tangage), sx = Math.sin(this.lacet), sz = Math.cos(this.lacet), ep = c.epaule * mel(1, 1.5, this.int); let px = this.cible.x + sz * ep, pz = this.cible.z - sx * ep; d.set(sz, 0, -sx); if (ep) { const l = this.col.rayon(this.cible, d, ep + .2); if (l < ep + .2) { const e = Math.max(0, l - .2); px = this.cible.x + sz * e; pz = this.cible.z - sx * e; } }
    const pivot = this.pivot ||= new THREE.Vector3(); pivot.set(px, this.cible.y, pz); d.set(sx * ct, Math.sin(this.tangage), sz * ct); const but = Math.min(c.distance * this.zoom, dedans ? 3.3 : 99); let l = this.libre(pivot, d, but + .25) - .25;
    for (let i = 1; i <= 6; i++) { const t = l * i / 6; if (pivot.y + d.y * t < hauteur(pivot.x + d.x * t, pivot.z + d.z * t) + .22) { l = Math.max(.3, l * (i - 1) / 6); break; } }
    l = Math.max(.12, l); this.dist = l < this.dist ? vers(this.dist, l, 28, dt) : vers(this.dist, l, 4.5, dt); if (this.dist > l + .05) this.dist = Math.min(this.dist, l + .35 > but ? this.dist : l); this.pos.copy(pivot).addScaledVector(d, this.dist);
    this.k = vers(this.k, this.scene ? 1 : 0, 5, dt); cam.position.copy(this.pos); const r = v.copy(pivot).addScaledVector(d, -4); if (this.k > .002 && this.derniere) { const s = this.scene || this.derniere; cam.position.lerp(s.oeil, this.k); r.lerp(s.vise, this.k); } if (this.scene) this.derniere = this.scene; cam.lookAt(r); this.proche = this.dist < .85 && this.k < .5;
  }
  // Cadrage d'une conversation : par-dessus l'épaule du joueur, du côté dégagé
  dialogue(a, b, hb) { let mieux = null; for (const s of [1, -1]) { const ux = b.x - a.x, uz = b.z - a.z, L = Math.hypot(ux, uz) || 1, nx = ux / L, nz = uz / L, bas = this.cam.aspect > 1.95 ? .62 : .3, vise = new THREE.Vector3(mel(a.x, b.x, .78), b.y + hb * .8 - bas, mel(a.z, b.z, .78)); for (const [rec, cote, h] of [[1.05, 1.3, 1.62], [.35, 1.6, 1.55], [-.35, 1.4, 1.45], [.9, .7, 1.75]]) { const oeil = new THREE.Vector3(a.x - nx * rec + nz * cote * s, a.y + h, a.z - nz * rec - nx * cote * s), dd = oeil.clone().sub(vise), D = dd.length(); dd.divideScalar(D); const f = this.libre(vise, dd, D + .2); if (f >= D + .19) { if (!mieux || mieux.q < 9) mieux = { oeil, vise, q: 9 }; } else if (!mieux || f > mieux.q) mieux = { oeil: vise.clone().addScaledVector(dd, Math.max(.5, f - .25)), vise, q: Math.min(8, f) }; if (mieux.q === 9) break; } if (mieux.q === 9) break; } this.scene = mieux; }
  fin() { this.scene = null; }
}
