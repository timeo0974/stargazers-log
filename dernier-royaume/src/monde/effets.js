// Sources de particules du monde : cheminées, feux, forge, feuilles mortes, lucioles, poussière, éclaboussures.
import { hauteur, lireMasque } from './terrain.js';
import { RIVIERE } from '../donnees/village.js';
const al = (a, b) => a + Math.random() * (b - a), p = { x: 0, y: 0, z: 0 }, ici = (x, y, z) => { p.x = x; p.y = y; p.z = z; return p; };
export class Effets {
  constructor(P, village, feux, nature) {
    this.P = P; this.v = village; this.feux = feux; this.arbres = []; for (const c of nature.carres.values()) for (const m of c.pres) if (m.userData.arbre && !/sapin|epicea/.test(m.userData.n)) { const a = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) this.arbres.push([a[i * 16 + 12], a[i * 16 + 13], a[i * 16 + 14]]); }
    this.conduits = Object.values(village.batiments).filter(B => B.b.cheminee).map(B => { const { x, z } = B.b.cheminee; return { id: B.b.id, p: B.monde(x + Math.sign(x) * .42, B.b.h + B.b.p / 2 * B.b.pente + 1.1, z) }; });
  }
  // c : { oeil, joueur, maison, nuit, meteo, saison, heure }
  avancer(dt, c) {
    const P = this.P, J = c.joueur, M = c.meteo, t = r => Math.random() < r * dt, d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); if (dt <= 0) return;
    for (const f of this.conduits) if (d2(f.p, c.oeil) < 85 && t(f.id === 'maison' ? 1.6 : 2.8)) P.emettre('fumee', f.p, 1, { ecart: .12, v: [0, .75, 0], jet: .12 });
    for (const f of this.feux.liste) if (f.flamme && f.d < 16 && (!f.maison || f.maison === c.maison) && t(f.genre === 'forge' ? 7 : 3)) P.emettre('braise', f.pos, 1, { ecart: .16, v: [0, .7, 0], jet: .3 });
    if (c.maison) { if (c.nuit < .5 && t(5)) P.emettre('grain', ici(J.x + al(-3, 3), J.y + al(.4, 2.3), J.z + al(-3, 3)), 1, { jet: .03 }); return; }
    if (c.saison === 'automne' && M.pluie < .5) for (let i = 0; i < 4; i++) { const a = this.arbres[Math.random() * this.arbres.length | 0]; if (Math.hypot(a[0] - c.oeil.x, a[2] - c.oeil.z) < 34 && t(9 * (.4 + M.vent))) P.emettre('feuille', ici(a[0] + al(-2, 2), a[1] + al(3.5, 7), a[2] + al(-2, 2)), 1, { v: [.2, 0, .1], jet: .3 }); }
    if (c.nuit > .8 && M.pluie < .1 && c.saison !== 'hiver' && t(2.2)) { const x = J.x + al(-15, 15), z = J.z + al(-15, 15), m = lireMasque(x, z); if (m[0] < .3 && m[1] < .2) P.emettre('luciole', ici(x, hauteur(x, z) + al(.4, 1.6), z), 1, { jet: .25 }); }
    if (M.pluie > .05) { const n = M.pluie * 130 * dt; for (let i = 0; i < n || Math.random() < n - i; i++) { const a = al(0, 6.28), r = 1.5 + Math.sqrt(Math.random()) * 9, x = c.oeil.x + Math.cos(a) * r, z = c.oeil.z + Math.sin(a) * r; if (this.v.maisonDe(ici(x, hauteur(x, z) + .3, z))) continue; const eau = Math.abs(x - RIVIERE.x(z)) < 5, y = Math.max(hauteur(x, z), eau ? RIVIERE.niveau : -99) + .02; P.emettre('goutte', ici(x, y, z), 1, { v: [0, .9, 0], jet: .45, ecart: .02 }); if (i > 12) break; } }
  }
  // Sous les pieds : poussière sèche, eau, neige
  pas(m, sol, course, mouille, neige) { const P = this.P, y = m.pos.y + .04, a = ici(m.pos.x, y, m.pos.z); if (m.eau > .05) P.emettre('goutte', ici(m.pos.x, RIVIERE.niveau + .03, m.pos.z), 9, { v: [0, 1.7, 0], jet: .9, ecart: .2 }); else if (neige > .3) P.emettre('neigeux', a, course ? 4 : 2, { v: [0, .5, 0], jet: .4 }); else if (mouille > .5) P.emettre('goutte', a, course ? 6 : 2, { v: [0, 1, 0], jet: .6 }); else if (sol && course) P.emettre('poussiere', a, 2, { v: [0, .25, 0], jet: .25 }); }
  forger(p0) { this.P.emettre('etincelle', p0, 16, { v: [0, 2.1, .6], jet: 1.8, ecart: .05 }); }
}
