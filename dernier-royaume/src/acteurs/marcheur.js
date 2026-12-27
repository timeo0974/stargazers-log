// Déplacement générique d'un corps au sol : sert au joueur, aux habitants et, plus tard, au cheval.
// Le joueur ne se déplace jamais lui-même : il commande un Marcheur. Monter à cheval revient à changer de Marcheur commandé.
import * as THREE from 'three';
import { hauteur, pente } from '../monde/terrain.js';
import { RIVIERE } from '../donnees/village.js';
import { versAngle, borne } from '../moteur/maths.js';
export const ALLURES = {
  humain: { rayon: .3, taille: 1.5, marche: 1.75, course: 4.9, accel: 11, tour: 12, saut: 4.6, pas: .38, camera: { hauteur: 1.42, distance: 4.3, epaule: .5 } },
  cheval: { rayon: .75, taille: 1.8, marche: 3.2, course: 11, accel: 3.2, tour: 3.2, saut: 5.2, pas: .5, camera: { hauteur: 2.35, distance: 6.4, epaule: 0 } },
};
export class Marcheur {
  constructor(col, allure = ALLURES.humain) { this.col = col; this.a = allure; this.pos = new THREE.Vector3(); this.vit = new THREE.Vector3(); this.cap = 0; this.auSol = true; this.eau = 0; this.sol = 'herbe'; this.ignore = null; this.libre = false; }
  placer(x, z, cap = this.cap, y = null) { this.pos.set(x, y ?? hauteur(x, z), z); const d = this.col.dessus(x, z, this.a.rayon, this.pos.y + .6, .6); if (d > this.pos.y) this.pos.y = d; this.cap = cap; this.vit.set(0, 0, 0); this.auSol = true; return this; }
  // vx, vz : direction voulue (longueur 0 à 1) ; cours : allure rapide
  avancer(dt, vx, vz, cours, saute) {
    const a = this.a, p = this.pos, f = Math.min(1, Math.hypot(vx, vz)), gr = pente(p.x, p.z), surTerre = this.auSol && p.y - hauteur(p.x, p.z) < .06; let v = (cours ? a.course : a.marche) * (this.eau > .15 ? .55 : 1); const n = f > 1e-3 ? f / Math.hypot(vx, vz) : 0; vx *= n; vz *= n;
    if (surTerre && f) { const m = vx * gr.gx + vz * gr.gz; if (m > 0) v *= borne(1.12 - m * .75, .25, 1); if (gr.p > 1.05) { const k = m / gr.p; if (k > 0) { vx -= gr.gx / gr.p * k; vz -= gr.gz / gr.p * k; } } }
    const k = 1 - Math.exp(-a.accel * (this.auSol ? 1 : .25) * dt); this.vit.x += (vx * v - this.vit.x) * k; this.vit.z += (vz * v - this.vit.z) * k; if (f > .05) this.cap = versAngle(this.cap, Math.atan2(vx, vz), a.tour, dt);
    this.aSaute = false; if (saute && this.auSol && this.eau < .4) { this.vit.y = a.saut; this.auSol = false; this.aSaute = true; }
    // Petits pas : un corps rapide ne traverse jamais un mur
    const L = Math.hypot(this.vit.x, this.vit.z) * dt, sous = Math.max(1, Math.ceil(L / (a.rayon * .6))), ax = p.x, az = p.z; for (let i = 0; i < sous; i++) { p.x += this.vit.x * dt / sous; p.z += this.vit.z * dt / sous; this.col.repousser(p, a.rayon, a.taille, a.pas, this.ignore); }
    const r = Math.hypot(p.x, p.z); if (r > 88) { p.x *= 88 / r; p.z *= 88 / r; } if (dt > 0) { this.reelle = Math.hypot(p.x - ax, p.z - az) / dt; }
    const h = hauteur(p.x, p.z), d = this.col.dessus(p.x, p.z, a.rayon, p.y, a.pas), bas = Math.max(h, d), av = this.auSol; this.chute = 0;
    if (this.auSol) { if (p.y - bas > .45) this.auSol = false; else p.y += (bas - p.y) * Math.min(1, dt * 18); if (p.y < bas - .3) p.y = bas; }
    if (!this.auSol) { this.vit.y -= 14 * dt; p.y += this.vit.y * dt; if (p.y <= bas && this.vit.y <= 0) { this.chute = -this.vit.y; p.y = bas; this.vit.y = 0; this.auSol = true; } }
    this.atterri = !av && this.auSol; this.eau = Math.max(0, RIVIERE.niveau - p.y) * (Math.abs(p.x - RIVIERE.x(p.z)) < 6.5 ? 1 : 0); this.surBois = d > h + .02;
  }
}
