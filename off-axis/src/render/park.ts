import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type Material,
} from 'three';
import type { Course } from '../course/course.ts';
import { rng } from '../course/maths.ts';
import { weathered } from './atmosphere.ts';
import { castsNear } from './cascades.ts';
import { reflects } from './mirror.ts';
import { castsShade as bakes } from './shade.ts';

/** Le télésiège longe la piste à gauche, côté soleil : l'ombre des câbles et des sièges balaie la neige. */
export const LIFT = { x: -26.5, gauge: 2.5, tower: 88, height: 10.6, pace: 2.6, gap: 17 };

const RED = new Color(0.56, 0.02, 0.018), GREY = new Color(0.3, 0.32, 0.36), DARK = new Color(0.035, 0.038, 0.048), SNOW = new Color(0.86, 0.885, 0.95);
const paint = (color: Color, roughness = 0.6, metalness = 0) => weathered(new MeshStandardMaterial({ color, roughness, metalness }), { shade: 0.3, taps: 2 });
const casts = <T extends Mesh>(o: T) => castsNear(bakes(o));

/** Réunit des formes simples en une seule. */
export function merge(list: BufferGeometry[]) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g)), g = new BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3]] as const) {
    const out = new Float32Array(parts.reduce((n, p) => n + p.getAttribute(name).array.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p.getAttribute(name).array, o); o += p.getAttribute(name).array.length; }
    g.setAttribute(name, new BufferAttribute(out, size));
  }
  return g;
}

/** Une forme par matière, répétée à plusieurs endroits. */
function scatter(group: Group, geometry: BufferGeometry, material: Material, at: Matrix4[]) {
  const o = new InstancedMesh(geometry, material, at.length);
  at.forEach((m, i) => o.setMatrixAt(i, m));
  o.computeBoundingSphere();
  group.add(casts(o));
  return o;
}

/** Tout le mobilier du park : pylônes protégés, projecteurs, jalons, télésiège. */
export class ParkSet {
  readonly group = new Group();
  private readonly chairs: InstancedMesh[] = [];
  private readonly length: number;
  private readonly path: (d: number) => { x: number; y: number; z: number };
  private readonly m = new Matrix4();

  constructor(course: Course) {
    const { centerX, height, netOffset, finish } = course, grey = paint(GREY, 0.42, 0.55), dark = paint(DARK, 0.5, 0.3), red = paint(RED, 0.5), snow = paint(SNOW, 0.9), r = rng(31);
    const lamp = weathered(new MeshStandardMaterial({ color: new Color(0.62, 0.66, 0.72), roughness: 0.16, metalness: 0.5, emissive: new Color(0.5, 0.56, 0.62), emissiveIntensity: 0.5 }), { shade: 0.3, taps: 2 });
    // --- pylônes d'éclairage : tube gris, protection rouge épaisse au pied, projecteurs en tête
    const right: Matrix4[] = [], heads: Matrix4[] = [];
    for (let s = 34, i = 0; s < finish + 40; s += 36 + 8 * r(), i++) {
      const side = i % 4 === 3 ? -1 : 1, x = centerX(s) + side * (netOffset(s) + 0.55), m = new Matrix4().makeRotationZ((r() - 0.5) * 0.03).setPosition(x, height(x, -s) - 0.35, -s);
      right.push(m);
      // les lampes regardent la piste
      if (i % 2 === 0) heads.push(m.clone().multiply(new Matrix4().makeRotationY(side * Math.PI * 0.5)));
    }
    scatter(this.group, merge([new CylinderGeometry(0.15, 0.22, 11.6, 12).translate(0, 5.8, 0), new CylinderGeometry(0.2, 0.2, 0.05, 12).translate(0, 8.1, 0)]), grey, right);
    scatter(this.group, merge([new CylinderGeometry(0.52, 0.52, 2.15, 18).translate(0, 1.42, 0), new TorusGeometry(0.49, 0.045, 5, 14).rotateX(Math.PI / 2).translate(0, 2.5, 0)]), red, right);
    scatter(this.group, merge([0.55, 1.45, 2.1].map((y) => new CylinderGeometry(0.532, 0.532, 0.055, 18, 1, true).translate(0, y, 0))), dark, right);
    scatter(this.group, new SphereGeometry(0.51, 14, 6, 0, 6.29, 0, 1.4).scale(1, 0.34, 1).translate(0.02, 2.49, 0), snow, right);
    const bulbs: BufferGeometry[] = [], frames: BufferGeometry[] = [new BoxGeometry(2.9, 0.1, 0.1).translate(0, 11.35, 0), new BoxGeometry(2.3, 0.08, 0.08).translate(0, 10.75, 0)];
    for (const [y, n] of [[11.55, 4], [10.95, 3]] as const) for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.74;
      frames.push(new BoxGeometry(0.62, 0.42, 0.16).rotateX(0.6).translate(x, y, 0.1));
      bulbs.push(new BoxGeometry(0.54, 0.34, 0.03).rotateX(0.6).translate(x, y - 0.055, 0.18));
    }
    scatter(this.group, merge(frames), dark, heads);
    scatter(this.group, merge(bulbs), lamp, heads);
    // --- bord de piste : jalons rouges reliés par une corde fine
    const posts: Matrix4[] = [];
    for (const side of [-1, 1]) {
      const line: Vector3[] = [];
      for (let s = 9; s < course.sMax - 90; s += 9) {
        const x = centerX(s) + side * netOffset(s), y = height(x, -s);
        posts.push(new Matrix4().makeRotationZ((r() - 0.5) * 0.1).setPosition(x, y, -s));
        line.push(new Vector3(x, y + 1.02, -s));
        if (line.length > 1) line.splice(-1, 0, line.at(-1)!.clone().add(line.at(-2)!).multiplyScalar(0.5).add(new Vector3(0, -0.16, 0)));
      }
      // par tronçons, pour ne dessiner que ce qui est devant
      for (let i = 0; i < line.length - 1; i += 48) this.group.add(castsNear(new Mesh(new TubeGeometry(new CatmullRomCurve3(line.slice(i, i + 49)), 120, 0.011, 3), red)));
    }
    scatter(this.group, new CylinderGeometry(0.021, 0.026, 1.5, 7).translate(0, 0.55, 0), red, posts);

