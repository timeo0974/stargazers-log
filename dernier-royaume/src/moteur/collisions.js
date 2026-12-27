// Collisions : cercles et boîtes orientées rangés dans une grille. Sert au déplacement, à la caméra et au sol des planchers.
import * as THREE from 'three';
const T = 4, clef = (i, k) => i * 4096 + k, v = new THREE.Vector3();
export class Collisions {
  constructor() { this.cases = new Map(); this.tous = []; }
  ranger(c, x, z, r) { for (let i = Math.floor((x - r) / T); i <= Math.floor((x + r) / T); i++) for (let k = Math.floor((z - r) / T); k <= Math.floor((z + r) / T); k++) { const q = clef(i, k); let l = this.cases.get(q); if (!l) this.cases.set(q, l = []); l.push(c); } this.tous.push(c); c.vu = 0; return c; }
  // demi-tailles dx, dy, dz ; rot autour de Y ; q : orientation libre (toits, caméra seulement)
  boite(o) {
    const c = { genre: 'boite', solide: true, camera: true, actif: true, rot: 0, ...o }; this.orienter(c);
    return this.ranger(c, c.x, c.z, c.portee ?? Math.hypot(c.dx, c.dy * (c.q ? 1 : 0), c.dz));
  }
  orienter(c) { const q = c.q || new THREE.Quaternion().setFromAxisAngle(v.set(0, 1, 0), c.rot); c.ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q); c.ay = new THREE.Vector3(0, 1, 0).applyQuaternion(q); c.az = new THREE.Vector3(0, 0, 1).applyQuaternion(q); }
  rond(o) { const c = { genre: 'rond', solide: true, camera: false, actif: true, ...o }; return this.ranger(c, c.x, c.z, c.r); }
  *autour(x, z, r) {
    const n = ++Collisions.passe;
    for (let i = Math.floor((x - r) / T); i <= Math.floor((x + r) / T); i++) for (let k = Math.floor((z - r) / T); k <= Math.floor((z + r) / T); k++) for (const c of this.cases.get(clef(i, k)) || []) if (c.actif && c.vu !== n) { c.vu = n; yield c; }
  }
  // Repousse un cylindre (rayon r, de pied à pied + h) hors des obstacles. Modifie p, renvoie vrai si contact.
  repousser(p, r, h, marche = .38, ignore = null) {
    let touche = false;
    for (let essai = 0; essai < 4; essai++) {
      let bouge = false;
      for (const c of [...this.autour(p.x, p.z, r + .2)]) {
        if (!c.solide || c === ignore) continue;
        const y0 = c.genre === 'rond' ? c.y0 : c.y - c.dy, y1 = c.genre === 'rond' ? c.y1 : c.y + c.dy; if (y1 <= p.y + marche || y0 >= p.y + h) continue;
        const X = p.x - c.x, Z = p.z - c.z;
        if (c.genre === 'rond') { const d = Math.hypot(X, Z), m = r + c.r; if (d < m) { const k = d > 1e-4 ? (m - d) / d : 0; p.x += k ? X * k : m; p.z += Z * k; bouge = true; } continue; }
        const lx = X * c.ax.x + Z * c.ax.z, lz = X * c.az.x + Z * c.az.z, qx = Math.max(-c.dx, Math.min(c.dx, lx)), qz = Math.max(-c.dz, Math.min(c.dz, lz)); let ex = lx - qx, ez = lz - qz; const d = Math.hypot(ex, ez);
        if (d >= r) continue;
        if (d > 1e-4) { const k = (r - d) / d; ex *= k; ez *= k; } else { const px = c.dx - Math.abs(lx), pz = c.dz - Math.abs(lz); if (px < pz) { ex = (px + r) * Math.sign(lx || 1); ez = 0; } else { ez = (pz + r) * Math.sign(lz || 1); ex = 0; } }
        p.x += c.ax.x * ex + c.az.x * ez; p.z += c.ax.z * ex + c.az.z * ez; bouge = true;
      }
      if (!bouge) break; touche = true;
    }
    return touche;
  }
  // Hauteur du plus haut dessus de boîte accessible sous les pieds
  dessus(x, z, r, pied, marche = .38) {
    let y = -Infinity;
    for (const c of this.autour(x, z, r)) {
      if (!c.solide) continue; const h = c.genre === 'rond' ? c.y1 : c.y + c.dy; if (h > pied + marche || h <= y) continue; const X = x - c.x, Z = z - c.z;
      if (c.genre === 'rond' ? Math.hypot(X, Z) < c.r + r * .5 : Math.abs(X * c.ax.x + Z * c.ax.z) < c.dx + r * .5 && Math.abs(X * c.az.x + Z * c.az.z) < c.dz + r * .5) y = h;
    }
    const h = this.mobiles?.dessus(x, z, r, pied) ?? -Infinity; return Math.max(y, h);
  }
  // Distance libre le long d'un rayon (caméra)
  rayon(o, d, max) {
    let t = max; const mx = o.x + d.x * max / 2, mz = o.z + d.z * max / 2;
    for (const c of this.autour(mx, mz, max / 2 + .5)) {
      if (!c.camera || c.genre === 'rond') continue; const X = o.x - c.x, Y = o.y - c.y, Z = o.z - c.z; let a = 0, b = t, ok = true;
      for (const [ax, dem] of [[c.ax, c.dx], [c.ay, c.dy], [c.az, c.dz]]) { const oo = X * ax.x + Y * ax.y + Z * ax.z, dd = d.x * ax.x + d.y * ax.y + d.z * ax.z; if (Math.abs(dd) < 1e-6) { if (Math.abs(oo) > dem) { ok = false; break; } continue; } let t1 = (-dem - oo) / dd, t2 = (dem - oo) / dd; if (t1 > t2) [t1, t2] = [t2, t1]; a = Math.max(a, t1); b = Math.min(b, t2); if (a > b) { ok = false; break; } }
      if (ok && a > 1e-3 && a < t) t = a;
    }
    return t;
  }
}
Collisions.passe = 0;
