// Habitants : apparence, place selon l'heure et les choix, petits trajets, et demi-tour vers le joueur quand on leur parle.
import * as THREE from 'three';
import { HABITANTS } from '../donnees/habitants.js';
import { Personnage } from './personnage.js';
import { Marcheur } from './marcheur.js';
import { versAngle, ecartAngle, borne } from '../moteur/maths.js';
const v = new THREE.Vector3();
export class Habitants {
  constructor(scene, col, village, etat, monde) {
    this.etat = etat; this.monde = monde; this.village = village; this.col = col; this.l = {};
    for (const [id, d] of Object.entries(HABITANTS)) { const p = new Personnage(scene, d), m = new Marcheur(col); m.a = { ...m.a, marche: 1.15 }; const h = { id, d, p, m, etape: 0, attente: 2, parle: false, corps: col.rond({ x: 0, z: 0, r: .32, y0: -9, y1: -8, portee: 200 }) }; m.ignore = h.corps; if (d.tient) h.outil = p.tenir(d.tient.modele, 'handslotr', d.tient); this.l[id] = h; }
    // Les corps des habitants bougent : ils sont testés à part, pas dans la grille
    for (const h of Object.values(this.l)) h.corps.actif = false; this.placerTous(true);
  }
  choisir(h) { return h.d.places.find(p => this.etat.ok(p.si, this.monde)); }
  placerTous(force = false) { for (const h of Object.values(this.l)) { const pl = this.choisir(h); if (pl === h.place && !force) continue; h.place = pl; h.absent = !!pl.absent; h.p.g.visible = !h.absent; if (h.absent) { h.m.pos.set(0, -50, 0); continue; } let x, z, y = null, cap = pl.cap || 0; if (pl.trajet) [x, z] = pl.trajet[0]; else if (pl.bat) { const B = this.village.batiments[pl.bat]; v.copy(B.monde(pl.x, .02, pl.z)); ({ x, z } = v); y = v.y; cap += B.b.rot; } else ({ x, z } = pl); h.m.placer(x, z, cap, y); h.cap0 = cap; h.etape = 0; h.p.repos = pl.anim; h.p.jouer(pl.anim, .2); } }
  avancer(dt, joueur, oeil) {
    for (const h of Object.values(this.l)) { if (h.absent) continue; const d = h.m.pos.distanceTo(joueur.pos), assis = h.place.anim.startsWith('Sit'); h.loin = h.m.pos.distanceTo(oeil) > 75; h.p.g.visible = !h.loin; if (h.loin && !h.place.trajet) continue;
      if (h.parle) { if (!assis) h.m.cap = versAngle(h.m.cap, Math.atan2(joueur.pos.x - h.m.pos.x, joueur.pos.z - h.m.pos.z), 7, dt); }
      else if (h.place.trajet) { const [tx, tz] = h.place.trajet[h.etape], dx = tx - h.m.pos.x, dz = tz - h.m.pos.z, L = Math.hypot(dx, dz); if (h.attente > 0 || d < 1.5) { h.attente -= dt; h.m.avancer(dt, 0, 0, false, false); } else if (L < .5 || (h.bloque = h.m.reelle < .1 ? (h.bloque || 0) + dt : 0) > 3) { h.etape = (h.etape + 1) % h.place.trajet.length; h.attente = 3 + Math.random() * 5; h.bloque = 0; } else h.m.avancer(dt, dx / L, dz / L, false, false); h.p.locomotion(h.m); }
      else h.m.cap = versAngle(h.m.cap, h.cap0, 4, dt);
      const vise = d < 3.6 && !h.place.anim.startsWith('Hammer') ? borne(ecartAngle(h.m.cap, Math.atan2(joueur.pos.x - h.m.pos.x, joueur.pos.z - h.m.pos.z)), -.9, .9) : 0; h.p.regardBut = h.parle ? 0 : vise; h.p.avancer(dt, h.m); }
  }
  parler(id) { const h = this.l[id]; h.parle = true; if (h.outil && h.place.anim === 'Hammering') h.outil.visible = true; if (!h.place.anim.startsWith('Sit')) h.p.jouer('Idle_A', .25); return h; }
  finir(id) { const h = this.l[id]; h.parle = false; h.p.jouer(h.place.anim, .3); }
  // Le joueur ne traverse pas les gens
  repousser(m) { for (const h of Object.values(this.l)) { if (h.absent) continue; const dx = m.pos.x - h.m.pos.x, dz = m.pos.z - h.m.pos.z, d = Math.hypot(dx, dz), r = m.a.rayon + .3; if (d < r && d > 1e-3 && Math.abs(m.pos.y - h.m.pos.y) < 1.4) { m.pos.x += dx / d * (r - d); m.pos.z += dz / d * (r - d); } } }
}
