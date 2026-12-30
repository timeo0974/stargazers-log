import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, Curve, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshDepthMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import type { Course } from '../course/course.ts';
import { rng } from '../course/maths.ts';
import { LIFT, pylons, towers as towersOf } from '../course/obstacles.ts';
import { CAST_LAYER } from './cascades.ts';
import { inkedMaterial, inkedShape, type Look, type Solids } from './solid.ts';

const RED: Look = { color: new Color(0.56, 0.02, 0.018), rough: 0.5 }, GREY: Look = { color: new Color(0.3, 0.32, 0.36), rough: 0.42, metal: 0.55 }, DARK: Look = { color: new Color(0.035, 0.038, 0.048), rough: 0.5, metal: 0.3 };
const SNOW: Look = { color: new Color(0.86, 0.885, 0.95), rough: 0.9 }, LAMP: Look = { color: new Color(0.62, 0.66, 0.72), rough: 0.16, metal: 0.5, glow: 0.42 };
/** sièges dessinés : au plus loin, puis derrière la caméra, en mètres */
const AHEAD = 340, BEHIND = 60;
/** un siège à 10 m de haut porte son ombre à 20 m, presque en travers de la piste : au-delà de cette distance, elle n'atteint pas le skieur */
const NEAR = 26;

/** Mobilier du park : pylônes protégés, projecteurs, jalons, télésiège. Tout ce qui ne bouge pas rejoint `solids` ; il ne reste ici que les sièges. */
export class ParkSet {
  readonly group = new Group();
  private readonly chairs: InstancedMesh; private readonly shadow: InstancedMesh;
  /** les seuls sièges dont l'ombre peut passer sur le skieur */
  private readonly close: InstancedMesh;
  private readonly length: number; private readonly total: number;
  private readonly path: (d: number, out: Vector3) => Vector3;
  private readonly m = new Matrix4(); private readonly p = new Vector3();

