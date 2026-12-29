import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course.ts';
import { noise2, rng } from '../course/maths.ts';
import { weathered } from './atmosphere.ts';
import { CAST_LAYER, castsNear } from './cascades.ts';
import { reflects } from './mirror.ts';
import { castsShade } from './shade.ts';

const NEEDLE = new Color(0.035, 0.075, 0.095), NEEDLE_TIP = new Color(0.08, 0.14, 0.16), SNOW = new Color(0.84, 0.88, 0.96), BARK = new Color(0.1, 0.065, 0.055);

/**
 * Sapin de hauteur 1 : étages de branches tombantes, neige dessus, aiguilles sombres dessous.
 * Les pointes alternent long/court pour casser la silhouette de cône.
 */
function fir(tiers: number, sides: number, seed: number) {
  const r = rng(seed), pos: number[] = [], col: number[] = [], nor: number[] = [];
  const tri = (a: number[], b: number[], c: number[], ca: Color, cb: Color, cc: Color, out: Vector3) => {
    pos.push(...a, ...b, ...c);
    for (const k of [ca, cb, cc]) col.push(k.r, k.g, k.b);
    // normale adoucie vers l'extérieur : le sapin se lit comme un volume, pas comme des facettes
    const n = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    if (n.dot(out) < 0) n.negate();
    n.multiplyScalar(0.55).add(out).normalize();
    for (let i = 0; i < 3; i++) nor.push(n.x, n.y, n.z);
  };
  // tronc
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, b = ((i + 1) / 5) * Math.PI * 2, w = 0.016;
    const p = (t: number, y: number, k: number) => [Math.cos(t) * w * k, y, Math.sin(t) * w * k];
    const o = new Vector3(Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2));
    tri(p(a, -0.05, 1.2), p(b, -0.05, 1.2), p(a, 0.2, 1), BARK, BARK, BARK, o);
    tri(p(b, -0.05, 1.2), p(b, 0.2, 1), p(a, 0.2, 1), BARK, BARK, BARK, o);
  }
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, top = 0.2 + 0.8 * Math.pow((t + 1.15) / (tiers + 0.15), 0.92), y0 = Math.min(1, top);
    const reach = 0.195 * Math.pow(1 - f, 0.82) + 0.012;
    const drop = (0.8 / tiers) * (1.55 + 0.3 * r());
    const twist = r() * 6.28;
    const heavy = 0.62 + 0.38 * r();
    const ring: number[][] = [], tipSnow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const long = i % 2 === 0, a = twist + (i / sides) * Math.PI * 2 + (r() - 0.5) * 0.25;
      const d = reach * (long ? 0.92 + 0.22 * r() : 0.6 + 0.1 * r());
      ring.push([Math.cos(a) * d, y0 - drop * (long ? 1 : 0.74) + (r() - 0.5) * 0.012, Math.sin(a) * d]);
      tipSnow.push(long ? 0.3 + 0.5 * r() : 0.75 * heavy);
    }
    const apex = [0, y0, 0], hub = [0, y0 - drop * 0.62, 0];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, A = ring[i], B = ring[j];
      const o = new Vector3(A[0] + B[0], 0, A[2] + B[2]).normalize();
      const mix = (k: number) => NEEDLE_TIP.clone().lerp(SNOW, Math.min(1, k));
      tri(apex, B, A, mix(heavy + 0.1), mix(tipSnow[j] * heavy + 0.12), mix(tipSnow[i] * heavy + 0.12), o.clone().setY(0.75));
      if (tiers > 4) tri(hub, A, B, NEEDLE, NEEDLE, NEEDLE, o.clone().setY(-0.5));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

export interface TreeSpot { x: number; y: number; z: number; h: number; w: number; a: number; kind: number }

