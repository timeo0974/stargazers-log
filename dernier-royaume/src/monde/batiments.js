// Bâtiments : un seul générateur (pierre, colombage ou bois ; tuile ou chaume), avec intérieurs, portes battantes et obstacles.
import * as THREE from 'three';
import { Forme } from '../moteur/forme.js';
import { K, matiere } from '../moteur/matieres.js';
import { PHYSIQUE } from '../donnees/physique.js';
import { Modeles } from '../moteur/modeles.js';
import { hasard } from '../moteur/maths.js';
import { solBatiment } from './terrain.js';
export const BOIS = '#5f4433', BOIS2 = '#6d5140', CREPI = '#cfc2a6', PIERRE = '#8f8c86', FER = '#4a4f55';
const ANG = { S: 0, N: Math.PI, E: Math.PI / 2, O: -Math.PI / 2 }, v = (x, y, z) => new THREE.Vector3(x, y, z);
// Vitres en losanges sertis de plomb, chacune un peu de travers : elles accrochent le ciel et luisent la nuit.
const VERRE = { cle: 'verre', vPars: 'attribute vec2 uvm; varying vec2 vUm;', vCorps: '#include <begin_vertex>\nvUm = uvm;', fPars: 'varying vec2 vUm;', fCorps: `vec2 a = vec2( vUm.x + vUm.y * .72, vUm.x - vUm.y * .72 ) * 5.6, q = abs( fract( a ) - .5 ); float pl = smoothstep( .455, .475, max( q.x, q.y ) ); vec2 h = al22( floor( a ) ) - .5; diffuseColor.rgb = mix( diffuseColor.rgb * ( .8 + .5 * h.x ), vec3( .05 ), pl ); totalEmissiveRadiance *= ( 1. - pl ) * ( .8 + .5 * h.y ); roughnessFactor = mix( .07, .6, pl ); normal = normalize( normal + repere( normal, vUm ) * vec3( h * .16, 0. ) );` }, vitre = () => matiere(VERRE, { color: '#2c3a42', emissive: '#ff9f45', emissiveIntensity: 0 });
export function creerBatiment(b, scene, col, decor, mobiles) {
  const al = hasard(b.id.length * 97 + Math.round(b.x * 13)), y0 = solBatiment(b), base = new THREE.Matrix4().makeRotationY(b.rot).setPosition(b.x, y0, b.z), F = new Forme(al), Vi = new Forme(al); F.base = Vi.base = base;
  const { l, p, h } = b, pente = b.pente, a = Math.atan(pente), yR = h + p / 2 * pente, genre = b.mur || 'colombage', monde = (x, y, z) => v(x, y, z).applyMatrix4(base), portes = [];
  const boiteCol = (x, y, z, dx, dy, dz, rot = 0, o = {}) => { const m = monde(x, y, z); return col.boite({ x: m.x, y: m.y, z: m.z, dx, dy, dz, rot: b.rot + rot, ...o }); };
  // Sol
  if (genre === 'bois') F.boite(0, -.06, 0, l, .16, p, '#6d5438', { b: .01, v: 0, m: K.terre });
  else for (let i = 0, n = Math.round(p / .34); i < n; i++) { const z = -p / 2 + (i + .5) * p / n, c = (al() - .5) * l * .6; F.boite((-l / 2 + c) / 2, -.03, z, l / 2 + c - .015, .1, p / n - .015, '#7e5a3f', { b: .012, v: .13 }); F.boite((l / 2 + c) / 2, -.03, z, l / 2 - c - .015, .1, p / n - .015, '#7e5a3f', { b: .012, v: .13 }); }
  boiteCol(0, -.5, 0, l / 2 + .1, .52, p / 2 + .1, 0, { camera: false });
  // Murs
  for (const id of 'SNEO') {
    const th = ANG[id], L = id === 'S' || id === 'N' ? l : p, dist = (id === 'S' || id === 'N' ? p : l) / 2, lieu = (u, w = 0) => [u * Math.cos(th) + (dist + w) * Math.sin(th), -u * Math.sin(th) + (dist + w) * Math.cos(th)];
    const bloc = (u, y, w, lu, hu, ep, c, o = {}) => { const [x, z] = lieu(u, w); F.boite(x, y, z, lu, hu, ep, c, { ...o, ry: th }); };
    const ouv = [...b.portes.filter(d => d.mur === id).map(d => ({ g: 'porte', u: d.x, l: d.l, y0: 0, y1: d.h, d })), ...b.fenetres.filter(f => f[0] === id).map(f => ({ g: 'fen', u: f[1], l: .95, y0: 1, y1: 1.95 }))].sort((m, n) => m.u - n.u);
    const mur = (u0, u1, ya, yb) => { const lu = u1 - u0, hu = yb - ya, u = (u0 + u1) / 2, y = (ya + yb) / 2; if (lu < .02 || hu < .02) return;
      if (genre === 'bois') { const n = Math.max(1, Math.round(lu / .33)); for (let i = 0; i < n; i++) bloc(u0 + (i + .5) * lu / n, y, 0, lu / n - .012, hu, .13, '#80583d', { v: .14, b: .015 }); }
      else if (genre === 'pierre') bloc(u, y, 0, lu, hu, .34, PIERRE, { b: .01, v: .02, m: K.moellons });
      else bloc(u, y, 0, lu, hu, .2, CREPI, { b: .01, v: .02, m: K.crepi }); };
    let u = -L / 2; for (const o of ouv) { mur(u, o.u - o.l / 2, 0, h); mur(o.u - o.l / 2, o.u + o.l / 2, o.y1, h); mur(o.u - o.l / 2, o.u + o.l / 2, 0, o.y0); u = o.u + o.l / 2; } mur(u, L / 2, 0, h);
    // Soubassement de pierre et obstacles, interrompus aux portes
    u = -L / 2; const segs = []; for (const o of ouv.filter(q => q.g === 'porte')) { segs.push([u, o.u - o.l / 2]); u = o.u + o.l / 2; } segs.push([u, L / 2]);
    for (const [s, e] of segs) { if (e - s < .05) continue; const [cx, cz] = lieu((s + e) / 2); boiteCol(cx, h / 2, cz, (e - s) / 2, h / 2, .2, th); if (genre !== 'pierre') for (let q = s; q < e - .02;) { const w = Math.min(e - q, .42 + al() * .4); bloc(q + w / 2, .12, 0, w - .015, .62 + al() * .06, .42, '#8d8c86', { v: .12, b: .05, m: K.pierre }); q += w; } }
    for (const o of ouv.filter(q => q.g === 'porte')) { const [cx, cz] = lieu(o.u); boiteCol(cx, (o.y1 + h) / 2, cz, o.l / 2, (h - o.y1) / 2, .2, th); }
    // Charpente apparente
    if (genre !== 'pierre') {
      const B = genre === 'bois' ? BOIS : BOIS, ep = .32; bloc(0, h - .09, 0, L + .2, .2, ep, B); for (const s of [-1, 1]) bloc(s * (L / 2 - .02), h / 2 + .2, 0, .23, h - .4, ep + .02, B);
      let pr = -L / 2; const bords = ouv.flatMap(o => [o.u - o.l / 2 - .08, o.u + o.l / 2 + .08]); for (const q of bords) bloc(q, (h + .4) / 2, 0, .16, h - .4, ep, B);
      if (genre === 'colombage') { const pans = []; for (const o of ouv) { pans.push([pr, o.u - o.l / 2 - .16]); pr = o.u + o.l / 2 + .16; } pans.push([pr, L / 2]); pans.forEach(([s, e], i) => { const w = e - s; if (w < .5) return; bloc((s + e) / 2, 1.42, 0, w, .15, ep - .04, B); if (w > .9) { const r = Math.atan2(1.2, w - .2) * (i % 2 ? 1 : -1), [x, z] = lieu((s + e) / 2); F.boite(x, 2.1, z, Math.hypot(1.15, w - .25), .14, ep - .06, B, { ry: th, rz: r }); } }); }
    }
    for (const o of ouv) {
      const ch = genre === 'pierre' ? .42 : .36; bloc(o.u, o.y1 + .08, 0, o.l + .5, .18, ch, BOIS); if (genre === 'pierre') for (const s of [-1, 1]) bloc(o.u + s * (o.l / 2 + .07), (o.y0 + o.y1) / 2, 0, .15, o.y1 - o.y0, ch, BOIS);
      if (o.g === 'fen') { bloc(o.u, o.y0 - .04, .06, o.l + .3, .1, ch + .14, BOIS); bloc(o.u, 1.475, 0, .06, .95, .08, BOIS2); bloc(o.u, 1.475, 0, .95, .06, .08, BOIS2); const [x, z] = lieu(o.u); Vi.boite(x, 1.475, z, .95, .95, .03, '#ffffff', { ry: th, b: 0, v: 0 });
        for (const s of [-1, 1]) for (let i = 0; i < 2; i++) bloc(o.u + s * (o.l / 2 + .16 + i * .23), 1.475, genre === 'pierre' ? .22 : .2, .22, 1.02, .05, b.volets || '#7b5440', { v: .06 }); }
      else { const [x, z] = lieu(o.u), feuilles = []; const larg = o.d.double ? o.l / 2 : o.l;
        for (const s of o.d.double ? [-1, 1] : [-1]) { const G = new Forme(al), pl = Math.round(larg / .24); for (let i = 0; i < pl; i++) G.boite(-s * (i + .5) * larg / pl, o.y1 / 2, 0, larg / pl - .012, o.y1 - .05, .07, b.volets && !o.d.double ? b.volets : '#8a5c3e', { v: .1, b: .012 }); for (const yy of [.45, o.y1 - .4]) { G.boite(-s * larg * .46, yy, .045, larg * .86, .11, .03, FER, { b: .01, m: K.crepi }); G.boite(-s * larg * .46, yy, -.045, larg * .86, .11, .03, FER, { b: .01, m: K.crepi }); } for (const w of [-1, 1]) { G.boite(-s * (larg - .16), 1.08, w * .075, .05, .22, .05, '#2f3338', { b: .015, m: K.crepi }); }
          const m = G.maille(), piv = new THREE.Group(); piv.add(m); const [px, pz] = lieu(o.u + s * o.l / 2); piv.position.copy(monde(px, 0, pz)); piv.rotation.y = b.rot + th; scene.add(piv);
          feuilles.push({ piv, s, r0: b.rot + th, larg, col: col.boite({ x: piv.position.x, y: y0 + o.y1 / 2, z: piv.position.z, dx: larg / 2, dy: o.y1 / 2, dz: .07, rot: 0, portee: larg + .4 }) }); }
        const d = { id: o.d.id, clef: o.d.clef, nom: b.nom, double: !!o.d.double, feuilles, centre: monde(x, 1.1, z), dehors: v(Math.sin(b.rot + th), 0, Math.cos(b.rot + th)), k: 0, cible: 0 }; portes.push(d); bougerPorte(d, 0); }
    }
    if (id === 'E' || id === 'O') { // pignon
      const [x, z] = lieu(0), hp = yR - h, T = (dy, e, c) => F.prisme([[-p / 2 + dy, 0], [p / 2 - dy, 0], [0, hp - dy * pente]], e, c, x, h, z, th, { v: .03, m: genre === 'pierre' ? K.moellons : genre === 'bois' ? K.bois : K.crepi }); T(0, genre === 'pierre' ? .3 : .18, genre === 'pierre' ? PIERRE : genre === 'bois' ? '#7c553b' : CREPI);
      if (genre !== 'pierre') { bloc(0, h + hp / 2 - .1, 0, .18, hp - .2, .3, BOIS); for (const s of [-1, 1]) { const u1 = s * p * .25; bloc(u1, h + hp * .23, 0, .15, hp * .44, .28, BOIS); } bloc(0, h + hp * .46, 0, p * .5, .15, .28, BOIS); }
      const [gx, gz] = lieu(0); boiteCol(gx, h + hp * .28, gz, p * .3, hp * .28, .15, th, { solide: false });
    }
  }
  // Toit
  const dx = .5, dz = .55, Ls = (p / 2 + dz) / Math.cos(a), chaume = b.toit === 'chaume';
  for (const s of [-1, 1]) {
    const pt = (d, e = 0) => [yR - d * Math.sin(a) + e * Math.cos(a), s * (d * Math.cos(a) + e * Math.sin(a))], [yc, zc] = pt(Ls / 2, .03); F.boite(0, yc, zc, l + dx * 2 - .1, .09, Ls, '#6a4833', { rx: s * a, b: .01, v: 0 });
    const m = monde(0, yc, zc), q = new THREE.Quaternion().setFromRotationMatrix(base).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(s * a, 0, 0))); col.boite({ x: m.x, y: m.y, z: m.z, dx: l / 2 + dx, dy: .16, dz: Ls / 2, q, solide: false, portee: Math.hypot(l / 2 + dx, p / 2 + dz) });
    { const [yl, zl] = pt(Ls / 2, chaume ? .16 : .1); F.boite(0, yl, zl, l + dx * 2 - .04, chaume ? .3 : .1, Ls, chaume ? '#8a7752' : b.tCoul, { rx: s * a, b: .02, v: 0, m: chaume ? K.chaume : K.pierre, r: 2 }); }
    if (chaume) { const n = Math.round(Ls / .95); for (let i = 0; i < n; i++) { const [yy, zz] = pt((i + .5) * Ls / n, .19); F.boite(0, yy, zz, l + dx * 2 + .02 * (i % 2), .26, Ls / n + .26, '#8a7752', { rx: s * (a - .085), b: .06, v: .08, bas: .16, m: K.chaume, r: 1 }); } }
    else { const n = Math.round(Ls / .4); for (let i = 0; i < n; i++) for (let x = -l / 2 - dx + (i % 2 ? -.16 : 0), w; x < l / 2 + dx - .06; x += w) { w = .32 + al() * .1; const g = Math.max(x, -l / 2 - dx), e = Math.min(x + w, l / 2 + dx), [yy, zz] = pt((i + .5) * Ls / n + (al() - .5) * .03, .12); if (e - g < .06) continue; F.boite((g + e) / 2, yy, zz, e - g - .012, .055, Ls / n + .12, b.tCoul, { rx: s * (a - .11), rz: (al() - .5) * .03, b: .018, v: .2, m: K.pierre, r: 1 }); } }
    for (const e of [-1, 1]) { const [yy, zz] = pt(Ls / 2, -.02); F.boite(e * (l / 2 + dx - .02), yy, zz, .1, .26, Ls + .05, BOIS, { rx: s * a }); }
    for (let x = -l / 2 + 1.2; x < l / 2 - .5; x += 1.5) { const [yy, zz] = pt(Ls / 2 - .3, -.09); F.boite(x, yy, zz, .13, .15, Ls - .9, BOIS, { rx: s * a, b: .015 }); }
  }
  if (chaume) { F.boite(0, yR + .24, 0, l + dx * 2 + .06, .3, .8, '#7c6a48', { b: .12, v: .05, m: K.chaume }); for (let x = -l / 2 - dx + .5; x < l / 2 + dx - .3; x += .85) for (const s of [-1, 1]) F.boite(x, yR + .26, s * .3, .05, .05, .7, '#5b4a33', { rx: s * a, ry: .5 * s, b: .01, r: 1 }); }
  else for (let x = -l / 2 - dx; x < l / 2 + dx - .1; x += .44) F.boite(x + .22, yR + .17, 0, .42, .16, .36, b.tCoul, { b: .06, v: .14, m: K.pierre });
  for (let x = -l / 2 + 2, n = Math.max(1, Math.round(l / 3)); x < l / 2 - 1; x += l / n) F.boite(x, h - .02, 0, .2, .24, p, BOIS, { b: .02 });
  F.boite(0, yR - .16, 0, l, .2, .16, BOIS, { b: .02 });
  // Cheminée : conduit dehors, âtre dedans
  if (b.cheminee) {
    const { x, z } = b.cheminee, s = Math.sign(x), ht = yR + .9, pierres = (cx, cy, cz, w, hh, d) => F.boite(cx, cy, cz, w, hh, d, '#8b8881', { b: .03, v: .03, m: K.moellons });
    pierres(x + s * .42, h * .45, z, .75, h * .9 + .4, 1.7); pierres(x + s * .42, (h * .9 + ht) / 2, z, .65, ht - h * .9 + .1, .95); F.boite(x + s * .42, ht + .06, z, .85, .14, 1.15, '#6e716f', { b: .04, m: K.pierre }); boiteCol(x + s * .42, h / 2, z, .4, h / 2, .88);
    if (genre !== 'pierre') { for (const c of [-1, 1]) pierres(x - s * .42, .6, z + c * .78, .62, 1.2, .34); pierres(x - s * .42, 1.62, z, .66, .84, 1.96); F.boite(x - s * .72, 1.24, z, .2, .18, 2.05, BOIS); pierres(x - s * .3, h / 2 + 1.1, z, .4, h - 1.3, 1.2); F.boite(x - s * .42, .05, z, .7, .1, 1.3, '#4a4744', { m: K.pierre }); F.boite(x - s * .15, .7, z, .06, 1.1, 1.24, '#26221f', { m: K.pierre }); boiteCol(x - s * .42, 1, z, .33, 1, .97);
      F.poutre(v(x - s * .5, .16, z - .35), v(x - s * .42, .2, z + .32), .15, '#4a3226'); F.poutre(v(x - s * .3, .17, z + .3), v(x - s * .5, .28, z - .25), .14, '#553a2b'); }
  }
  // Auvent de la forge, foyer et enclume
  if (b.auvent) {
    const z0 = p / 2, z1 = p / 2 + b.auvent, y1 = 2.2, y2 = h + .05, an = Math.atan((y2 - y1) / b.auvent), Lz = Math.hypot(b.auvent + .4, y2 - y1); for (const x of [-l / 2 + .2, 0, l / 2 - .2]) { F.boite(x, y1 / 2, z1 - .15, .22, y1, .22, BOIS); F.boite(x, .08, z1 - .15, .4, .3, .4, '#8d8c86', { b: .05, m: K.pierre }); const m = monde(x, 0, z1 - .15); col.rond({ x: m.x, z: m.z, r: .2, y0: y0 - 1, y1: y0 + 2.4 }); F.poutre(v(x, y1 - .7, z1 - .15), v(x + (x > 0 ? -.55 : .55), y1 - .05, z1 - .15), .13, BOIS); F.boite(x, (y1 + y2) / 2 - .08, (z0 + z1) / 2, .15, .17, Lz - .2, BOIS, { rx: an }); }
    F.boite(0, y1, z1 - .15, l, .2, .22, BOIS); const n = 9; F.boite(0, (y1 + y2) / 2 + .05, (z0 + z1) / 2 + .15, l + .5, .07, Lz, '#6a4833', { rx: an, b: .01 }); const mc = monde(0, (y1 + y2) / 2 + .05, (z0 + z1) / 2 + .15); col.boite({ x: mc.x, y: mc.y, z: mc.z, dx: l / 2 + .25, dy: .14, dz: Lz / 2, q: new THREE.Quaternion().setFromRotationMatrix(base).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(an, 0, 0))), solide: false, portee: 5 });
    for (let i = 0; i < n; i++) for (let x = -l / 2 - .25 + (i % 2 ? .16 : 0), w; x < l / 2 + .2; x += w) { w = .34 + al() * .1; const t = (i + .5) / n; F.boite(x + w / 2, y2 + (y1 - y2) * t + .15 - .06 * t, z0 + (b.auvent + .4) * t, w - .012, .05, Lz / n + .1, b.tCoul, { rx: an - .1, v: .2, b: .015, m: K.pierre }); }
    F.boite(-2.5, .45, 4.5, 1.5, .95, 1.2, '#8b8881', { b: .04, m: K.moellons }); F.boite(-2.5, .94, 4.5, 1.1, .08, .82, '#3a2a22', { m: K.terre }); for (const s of [-1, 1]) F.boite(-2.5 + s * .66, 1.06, 4.5, .18, .24, 1.2, '#85867f', { b: .03, m: K.pierre }); boiteCol(-2.5, .5, 4.5, .75, .55, .6, 0, { camera: false });
    F.boite(-.95, .26, 4.45, .5, .52, .42, '#7a5236', { b: .05 }); F.boite(-.95, .58, 4.45, .34, .14, .24, '#565c63', { m: K.crepi }); F.boite(-.95, .74, 4.45, .62, .18, .26, '#6d747c', { b: .035, m: K.crepi }); F.boite(-1.36, .76, 4.45, .28, .1, .14, '#6d747c', { b: .04, m: K.crepi }); boiteCol(-.95, .4, 4.45, .38, .42, .24, 0, { camera: false });
  }
  const maill = F.maille(); maill.name = 'batiment ' + b.id; scene.add(maill);
  const vi = new THREE.Mesh(Vi.geometrie(), vitre()); vi.name = 'vitres'; scene.add(vi);
  // Mobilier
  for (const [n, x, y, z, r, e = 1] of b.meubles) { const m = new THREE.Matrix4().makeRotationY(r).scale(v(e, e, e)).setPosition(x, y + .02, z); m.premultiply(base); if (PHYSIQUE[n]) { mobiles.push({ n, m, maison: b.id }); continue; } decor.poser(n, m, b.id); const bb = Modeles.boite(n); if (y < .3 && (bb.max.y - bb.min.y) * e > .3) { const c = v((bb.min.x + bb.max.x) / 2 * e, 0, (bb.min.z + bb.max.z) / 2 * e).applyAxisAngle(v(0, 1, 0), r); boiteCol(x + c.x, y + (bb.min.y + bb.max.y) / 2 * e, z + c.z, (bb.max.x - bb.min.x) / 2 * e * .92, (bb.max.y - bb.min.y) / 2 * e, (bb.max.z - bb.min.z) / 2 * e * .92, r, { camera: false }); } }
  const inv = base.clone().invert(), feux = b.feux.map(f => ({ ...f, pos: monde(f.x, f.y, f.z), dedans: !f.forge }));
  return { b, base, y0, portes, maill, vitres: vi.material, feux, monde, dedans: q => { const w = v(q.x, q.y, q.z).applyMatrix4(inv); return Math.abs(w.x) < l / 2 && Math.abs(w.z) < p / 2 && w.y > -.6 && w.y < yR; } };
}
export function bougerPorte(d, k) {
  d.k = k; const e = k * k * (3 - 2 * k);
  for (const f of d.feuilles) { const r = f.r0 + e * 1.75 * (d.sens || 1) * -f.s; f.piv.rotation.y = r; const c = f.col, u = -f.s * f.larg / 2; c.rot = r; c.x = f.piv.position.x + Math.cos(r) * u; c.z = f.piv.position.z - Math.sin(r) * u; c.ax.set(Math.cos(r), 0, -Math.sin(r)); c.az.set(Math.sin(r), 0, Math.cos(r)); }
}