  constructor(course: Course, solids: Solids) {
    const { centerX, height, netOffset } = course, r = rng(31);
    const scatter = (geometry: BufferGeometry, look: Look, at: Matrix4[], mirrored = false) => solids.add(geometry, look, { at, mirrored });
    // --- pylônes d'éclairage : tube gris, protection rouge épaisse au pied, projecteurs en tête
    const right: Matrix4[] = [], heads: Matrix4[] = [];
    pylons(course).forEach(({ s, x, side, tilt }, i) => {
      const m = new Matrix4().makeRotationZ(tilt).setPosition(x, height(x, -s) - 0.35, -s);
      right.push(m);
      // les lampes regardent la piste
      if (i % 2 === 0) heads.push(m.clone().multiply(new Matrix4().makeRotationY(side * Math.PI * 0.5)));
    });
    scatter(new CylinderGeometry(0.15, 0.22, 11.6, 10, 1, true).translate(0, 5.8, 0), GREY, right, true); scatter(new CylinderGeometry(0.2, 0.2, 0.05, 10).translate(0, 8.1, 0), GREY, right);
    scatter(new CylinderGeometry(0.52, 0.52, 2.15, 16, 1, true).translate(0, 1.42, 0), RED, right, true); scatter(new TorusGeometry(0.49, 0.045, 4, 14).rotateX(Math.PI / 2).translate(0, 2.5, 0), RED, right);
    for (const y of [0.55, 1.45, 2.1]) scatter(new CylinderGeometry(0.532, 0.532, 0.055, 16, 1, true).translate(0, y, 0), DARK, right);
    scatter(new SphereGeometry(0.51, 14, 5, 0, 6.29, 0, 1.4).scale(1, 0.34, 1).translate(0.02, 2.49, 0), SNOW, right);
    const bulbs: BufferGeometry[] = [], frames: BufferGeometry[] = [new BoxGeometry(2.9, 0.1, 0.1).translate(0, 11.35, 0), new BoxGeometry(2.3, 0.08, 0.08).translate(0, 10.75, 0)];
    for (const [y, n] of [[11.55, 4], [10.95, 3]] as const) for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.74;
      frames.push(new BoxGeometry(0.62, 0.42, 0.16).rotateX(0.6).translate(x, y, 0.1));
      bulbs.push(new BoxGeometry(0.54, 0.34, 0.03).rotateX(0.6).translate(x, y - 0.055, 0.18));
    }
    for (const f of frames) scatter(f, DARK, heads);
    for (const b of bulbs) scatter(b, LAMP, heads);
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
      const rope = new CatmullRomCurve3(line), n = Math.floor((line.length - 1) / 2);
      for (let i = 0; i < n; i++) solids.add(new TubeGeometry(new Piece(rope, i / n, (i + 1) / n), 5, 0.011, 3), RED);
    }
    scatter(new CylinderGeometry(0.021, 0.026, 1.5, 6, 1, true).translate(0, 0.55, 0), RED, posts);

    // --- télésiège
    const towers = towersOf(course), S0 = towers[0];
    const head = towers.map((s) => height(LIFT.x, -s) + LIFT.height);
    // le câble pend un peu entre deux pylônes
    const cable = (s: number) => {
      const k = Math.min(towers.length - 2, Math.max(0, Math.floor((s - S0) / LIFT.tower))), t = (s - towers[k]) / LIFT.tower;
      return head[k] + (head[k + 1] - head[k]) * t - 1.9 * 4 * t * (1 - t);
    };
    const end = towers.at(-1)!, span = end - S0;
    for (const side of [-1, 1]) for (let k = 0; k < towers.length - 1; k++) {
      const pts = Array.from({ length: 13 }, (_, i) => { const s = towers[k] + (i / 12) * LIFT.tower; return new Vector3(LIFT.x + side * LIFT.gauge, cable(s), -s); });
      const rope = new CatmullRomCurve3(pts);
      for (let i = 0; i < 4; i++) solids.add(new TubeGeometry(new Piece(rope, i / 4, (i + 1) / 4), 4, 0.028, 3), DARK, { mirrored: true });
    }
    const wheels: BufferGeometry[] = [];
    for (const side of [-1, 1]) for (let i = -3; i <= 3; i++) wheels.push(new CylinderGeometry(0.2, 0.2, 0.09, 7).rotateZ(Math.PI / 2).translate(side * LIFT.gauge, LIFT.height - 0.24, i * 0.42));
    const at = towers.map((s) => new Matrix4().setPosition(LIFT.x, height(LIFT.x, -s), -s));
    for (const g of [
      new CylinderGeometry(0.24, 0.42, LIFT.height + 0.6, 12, 1, true).translate(0, LIFT.height / 2, 0), new BoxGeometry(LIFT.gauge * 2 + 1.1, 0.34, 0.42).translate(0, LIFT.height + 0.28, 0),
      ...[-1, 1].flatMap((k) => [new BoxGeometry(0.12, 0.14, 3).translate(k * LIFT.gauge, LIFT.height + 0.04, 0), new BoxGeometry(0.06, 0.9, 0.9).translate(k * (LIFT.gauge - 0.62), LIFT.height + 0.75, 0)]), ...wheels,
    ]) scatter(g, DARK, at);
    scatter(new CylinderGeometry(0.62, 0.62, 2.2, 16).translate(0, 1.1, 0), RED, at);
    scatter(new BoxGeometry(LIFT.gauge * 2 + 1.2, 0.16, 0.48).translate(0, LIFT.height + 0.52, 0), SNOW, at);
    // sièges : potence, dossier, assise, garde-corps
    const bar = (r: number, l: number) => new CylinderGeometry(r, r, l, 4, 1, true), frame = [
      bar(0.035, 2.1).translate(0, -1.05, 0), bar(0.03, 1.9).rotateZ(Math.PI / 2).translate(0, -2.08, 0), bar(0.02, 1.9).rotateZ(Math.PI / 2).translate(0, -2.66, 0.5),
      ...[-0.94, 0.94].flatMap((x) => [bar(0.028, 0.95).translate(x, -2.52, 0), bar(0.024, 0.55).rotateX(Math.PI / 2).translate(x, -2.68, 0.25)]),
    ], seat = [new BoxGeometry(1.86, 0.5, 0.07).rotateX(-0.16).translate(0, -2.62, -0.06), new BoxGeometry(1.86, 0.08, 0.5).translate(0, -2.96, 0.2)];
    this.length = span * 2;
    this.path = (d, out) => {
      d = ((d % (span * 2)) + span * 2) % (span * 2);
      const down = d > span, s = down ? S0 + (span * 2 - d) : S0 + d;
      return out.set(LIFT.x + (down ? -1 : 1) * LIFT.gauge, cable(s), -s);
    };
    this.total = Math.floor(this.length / LIFT.gap);
    const o = (this.chairs = new InstancedMesh(inkedShape([...frame.map((geometry) => ({ geometry, look: GREY })), ...seat.map((geometry) => ({ geometry, look: DARK }))]), inkedMaterial(), this.total));
    o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; o.matrixAutoUpdate = false;
    // leur ombre a sa propre matière : celle du reste du décor n'est pas faite pour des copies
    const dark = new MeshDepthMaterial({ side: DoubleSide }), s = (this.shadow = new InstancedMesh(o.geometry, dark, 0));
    dark.allowOverride = false; s.instanceMatrix = o.instanceMatrix; s.frustumCulled = false; s.matrixAutoUpdate = false;
    s.layers.set(CAST_LAYER + 1); s.layers.enable(CAST_LAYER + 2);
    const c = (this.close = new InstancedMesh(o.geometry, dark, 24));
    c.instanceMatrix.setUsage(DynamicDrawUsage); c.frustumCulled = false; c.matrixAutoUpdate = false; c.layers.set(CAST_LAYER);
    this.group.add(o, s, c);
    this.update(0, 0);
  }

  /** Fait avancer les sièges, et ne garde que ceux qu'on peut voir. `time` en secondes, `cam` : place de la caméra le long de la piste. */
  update(time: number, cam: number) {
    const { chairs: o, close, total, p, m } = this, step = this.length / total, a = o.instanceMatrix.array as Float32Array, b = close.instanceMatrix.array as Float32Array;
    let n = 0, k = 0;
    for (let i = 0; i < total; i++) {
      this.path(i * step + time * LIFT.pace, p);
      if (-p.z < cam - BEHIND || -p.z > cam + AHEAD) continue;
      m.makeRotationX(0.035 * Math.sin(time * 0.9 + i * 2.1));
      // un côté descend face à la vallée, l'autre remonte
      if (p.x < LIFT.x) { const e = m.elements; e[0] = -1; e[8] = -e[8]; e[9] = -e[9]; e[10] = -e[10]; }
      m.setPosition(p).toArray(a, n++ * 16);
      if (k < 24 && Math.abs(-p.z - cam) < NEAR) m.toArray(b, k++ * 16);
    }
    o.count = this.shadow.count = n; o.visible = this.shadow.visible = n > 0;
    o.instanceMatrix.needsUpdate = true;
    close.count = k; close.visible = k > 0; close.instanceMatrix.needsUpdate = true;
  }
}

/** Un morceau d'une courbe. */
class Piece extends Curve<Vector3> {
  private readonly of: Curve<Vector3>; private readonly a: number; private readonly b: number;
  constructor(of: Curve<Vector3>, a: number, b: number) { super(); this.of = of; this.a = a; this.b = b; }
  override getPoint(t: number, out = new Vector3()) { return this.of.getPoint(this.a + (this.b - this.a) * t, out); }
}
