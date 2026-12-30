import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Mesh, Vector3 } from 'three';
import type { Course } from '../course/course.ts';
import type { Rail } from '../course/rail.ts';
import { CAST_LAYER } from './cascades.ts';
import { MIRROR_LAYER } from './mirror.ts';
import { stripedSteel } from './paint.ts';
import { SHADE_LAYER } from './shade.ts';
import type { Look, Solids } from './solid.ts';

const RED = new Color(0.62, 0.022, 0.02), SILVER = new Color(0.62, 0.63, 0.67);

/** Tube : un cercle balayé le long de la courbe, fermé par deux bouts arrondis. uv = (tour, mètres). @param SEG côtés du cercle @param step longueur d'un anneau, en mètres @param CAP anneaux de chaque bout */
function tubeGeometry(r: Rail, SEG = 28, step = 0.35, CAP = 5) {
  const RINGS = Math.max(6, Math.round(r.length / step)), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = new Vector3(), d = new Vector3(), right = new Vector3(), up = new Vector3(), n = new Vector3();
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

/** Rails, tubes et boxes d'une piste, avec leurs pieds plantés dans la neige. L'acier rayé reste à part : il renvoie le ciel et la neige. */
export function buildRails(course: Course, solids: Solids) {
  if (!course.rails.length) return null;
  const iron: Look = { color: new Color(0x3c4048), rough: 0.5, metal: 0.5 }, deck: Look = { color: new Color(0xc9ced8), rough: 0.42 }, edge: Look = { color: RED, rough: 0.38 };
  const steel: ConstructorParameters<typeof Rails>[0] = [];
  for (const r of course.rails) {
    // l'hélice garde le même angle quel que soit le diamètre
    if (r.kind === 'tube') steel.push({ rail: r, fine: tubeGeometry(r), plain: tubeGeometry(r, 10, 1.2, 2), pitch: r.radius * 3.3 });
    else {
      const w = r.half, h = r.radius * 2;
      solids.add(sweep(r, [[-w + 0.05, 0], [w - 0.05, 0]]), deck, { mirrored: true });
      // chants d'acier rouges, puis caisson rayé
      for (const k of [-1, 1]) solids.add(sweep(r, k < 0 ? [[-w, -0.05], [-w, 0], [-w + 0.05, 0.002], [-w + 0.05, -0.05]] : [[w - 0.05, -0.05], [w - 0.05, 0.002], [w, 0], [w, -0.05]]), edge, { mirrored: true });
      const crate = () => sweep(r, [[-w + 0.02, -0.05], [-w + 0.02, -h], [w - 0.02, -h], [w - 0.02, -0.05]].reverse() as Array<[number, number]>);
      steel.push({ rail: r, fine: crate(), plain: crate(), pitch: 0.9 });
    }
    // pieds : un tous les trois mètres environ, seulement là où le rail est décollé de la neige
    const p = new Vector3(), n = Math.max(2, Math.round(r.length / 3.2)), low = r.kind === 'tube' ? r.radius * 1.9 : r.radius * 1.8;
    for (let i = 0; i < n; i++) {
      r.at(((i + 0.5) / n) * r.length, p);
      for (const x of r.half > 0.4 ? [-r.half * 0.7, r.half * 0.7] : [0]) {
        const y = course.height(p.x + x, p.z), top = p.y - low, len = top - y;
        if (len < 0.06) continue;
        solids.add(new CylinderGeometry(0.045, 0.045, len + 0.4, 8).translate(p.x + x, top - (len + 0.4) / 2 + 0.03, p.z), iron);
        solids.add(new BoxGeometry(0.34, 0.03, 0.34).translate(p.x + x, y + 0.02, p.z), iron);
      }
    }
  }
  return new Rails(steel);
}

/** Une forme par rail, du haut vers le bas de la piste, dans un seul tampon : une tranche de piste se dessine en un appel. */
function strip(parts: Array<{ geometry: BufferGeometry; pitch: number }>) {
  const flat = parts.map(({ geometry: g, pitch }) => { const f = g.index ? g.toNonIndexed() : g; return { f, pitch, n: f.getAttribute('position').count }; }), total = flat.reduce((a, p) => a + p.n, 0), start = [0];
  const attributes: Record<string, BufferAttribute> = {};
  for (const { n } of flat) start.push(start.at(-1)! + n);
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const out = new Float32Array(total * size);
    flat.forEach(({ f }, i) => out.set(f.getAttribute(name).array, start[i] * size));
    attributes[name] = new BufferAttribute(out, size);
  }
  // le pas de l'hélice est écrit dans les sommets
  attributes.aPitch = new BufferAttribute(Float32Array.from(flat.flatMap((p) => Array<number>(p.n).fill(p.pitch))), 1);
  for (const { f } of flat) f.dispose();
  return { attributes, start };
}

/** L'acier rayé des rails. Fin à l'écran, simplifié dans les ombres et les reflets ; seuls ceux qui sont proches sont dessinés. */
export class Rails {
  readonly group = new Group();
  private readonly from: number[]; private readonly to: number[];
  private readonly parts: Array<{ mesh: Mesh; start: number[] }>;

  constructor(steel: Array<{ rail: Rail; fine: BufferGeometry; plain: BufferGeometry; pitch: number }>) {
    steel.sort((a, b) => a.rail.s0 - b.rail.s0);
    this.from = steel.map((k) => k.rail.s0); this.to = steel.map((k) => k.rail.s1);
    const mat = stripedSteel(RED, SILVER), fine = strip(steel.map((k) => ({ geometry: k.fine, pitch: k.pitch }))), plain = strip(steel.map((k) => ({ geometry: k.plain, pitch: k.pitch })));
    this.parts = [[fine], [plain, CAST_LAYER, CAST_LAYER + 1, CAST_LAYER + 2, SHADE_LAYER], [plain, MIRROR_LAYER]].map(([shape, ...layers]) => {
      const { attributes, start } = shape as typeof fine, g = new BufferGeometry(), mesh = new Mesh(g, mat);
      for (const [k, v] of Object.entries(attributes)) g.setAttribute(k, v);
      mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
      if (layers.length) { mesh.layers.disableAll(); for (const l of layers as number[]) mesh.layers.enable(l); }
      this.group.add(mesh);
      return { mesh, start };
    });
  }

  private show(part: number, a: number, b: number) {
    const { mesh, start } = this.parts[part], { from, to } = this;
    let i = 0, j = from.length;
    while (i < j && to[i] < a) i++;
    while (j > i && from[j - 1] > b) j--;
    mesh.visible = j > i;
    if (j > i) mesh.geometry.setDrawRange(start[i], start[j] - start[i]);
  }
  /** mêmes réglages que `Solids.aim` */
  aim(cam: number, down: number, skier: number, far: number) {
    this.show(0, down > 0.7 ? cam - 6 : cam - far, down < -0.7 ? cam + 6 : cam + far);
    this.show(2, skier - 25, skier + 45);
  }
  /** les cascades sont dessinées l'une après l'autre : la même forme sert aux trois */
  cast(at: Vector3, half: number) { this.show(1, -at.z - half * 1.3 - 6, -at.z + half * 1.3 + 6); }
}