/** Forêt déterministe : dense en haut, plus ouverte autour des kickers, jamais dans les filets. */
export function plantForest(course: Course, count: number): TreeSpot[] {
  const { centerX, height, netOffset } = course;
  const r = rng(2920), spots: TreeSpot[] = [], cell = 3.4, taken = new Set<string>();
  for (let tries = 0; spots.length < count && tries < count * 14; tries++) {
    const s = -64 + r() * (course.sMax + 50), left = r() < 0.56;
    const gap = 3.2 + 3 * r();
    const o = gap + Math.pow(r(), 1.75) * (left ? 175 : 130);
    const u = (left ? -1 : 1) * (netOffset(s) + o);
    // clairières
    const density = 0.62 + 0.75 * noise2(u * 0.021 + 40, s * 0.02) + (s < 300 ? 0.32 : -0.05) + (o > 45 ? 0.12 : 0);
    if (r() > density) continue;
    if (s < 16 && o < 9) continue;
    const x = centerX(s) + u, key = `${Math.round(x / cell)},${Math.round(s / cell)}`;
    if (taken.has(key)) continue;
    taken.add(key);
    const h = (7.5 + 10.5 * Math.pow(r(), 1.2)) * (o < 9 ? 0.82 : 1);
    spots.push({ x, y: height(x, -s) - 0.25, z: -s, h, w: h * (0.88 + 0.36 * r()), a: r() * 6.28, kind: Math.floor(r() * 2.999) });
  }
  return spots;
}

interface Lot { z: number; near: InstancedMesh[]; far: InstancedMesh }
const LOT = 64;

export class Forest {
  readonly group = new Group();
  private readonly lots: Lot[] = [];
  private readonly nearRange: number;

  constructor(course: Course, count: number, nearRange: number) {
    this.nearRange = nearRange;
    const spots = plantForest(course, count);
    const mat = weathered(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), {
      shade: 0.3, taps: 2,
      // translucidité : à contre-jour, le soleil traverse les aiguilles (vert doré) et un peu la neige des branches (rose)
      fragPars: 'uniform vec3 uLight, uLightCol;',
      after: /* glsl */ `
        {
          vec3 l = normalize((viewMatrix * vec4(uLight, 0.)).xyz);
          float through = pow(clamp(dot(geometryViewDir, -normalize(l + normal * .45)), 0., 1.), 3.);
          float snowy = smoothstep(.16, .6, vColor.g), wood = step(vColor.b, vColor.r);
          // l'autre face de la branche est éclairée même quand celle-ci est à l'ombre de sa propre épaisseur
          float reach = mix(.35, 1., sunLit) * (1. - wood);
          outgoingLight += uLightCol * through * reach * mix(vec3(.026, .052, .014), vec3(.034, .018, .015), snowy);
        }`,
    });
    const near = [fir(9, 12, 11), fir(8, 12, 23), fir(10, 10, 37)], far = fir(4, 6, 5);
    const byLot = new Map<number, TreeSpot[]>();
    for (const t of spots) {
      const k = Math.floor(-t.z / LOT);
      let l = byLot.get(k);
      if (!l) byLot.set(k, (l = []));
      l.push(t);
    }
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), sc = new Vector3();
    const fill = (mesh: InstancedMesh, list: TreeSpot[]) => {
      list.forEach((t, i) => mesh.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.a), sc.set(t.w, t.h, t.w))));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      return mesh;
    };
    for (const [k, list] of byLot) {
      const farMesh = reflects(castsNear(castsShade(fill(new InstancedMesh(far, mat, list.length), list))));
      const nears = near.map((g, kind) => {
        const l = list.filter((t) => t.kind === kind);
        return castsNear(fill(new InstancedMesh(g, mat, l.length), l));
      });
      this.lots.push({ z: -(k + 0.5) * LOT, near: nears, far: farMesh });
    }
  }

  /** Pendant le calcul des ombres fixes, tous les arbres simplifiés doivent être là. */
  showAllFar() {
    for (const l of this.lots) { l.far.visible = true; for (const n of l.near) n.visible = false; }
  }

  update(camZ: number) {
    for (const l of this.lots) {
      const d = Math.abs(l.z - camZ) - LOT / 2, close = d < this.nearRange, behind = l.z - camZ > LOT;
      l.far.visible = !behind;
      // de près, l'arbre simplifié ne sert plus que dans les reflets
      for (const k of [0, CAST_LAYER]) if (close) l.far.layers.disable(k); else l.far.layers.enable(k);
      for (const n of l.near) n.visible = close && !behind;
    }
  }
}
