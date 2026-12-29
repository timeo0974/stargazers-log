import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Object3D,
} from 'three';
import type { Course } from '../course/course.ts';
import { gradNoise, noise2, smooth } from '../course/maths.ts';
import { weathered, type PatchOptions } from './atmosphere.ts';
import { castsNear } from './cascades.ts';
import { reflects } from './mirror.ts';
import { castsShade as bakes } from './shade.ts';
import { netTexture } from './textures.ts';

/** projette une ombre de près (cascades) comme de loin (carte précalculée) */
const castsShade = <T extends Object3D>(o: T) => castsNear(bakes(o));

const NET_FROM = 9, NET_H = 1.35;

/** Filets de sécurité bleus le long des deux bords, posés sur la même hauteur que la neige. */
export function buildNets(course: Course, aniso: number) {
  const { centerX, height, netOffset } = course, NET_TO = course.sMax - 90;
  const g = new Group(), step = 2, posts: Array<[number, number, number]> = [];
  const mat = weathered(new MeshStandardMaterial({ map: netTexture(aniso), transparent: true, side: DoubleSide, roughness: 0.9, depthWrite: false, alphaTest: 0.02 }), { shade: 0.3, taps: 2 });
  for (const side of [-1, 1]) {
    const len = 100;
    for (let a = NET_FROM; a < NET_TO; a += len) {
      const n = Math.round(Math.min(len, NET_TO - a) / step), pos: number[] = [], uv: number[] = [], idx: number[] = [], nor: number[] = [];
      for (let i = 0; i <= n; i++) {
        const s = a + i * step, x = centerX(s) + side * netOffset(s), y = height(x, -s);
        const sag = 0.05 * Math.sin((i % 2) * Math.PI);
        pos.push(x, y - 0.08, -s, x, y + NET_H - sag, -s);
        uv.push(s / 2.7, 0, s / 2.7, 1);
        nor.push(-side * 0.6, 0.8, 0, -side * 0.6, 0.8, 0);
        if (i < n) { const o = i * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
        if (i % 2 === 0) posts.push([x, y, -s]);
      }
      const b = new BufferGeometry();
      b.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      b.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
      b.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      b.setIndex(idx);
      const m = new Mesh(b, mat);
      m.renderOrder = 2;
      g.add(m);
    }
  }
  const poleMat = weathered(new MeshStandardMaterial({ color: new Color(0.06, 0.17, 0.62), roughness: 0.6 }), { shade: 0.3, taps: 1 });
  const poles = new InstancedMesh(new CylinderGeometry(0.035, 0.035, 1.75, 5).translate(0, 0.75, 0), poleMat, posts.length);
  const m = new Matrix4();
  posts.forEach((p, i) => poles.setMatrixAt(i, m.makeTranslation(...p)));
  poles.computeBoundingSphere();
  g.add(castsShade(poles));
  return g;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
  const b = new BoxGeometry(w, h, d);
  if (rx) b.rotateX(rx);
  if (rz) b.rotateZ(rz);
  return b.translate(x, y, z);
};

/** Cabane de départ : plancher, portique et garde-corps en bois, neige sur le toit. */
export function buildStart({ height }: Course) {
  const g = new Group(), r = noise2;
  const wood = [new Color(0.36, 0.2, 0.115), new Color(0.44, 0.26, 0.15), new Color(0.28, 0.155, 0.09)]
    .map((color) => weathered(new MeshStandardMaterial({ color, roughness: 0.86 }), { shade: 0.3, taps: 2 }));
  const snow = weathered(new MeshStandardMaterial({ color: new Color(0.86, 0.885, 0.94), roughness: 0.85 }), { shade: 0.3, taps: 2 });
  const add = (b: BufferGeometry, k: number, cast = true) => {
    const m = new Mesh(b, k < 0 ? snow : wood[k % 3]);
    if (cast) castsShade(m);
    g.add(m);
    return m;
  };
  // plancher : lattes en travers, dont le dessus épouse la fonction de hauteur
  for (let i = 0; i < 38; i++) {
    const s = -7.6 + i * 0.36, y = height(0, -s);
    add(box(5.6 + r(i, 3) * 0.12, 0.12, 0.33, r(i, 7) * 0.05, y - 0.056, -s), i * 7 + ((i * i) % 5), false);
  }
  // portique
  const z0 = 2.2, y0 = height(0, z0);
  for (const s of [-1, 1]) {
    for (const z of [z0, z0 + 4.2]) {
      const y = height(s * 2.95, z);
      add(box(0.26, 4.1, 0.26, s * 2.95, y + 1.9, z), 2);
      add(box(0.2, 1.6, 0.16, s * 2.45, y + 3.25, z, 0, s * 0.8), 1);
    }
    for (const h of [0.55, 1.05]) add(box(0.09, 0.16, 7.2, s * 2.95, y0 + h, z0 + 2.4), 0);
    for (let i = 0; i < 6; i++) add(box(0.12, 1.2, 0.12, s * 2.95, height(s * 2.95, z0 + 5.6 - i * 1.2) + 0.55, z0 + 5.6 - i * 1.2), 2);
    add(box(0.18, 0.24, 5.6, s * 2.95, y0 + 3.95, z0 + 2.1), 1);
  }
  add(box(6.9, 0.34, 0.24, 0, y0 + 4.12, z0), 1);
  add(box(6.9, 0.3, 0.24, 0, y0 + 4.12, z0 + 4.2), 0);
  // toit à deux pans chargé de neige
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) add(box(4.05, 0.07, 0.8, s * 1.83, y0 + 5.02, z0 - 0.5 + i * 0.86, 0, -s * 0.4), i + (s > 0 ? 1 : 0));
    const m = add(box(4.1, 0.34, 6.1, s * 1.82, y0 + 5.24, z0 + 2.05, 0, -s * 0.4), -1);
    m.name = 'neige-toit';
  }
  return g;
}

