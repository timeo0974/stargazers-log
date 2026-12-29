import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Course } from '../course/course.ts';
import type { Rail } from '../course/rail.ts';
import { weathered } from './atmosphere.ts';
import { castsNear } from './cascades.ts';
import { reflects } from './mirror.ts';
import { stripedSteel } from './paint.ts';
import { merge } from './park.ts';
import { castsShade } from './shade.ts';

const RED = new Color(0.62, 0.022, 0.02), SILVER = new Color(0.62, 0.63, 0.67);

/** Tube : un cercle balayé le long de la courbe, fermé par deux bouts arrondis. uv = (tour, mètres). */
function tubeGeometry(r: Rail) {
  const SEG = 28, RINGS = Math.max(10, Math.round(r.length / 0.35)), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = new Vector3(), d = new Vector3(), right = new Vector3(), up = new Vector3(), n = new Vector3(), CAP = 5;
  // bouts : quelques anneaux qui se referment
  const rows: Array<{ t: number; k: number; tilt: number }> = [];
  for (let i = 0; i <= CAP; i++) { const a = (i / CAP) * Math.PI * 0.5; rows.push({ t: -Math.cos(a) * r.radius * 0.55, k: Math.sin(a), tilt: -Math.cos(a) }); }
  for (let i = 1; i < RINGS; i++) rows.push({ t: (i / RINGS) * r.length, k: 1, tilt: 0 });
  for (let i = CAP; i >= 0; i--) { const a = (i / CAP) * Math.PI * 0.5; rows.push({ t: r.length + Math.cos(a) * r.radius * 0.55, k: Math.sin(a), tilt: Math.cos(a) }); }
  rows.forEach(({ t, k, tilt }, i) => {
    r.at(t, p, d);
    right.set(-d.z, 0, d.x).normalize(); up.crossVectors(right, d);
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      n.copy(up).multiplyScalar(Math.cos(a)).addScaledVector(right, Math.sin(a));
      pos.push(p.x - up.x * r.radius + n.x * r.radius * k, p.y - up.y * r.radius + n.y * r.radius * k, p.z - up.z * r.radius + n.z * r.radius * k);
      n.multiplyScalar(Math.max(k, 0.001)).addScaledVector(d, tilt).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(j / SEG, t);
      if (i < rows.length - 1 && j < SEG) { const o = i * (SEG + 1) + j, q = o + SEG + 1; idx.push(o, o + 1, q, o + 1, q + 1, q); }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

/** Profil plat balayé : dessus de box, flancs, chants. `x` et `y` en mètres depuis le dessus. */
function sweep(r: Rail, section: Array<[number, number]>, inset = 0) {
  const N = Math.max(6, Math.round(r.length / 0.4)), pos: number[] = [], uv: number[] = [], idx: number[] = [], p = new Vector3(), d = new Vector3(), right = new Vector3(), up = new Vector3();
  for (let i = 0; i <= N; i++) {
    const t = inset + (i / N) * (r.length - inset * 2);
    r.at(t, p, d); right.set(-d.z, 0, d.x).normalize(); up.crossVectors(right, d);
    section.forEach(([x, y], j) => {
      pos.push(p.x + right.x * x + up.x * y, p.y + right.y * x + up.y * y, p.z + right.z * x + up.z * y); uv.push(j / (section.length - 1), t);
      if (i < N && j < section.length - 1) { const o = i * section.length + j, q = o + section.length; idx.push(o, o + 1, q, o + 1, q + 1, q); }
    });
  }
  // les deux bouts
  for (const i of [0, N]) for (let j = 1; j < section.length - 2; j++) { const o = i * section.length; if (i) idx.push(o, o + j, o + j + 1); else idx.push(o, o + j + 1, o + j); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/** Rails, tubes et boxes d'une piste, avec leurs pieds plantés dans la neige. */
export function buildRails(course: Course) {
  const g = new Group();
  if (!course.rails.length) return g;
  const wrap = stripedSteel(RED, SILVER, 0.9), iron = weathered(new MeshStandardMaterial({ color: 0x3c4048, roughness: 0.5, metalness: 0.5 }), { shade: 0.3, taps: 2 });
  const deck = weathered(new MeshStandardMaterial({ color: 0xc9ced8, roughness: 0.42 }), { shade: 0.3, taps: 3 }), edge = weathered(new MeshStandardMaterial({ color: RED, roughness: 0.38 }), { shade: 0.3, taps: 2 });
  const add = (b: BufferGeometry, m: MeshStandardMaterial) => { const k = new Mesh(b, m); k.matrixAutoUpdate = false; g.add(reflects(castsShade(castsNear(k)))); };
  for (const r of course.rails) {
    // l'hélice garde le même angle quel que soit le diamètre
    if (r.kind === 'tube') add(tubeGeometry(r), stripedSteel(RED, SILVER, r.radius * 3.3));
    else {
      const w = r.half, h = r.radius * 2;
      add(sweep(r, [[-w + 0.05, 0], [w - 0.05, 0]]), deck);
      // chants d'acier rouges, puis caisson rayé
      add(merge([-1, 1].map((k) => sweep(r, k < 0 ? [[-w, -0.05], [-w, 0], [-w + 0.05, 0.002], [-w + 0.05, -0.05]] : [[w - 0.05, -0.05], [w - 0.05, 0.002], [w, 0], [w, -0.05]]))), edge);
      add(sweep(r, [[-w + 0.02, -0.05], [-w + 0.02, -h], [w - 0.02, -h], [w - 0.02, -0.05]].reverse() as Array<[number, number]>), wrap);
    }
    // pieds : un tous les trois mètres environ, seulement là où le rail est décollé de la neige
    const feet: BufferGeometry[] = [];
    const p = new Vector3(), n = Math.max(2, Math.round(r.length / 3.2)), low = r.kind === 'tube' ? r.radius * 1.9 : r.radius * 1.8;
    for (let i = 0; i < n; i++) {
      r.at(((i + 0.5) / n) * r.length, p);
      for (const x of r.half > 0.4 ? [-r.half * 0.7, r.half * 0.7] : [0]) {
        const y = course.height(p.x + x, p.z), top = p.y - low, len = top - y;
        if (len < 0.06) continue;
        feet.push(new CylinderGeometry(0.045, 0.045, len + 0.4, 8).translate(p.x + x, top - (len + 0.4) / 2 + 0.03, p.z), new BoxGeometry(0.34, 0.03, 0.34).translate(p.x + x, y + 0.02, p.z));
      }
    }
    if (feet.length) add(merge(feet), iron);
  }
  return g;
}
