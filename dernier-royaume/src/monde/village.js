// Assemble Valombre à partir du plan : bâtiments, décors, pont, lanternes, enclos, moulin, chevaux.
import * as THREE from 'three';
import { Forme, allegerForme } from '../moteur/forme.js';
import { K, declarerMaisons } from '../moteur/matieres.js';
import { PHYSIQUE } from '../donnees/physique.js';
import { Modeles, Decor } from '../moteur/modeles.js';
import { hasard } from '../moteur/maths.js';
import * as PLAN from '../donnees/village.js';
import { creerBatiment, BOIS, BOIS2 } from './batiments.js';
import { hauteur } from './terrain.js';
const v = (x, y, z) => new THREE.Vector3(x, y, z);
export function creerVillage(scene, col, feux) {
  const decor = new Decor(), F = new Forme(hasard(31)), R = { batiments: {}, portes: [], chevaux: [], mobiles: [], F }, mat4 = (x, y, z, r, e) => new THREE.Matrix4().makeRotationY(r).scale(v(e, e, e)).setPosition(x, y, z);
  for (const b of PLAN.BATIMENTS) { const B = creerBatiment(b, scene, col, decor, R.mobiles); R.batiments[b.id] = B; R.portes.push(...B.portes); for (const f of B.feux) feux.ajouter({ genre: f.atre ? 'atre' : f.forge ? 'forge' : 'bougie', pos: f.pos, maison: f.dedans ? b.id : null, axe: b.cheminee && Math.abs(Math.sin(b.rot)) < .5 ? 'z' : 'x' }); }
  for (const [n, x, z, r, e, o] of PLAN.DEHORS) {
    const bb = Modeles.boite(n), y = hauteur(x, z) + (o.y || 0) - .03; if (PHYSIQUE[n]) { R.mobiles.push({ n, m: mat4(x, y + .04, z, r, e) }); continue; } decor.poser(n, mat4(x, y, z, r, e), x < -30 ? 'ouest' : x > 30 ? 'est' : 'place'); if (o.sans) continue; const h = (bb.max.y - bb.min.y) * e;
    if (o.r) col.rond({ x, z, r: o.r, y0: y - 1, y1: y + Math.min(h, 1.1) }); else { const c = v((bb.min.x + bb.max.x) / 2 * e, 0, (bb.min.z + bb.max.z) / 2 * e).applyAxisAngle(v(0, 1, 0), r); col.boite({ x: x + c.x, y: y + h / 2, z: z + c.z, dx: (bb.max.x - bb.min.x) / 2 * e * .9, dy: h / 2, dz: (bb.max.z - bb.min.z) / 2 * e * .9, rot: r, camera: h > 2.6 }); }
  }
  // Pont de bois bombé sur la rivière
  const { x0, x1, z: pz, l } = PLAN.PONT, n = 30, yb = u => .28 + Math.sin(Math.PI * u) * .62 + (hauteur(x0, pz) * (1 - u) + hauteur(x1, pz) * u); for (let i = 0; i < n; i++) { const u = (i + .5) / n, x = x0 + (x1 - x0) * u, y = yb(u), ang = Math.atan2(yb(u + .02) - yb(u - .02), (x1 - x0) * .04); F.boite(x, y, pz, (x1 - x0) / n - .02, .12, l + .2, '#80593f', { rz: ang, v: .14, b: .02 }); col.boite({ x, y: y - .9, z: pz, dx: (x1 - x0) / n / 2 + .03, dy: .96, dz: l / 2 + .1, camera: false }); }
  for (const s of [-1, 1]) { for (let i = 0; i <= 6; i++) { const u = i / 6, x = x0 + (x1 - x0) * u, y = yb(u), z = pz + s * (l / 2); F.boite(x, y + .25, z, .18, 1.7, .18, BOIS); if (i < 6) { const u2 = (i + 1) / 6, xb = x0 + (x1 - x0) * u2; for (const k of [.95, .5]) F.poutre(v(x, y + k, z), v(xb, yb(u2) + k, z), .11, BOIS2); col.boite({ x: (x + xb) / 2, y: (y + yb(u2)) / 2 + .5, z, dx: (xb - x) / 2 + .05, dy: .65, dz: .1, camera: false }); } } for (const u of [.3, .7]) { const x = x0 + (x1 - x0) * u; F.boite(x, -.8, pz + s * l * .36, .34, 3, .34, BOIS); } }
  // Lanternes sur poteau
  for (const [x, z] of PLAN.LANTERNES) { const y = hauteur(x, z), b = Math.atan2(-x, -z); F.base.makeRotationY(b).setPosition(x, y, z); F.boite(0, 1.25, 0, .16, 2.7, .16, BOIS); F.boite(0, .1, 0, .42, .3, .42, '#8d8c86', { b: .05, m: K.pierre }); F.boite(0, 2.5, .28, .1, .1, .7, BOIS); F.poutre(v(0, 2.1, 0), v(0, 2.47, .36), .08, BOIS); F.boite(0, 2.36, .55, .02, .2, .02, '#2f3338'); F.boite(0, 2.24, .55, .27, .05, .27, '#2f3338'); F.boite(0, 1.92, .55, .24, .04, .24, '#2f3338'); for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) F.boite(a * .1, 2.08, .55 + c * .1, .025, .3, .025, '#2f3338', { b: 0 }); F.boite(0, 2.07, .55, .15, .24, .15, '#ffe2a8', { v: 0 }); F.base.identity(); const p = v(0, 2.08, .55).applyAxisAngle(v(0, 1, 0), b).add(v(x, y, z)); feux.ajouter({ genre: 'lanterne', pos: p }); col.rond({ x, z, r: .14, y0: y - 1, y1: y + 2.6 }); }
  // Panneau d'avis
  { const { x, z, rot } = PLAN.PANNEAU, y = hauteur(x, z); F.base.makeRotationY(rot).setPosition(x, y, z); for (const s of [-1, 1]) F.boite(s * .72, .95, 0, .15, 2.1, .15, BOIS); F.boite(0, 1.35, 0, 1.5, .95, .08, '#8a6245', { v: .03 }); for (const s of [-1, 1]) F.boite(0, 2.02, s * .16, 1.9, .06, .44, '#5a3a2a', { rx: s * .62 }); F.boite(-.28, 1.38, .055, .5, .66, .02, '#eadfc4', { rz: .04, b: 0 }); F.boite(.34, 1.45, .055, .36, .44, .02, '#ddcfae', { rz: -.07, b: 0 }); F.boite(-.28, 1.64, .07, .05, .05, .03, '#8f2f28'); F.boite(-.28, 1.13, .07, .09, .09, .02, '#a33328', { b: .02 }); F.base.identity(); R.panneau = v(x, y + 1.3, z); col.boite({ x, y: y + 1, z, dx: .85, dy: 1, dz: .12, rot, camera: false }); }
  // Enclos des chevaux et clôture du champ
  const cloture = (x, z, lx, lz, portail) => { const e = 2.35, pas = 1.16 * e; for (const [ax, az, bx, bz, ry] of [[x - lx / 2, z - lz / 2, x + lx / 2, z - lz / 2, Math.PI / 2], [x - lx / 2, z + lz / 2, x + lx / 2, z + lz / 2, Math.PI / 2], [x - lx / 2, z - lz / 2, x - lx / 2, z + lz / 2, 0], [x + lx / 2, z - lz / 2, x + lx / 2, z + lz / 2, 0]]) { const L = Math.hypot(bx - ax, bz - az), k = Math.round(L / pas); for (let i = 0; i < k; i++) { const u = (i + .5) / k, px = ax + (bx - ax) * u, pz2 = az + (bz - az) * u; if (portail && Math.hypot(px - portail[0], pz2 - portail[1]) < 1.6) continue; const m = new THREE.Matrix4().makeRotationY(ry).scale(v(e, e * .92, e * (L / k) / pas)).setPosition(px, hauteur(px, pz2) - .04, pz2).multiply(new THREE.Matrix4().makeTranslation(1, 0, 0)); decor.poser('hexagon/fence-wood-straight', m, x < -20 ? 'ouest' : 'place'); col.boite({ x: px, y: hauteur(px, pz2) + .55, z: pz2, dx: .1, dy: .65, dz: L / k / 2, rot: ry, camera: false }); } } };
  cloture(PLAN.PRE.x, PLAN.PRE.z, PLAN.PRE.l, PLAN.PRE.p); cloture(PLAN.CHAMP.x, PLAN.CHAMP.z, PLAN.CHAMP.l + 1.6, PLAN.CHAMP.p + 1.6, [PLAN.CHAMP.x - 3, PLAN.CHAMP.z - PLAN.CHAMP.p / 2 - .8]);
  // Moulin : les ailes tournent
  { const { x, z, rot, e } = PLAN.MOULIN, y = hauteur(x, z) - .1, g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; g.scale.setScalar(e); const s = Modeles.scene('hexagon/building-windmill').clone(); s.traverse(q => { if (q.isMesh) { q.material = Modeles.matieres.hexagon; q.castShadow = q.receiveShadow = true; if (/fan/.test(q.name)) R.ailes = q; } }); g.add(s); scene.add(g); col.rond({ x, z, r: 3.6, y0: y - 1, y1: y + 9 }); }
  // Chevaux : décor vivant aujourd'hui, monture plus tard (voir acteurs/marcheur.js)
  for (const c of PLAN.CHEVAUX) { const o = Modeles.objet(c.modele), g = new THREE.Group(); o.scale.setScalar(2.75); g.add(o); g.position.set(c.x, hauteur(c.x, c.z), c.z); g.rotation.y = c.rot; scene.add(g); R.chevaux.push({ ...c, g, o, ph: c.x, col: col.rond({ x: c.x, z: c.z, r: .75, y0: g.position.y - 1, y1: g.position.y + 1.5 }) }); }
  const m = F.maille(); m.name = 'charpentes'; scene.add(m); R.decor = decor.fondre(scene); feux.finir(); declarerMaisons(Object.values(R.batiments));
  // Tuiles, chaume et pierres une à une de près seulement
  R.alleger = (oeil, portee) => { for (const B of Object.values(R.batiments)) allegerForme(B.maill, oeil, portee); };
  R.avancer = (dt, t, vent, nuit) => { if (R.ailes) R.ailes.rotation.z += dt * (.25 + vent * .5); for (const c of R.chevaux) { c.o.rotation.x = Math.max(0, Math.sin(t * .23 + c.ph)) * .07; c.o.rotation.z = Math.sin(t * .9 + c.ph) * .012; } for (const [id, B] of Object.entries(R.batiments)) B.vitres.emissiveIntensity = (id === 'grange' ? 0 : B.eteint ? .08 : 1) * nuit * 1.5; };
  R.maisonDe = p => { for (const [id, B] of Object.entries(R.batiments)) if (B.dedans(p)) return id; return null; };
  return R;
}