    // --- télésiège
    const S0 = -52, S1 = course.sMax - 14, towers: number[] = [];
    for (let s = S0; s <= S1; s += LIFT.tower) towers.push(s);
    const head = towers.map((s) => height(LIFT.x, -s) + LIFT.height);
    // le câble pend un peu entre deux pylônes
    const cable = (s: number) => {
      const k = Math.min(towers.length - 2, Math.max(0, Math.floor((s - S0) / LIFT.tower))), t = (s - towers[k]) / LIFT.tower;
      return head[k] + (head[k + 1] - head[k]) * t - 1.9 * 4 * t * (1 - t);
    };
    const end = towers.at(-1)!, span = end - S0;
    const ropes: BufferGeometry[] = [];
    for (const side of [-1, 1]) for (let k = 0; k < towers.length - 1; k++) {
      const pts = Array.from({ length: 13 }, (_, i) => { const s = towers[k] + (i / 12) * LIFT.tower; return new Vector3(LIFT.x + side * LIFT.gauge, cable(s), -s); });
      ropes.push(new TubeGeometry(new CatmullRomCurve3(pts), 14, 0.028, 4));
    }
    this.group.add(reflects(casts(new Mesh(merge(ropes), dark))));
    const wheels: BufferGeometry[] = [];
    for (const side of [-1, 1]) for (let i = -3; i <= 3; i++) wheels.push(new CylinderGeometry(0.2, 0.2, 0.09, 8).rotateZ(Math.PI / 2).translate(side * LIFT.gauge, LIFT.height - 0.24, i * 0.42));
    const at = towers.map((s) => new Matrix4().setPosition(LIFT.x, height(LIFT.x, -s), -s));
    scatter(this.group, merge([
      new CylinderGeometry(0.24, 0.42, LIFT.height + 0.6, 12).translate(0, LIFT.height / 2, 0), new BoxGeometry(LIFT.gauge * 2 + 1.1, 0.34, 0.42).translate(0, LIFT.height + 0.28, 0),
      ...[-1, 1].flatMap((k) => [new BoxGeometry(0.12, 0.14, 3).translate(k * LIFT.gauge, LIFT.height + 0.04, 0), new BoxGeometry(0.06, 0.9, 0.9).translate(k * (LIFT.gauge - 0.62), LIFT.height + 0.75, 0)]), ...wheels,
    ]), dark, at);
    scatter(this.group, new CylinderGeometry(0.62, 0.62, 2.2, 16).translate(0, 1.1, 0), red, at);
    scatter(this.group, new BoxGeometry(LIFT.gauge * 2 + 1.2, 0.16, 0.48).translate(0, LIFT.height + 0.52, 0), snow, at);
    // sièges : potence, dossier, assise, garde-corps
    const frame = merge([
      new CylinderGeometry(0.035, 0.035, 2.1, 6).translate(0, -1.05, 0), new CylinderGeometry(0.03, 0.03, 1.9, 6).rotateZ(Math.PI / 2).translate(0, -2.08, 0),
      ...[-0.94, 0.94].flatMap((x) => [new CylinderGeometry(0.028, 0.028, 0.95, 5).translate(x, -2.52, 0), new CylinderGeometry(0.024, 0.024, 0.55, 5).rotateX(Math.PI / 2).translate(x, -2.68, 0.25)]), new CylinderGeometry(0.02, 0.02, 1.9, 5).rotateZ(Math.PI / 2).translate(0, -2.66, 0.5),
    ]);
    const seat = merge([new BoxGeometry(1.86, 0.5, 0.07).rotateX(-0.16).translate(0, -2.62, -0.06), new BoxGeometry(1.86, 0.08, 0.5).translate(0, -2.96, 0.2)]);
    this.length = span * 2;
    this.path = (d) => {
      d = ((d % (span * 2)) + span * 2) % (span * 2);
      const down = d > span, s = down ? S0 + (span * 2 - d) : S0 + d;
      return { x: LIFT.x + (down ? -1 : 1) * LIFT.gauge, y: cable(s), z: -s };
    };
    const n = Math.floor(this.length / LIFT.gap);
    for (const [g, mat] of [[frame, grey], [seat, dark]] as const) {
      const o = new InstancedMesh(g, mat, n);
      o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false;
      this.group.add(castsNear(o)); this.chairs.push(o);
    }
    this.chairs[1].instanceMatrix = this.chairs[0].instanceMatrix;
    this.update(0);
  }

  /** Fait avancer les sièges. `time` en secondes. */
  update(time: number) {
    const o = this.chairs[0], n = o.count, step = this.length / n;
    for (let i = 0; i < n; i++) {
      const d = i * step + time * LIFT.pace, p = this.path(d), sway = 0.035 * Math.sin(time * 0.9 + i * 2.1);
      this.m.makeRotationX(sway);
      // un côté descend face à la vallée, l'autre remonte
      if (p.x < LIFT.x) { const e = this.m.elements; e[0] = -1; e[8] = -e[8]; e[9] = -e[9]; e[10] = -e[10]; }
      o.setMatrixAt(i, this.m.setPosition(p.x, p.y, p.z));
    }
    o.instanceMatrix.needsUpdate = true;
  }
}