/** Arrivée : deux mâts bleus et une banderole unie. */
export function buildFinish({ id, baseHeight, centerX, finish, halfWidth, height }: Course) {
  const g = new Group(), s = finish, w = halfWidth(s) - 1, park = id === 'snowpark';
  const mast = weathered(new MeshStandardMaterial({ color: park ? new Color(0.3, 0.32, 0.36) : new Color(0.06, 0.17, 0.62), roughness: 0.5 }), { shade: 0.3, taps: 1 });
  const cloth = weathered(new MeshStandardMaterial({ color: park ? new Color(0.78, 0.04, 0.03) : new Color(0.07, 0.2, 0.72), roughness: 0.9, side: DoubleSide }), { shade: 0.3, taps: 1 });
  for (const k of [-1, 1]) {
    const x = centerX(s) + k * w, y = height(x, -s);
    g.add(castsShade(new Mesh(new CylinderGeometry(0.16, 0.22, 9.4, 10).translate(x, y + 4.4, -s), mast)));
  }
  const y = baseHeight(s) + 8.1;
  g.add(castsShade(new Mesh(new BoxGeometry(w * 2, 1.5, 0.08).translate(centerX(s), y, -s), cloth)));
  return g;
}

/** Grand jour : la roche perce la neige, en bandes et en couloirs, au pixel près. */
const ROCKY: PatchOptions = {
  fragPars: /* glsl */ `
    float mh(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float mn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(mix(mh(i), mh(i + vec3(1, 0, 0)), f.x), mix(mh(i + vec3(0, 1, 0)), mh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(mh(i + vec3(0, 0, 1)), mh(i + vec3(1, 0, 1)), f.x), mix(mh(i + vec3(0, 1, 1)), mh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
    float crag = 0.;`,
  color: /* glsl */ `
    {
      vec3 wn = normalize(cross(dFdx(vWPos), dFdy(vWPos))); wn *= sign(wn.y);
      vec3 q = vWPos * .0062;
      float a = mn(q), b = mn(q * 2.7 + 9.), c = mn(q * vec3(7., 15., 7.));
      // versants raides : roche ; replats et couloirs : neige
      crag = smoothstep(.56, .68, (1. - wn.y) * 1.2 + (a - .5) * .62 + (b - .5) * .5 + (c - .5) * .36);
      vec3 stone = mix(vec3(.028, .03, .042), vec3(.15, .135, .13), c);
      diffuseColor.rgb = mix(vec3(.86, .885, .95), stone, crag);
    }`,
};

/** Chaînes de montagnes lointaines : un relief polaire dont la brume sépare les plans. */
export function buildMountains(course: Course) {
  const RINGS = 92, SECT = 440, cz = -620, base = -640, tall = course.id === 'snowpark' ? 0.74 : 1;
  /** arêtes vives en haut, versants doux en bas ; chaque octave est atténuée dans les creux */
  const ridged = (x: number, y: number) => {
    let v = 0, a = 0.56, w = 1;
    for (let i = 0; i < 6; i++) {
      const n = Math.max(0, 1 - Math.abs(gradNoise(x, y)) * 1.25);
      v += n * n * a * w;
      w = Math.min(1, n * 1.15);
      a *= 0.47;
      [x, y] = [x * 1.72 + y * 1.09 + 17.1, y * 1.72 - x * 1.09 + 5.3];
    }
    return v;
  };
  const pos: number[] = [], idx: number[] = [], P: Array<[number, number, number]> = [];
  for (let i = 0; i < RINGS; i++) {
    const r = 860 * Math.pow(12.5, i / (RINGS - 1));
    for (let j = 0; j < SECT; j++) {
      const a = (j / SECT) * Math.PI * 2, x = Math.sin(a) * r, z = cz - Math.cos(a) * r;
      const ahead = Math.cos(a);
      // vallée devant, versant du départ derrière
      const lift = smooth(900, 2600, r) * (430 + 330 * smooth(2600, 7600, r)) * (1 - 0.2 * smooth(0.55, 1, ahead) * (1 - smooth(3800, 6500, r)));
      const peak = Math.pow(ridged(x * 0.00043 + 4.7, z * 0.00043 + 2.2), 1.5);
      const behind = smooth(0.1, -0.8, ahead) * smooth(800, 1500, r) * 420;
      const y = base + lift * 0.35 + peak * lift * 1.75 * tall + behind + 40 * noise2(x * 0.004, z * 0.004);
      P.push([x, y, z]);
      pos.push(x, y, z);
      if (i < RINGS - 1) {
        const o = i * SECT + j, n = i * SECT + ((j + 1) % SECT);
        idx.push(o, n, o + SECT, n, n + SECT, o + SECT);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // la roche apparaît dans les faces raides, la neige ailleurs
  const nor = g.getAttribute('normal'), col = new Float32Array(P.length * 3), rock = new Color(0.17, 0.17, 0.26), snow = new Color(0.84, 0.87, 0.95), c = new Color();
  P.forEach(([x, , z], i) => {
    const steep = 1 - nor.getY(i);
    c.copy(snow).lerp(rock, smooth(0.1, 0.3, steep + 0.1 * noise2(x * 0.011, z * 0.011)) * 0.9);
    col.set([c.r, c.g, c.b], i * 3);
  });
  g.setAttribute('color', new BufferAttribute(col, 3));
  const m = new Mesh(g, weathered(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), course.id === 'snowpark' ? ROCKY : {}));
  m.frustumCulled = false;
  return reflects(m);
}
