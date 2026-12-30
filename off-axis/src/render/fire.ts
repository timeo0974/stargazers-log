import {
  AdditiveBlending, BackSide, BoxGeometry, Color, CustomBlending, CylinderGeometry, Data3DTexture, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera, type Texture,
} from 'three';
import type { Course } from '../course/course.ts';
import { rng } from '../course/maths.ts';
import { air, AIR_FRAG } from './atmosphere.ts';
import type { Look, Solids } from './solid.ts';

/** Bruit 3D qui se répète, pour la matière de la fumée. */
function cloud(n = 40) {
  const grids = [5, 10, 20].map((k, o) => { const r = rng(31 + o); return { k, v: Float32Array.from({ length: k * k * k }, () => r()) }; });
  const out = new Uint8Array(n * n * n), s = (t: number) => t * t * (3 - 2 * t);
  let i = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let sum = 0, amp = 0.55;
    for (const { k, v } of grids) {
      const px = (x / n) * k, py = (y / n) * k, pz = (z / n) * k, ix = px | 0, iy = py | 0, iz = pz | 0, fx = s(px - ix), fy = s(py - iy), fz = s(pz - iz);
      const at = (a: number, b: number, c: number) => v[((iz + c) % k) * k * k + ((iy + b) % k) * k + ((ix + a) % k)];
      const row = (b: number, c: number) => at(0, b, c) * (1 - fx) + at(1, b, c) * fx, face = (c: number) => row(0, c) * (1 - fy) + row(1, c) * fy;
      sum += amp * (face(0) * (1 - fz) + face(1) * fz);
      amp *= 0.52;
    }
    out[i++] = Math.min(255, Math.max(0, (sum - 0.18) * 1.45 * 255));
  }
  const t = new Data3DTexture(out, n, n, n);
  t.format = RedFormat; t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const SMOKE_VERT = /* glsl */ `varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SMOKE_FRAG = /* glsl */ `
precision highp sampler3D;
${AIR_FRAG.replace('varying vec3 vWPos;', '')}
varying vec3 vP;
uniform sampler3D uNoise; uniform sampler2D uDepth; uniform mat4 uInv; uniform vec2 uRes;
uniform vec3 uBase, uLo, uHi, uTint, uGlow, uLight, uLightCol, uSkyCol; uniform vec4 uShape; uniform vec2 uWind; uniform float uTime, uSteps, uSeed;
// uShape : hauteur, rayon au départ, élargissement par mètre, densité
float dens(vec3 p) {
  float y = p.y - uBase.y, k = clamp(y / uShape.x, 0., 1.);
  vec2 c = p.xz - uBase.xz - uWind * y * (.35 + .65 * k) - .28 * y * .2 * vec2(sin(y * .55 - uTime * .7 + uSeed), cos(y * .43 - uTime * .6 + uSeed * 2.));
  float d = 1. - length(c) / (uShape.y + uShape.z * y);
  if (d <= 0. || y <= 0. || k >= 1.) return 0.;
  vec3 q = vec3(p.x, p.y - uTime * 1.55, p.z) * .115 + uSeed;
  q.xz -= uWind * uTime * .1;
  float n = texture(uNoise, q).r * .68 + texture(uNoise, q * 2.7 + .37).r * .32;
  // le bord s'effiloche en montant
  return clamp(d * 1.9 - (1. - n) * mix(.7, 1.7, k), 0., 1.) * smoothstep(0., .35, y) * (1. - smoothstep(.45, 1., k)) * uShape.w;
}
void main() {
  vec3 dir = normalize(vP - cameraPosition), a = (uLo - cameraPosition) / dir, b = (uHi - cameraPosition) / dir;
  float t0 = max(max(min(a.x, b.x), min(a.y, b.y)), max(min(a.z, b.z), 0.)), t1 = min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z));
  // la fumée s'arrête à la première surface solide
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 w = uInv * vec4(uv * 2. - 1., texture2D(uDepth, uv).r * 2. - 1., 1.);
  t1 = min(t1, distance(w.xyz / w.w, cameraPosition));
  if (t1 <= t0) discard;
  float st = (t1 - t0) / uSteps, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float mu = dot(dir, uLight), trans = 1., mid = 0.;
  // la fumée diffuse surtout vers l'avant : elle s'embrase devant le soleil
  float phase = .55 + 1.9 * pow(max(mu, 0.), 6.);
  vec3 sum = vec3(0.);
  for (int i = 0; i < 40; i++) {
    if (float(i) >= uSteps || trans < .02) break;
    vec3 p = cameraPosition + dir * (t0 + (float(i) + jit) * st);
    float d = dens(p);
    if (d <= .001) continue;
    float shade = dens(p + uLight * .35) * .5 + dens(p + uLight * .95) * .8 + dens(p + uLight * 2.) * 1.2;
    float y = p.y - uBase.y, ab = 1. - exp(-d * st);
    vec3 lit = uLightCol * exp(-shade * .85) * phase * .16 + uSkyCol * .42 * (.55 + .45 * clamp(y / 4., 0., 1.));
    vec3 c = uTint * lit + uGlow * exp(-y * 1.5);
    sum += trans * ab * c; mid += trans * ab * (t0 + (float(i) + .5) * st);
    trans *= 1. - ab;
  }
  float al = 1. - trans;
  if (al < .002) discard;
  // brume entre la fumée et l'œil
  gl_FragColor = vec4(throughAir(sum / al, cameraPosition + dir * mid / al) * al, al);
}`;

const FLAME_FRAG = /* glsl */ `
varying vec2 vUv; varying float vSeed; uniform float uTime;
#define uSeed vSeed
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vec2((vUv.x - .5) * 2., vUv.y);
  float t = uTime * 2.6 + uSeed * 9.;
  p.x += (n(vec2(p.x * 1.6, p.y * 2.4 - t)) - .5) * .8 * p.y;
  float e = n(vec2(p.x * 3.2 + uSeed, p.y * 2.6 - t * 1.4)) * .65 + n(vec2(p.x * 7., p.y * 5.5 - t * 2.3)) * .35;
  float body = (1. - smoothstep(.0, .72 * (1. - p.y * .82), abs(p.x))) * (1. - p.y) * 1.7;
  float f = smoothstep(.28, .95, body * (.45 + e));
  vec3 c = mix(vec3(1.5, .16, .02), vec3(6., 2.6, .55), smoothstep(.25, .95, f)) * f * smoothstep(0., .07, p.y);
  gl_FragColor = vec4(c * 1.5, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Air chaud : décalage de l'image derrière, écrit dans une cible à part (rouge, vert = déplacement). */
const HAZE_FRAG = /* glsl */ `
varying vec2 vUv; varying float vDist, vSeed; uniform float uTime;
#define uSeed vSeed
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vec2(vUv.x * 5., vUv.y * 5.5 - uTime * 2.2) + uSeed;
  vec2 d = vec2(n(q) + .5 * n(q * 2.3), n(q + 31.7) + .5 * n(q * 2.3 + 11.3)) - .75;
  float m = smoothstep(0., .1, vUv.y) * pow(1. - vUv.y, 1.3) * smoothstep(1., .35, abs(vUv.x * 2. - 1.));
  gl_FragColor = vec4(d * m * .055 / max(vDist, 2.), 0., 0.);
}`;
/** panneaux verticaux toujours tournés vers la caméra : tous les feux de la piste en un seul appel */
const STAND_VERT = /* glsl */ `
attribute vec4 aAt; attribute vec4 aStand; uniform float uFar;
varying vec2 vUv; varying float vDist, vSeed;
void main() {
  // aAt : pied et graine ; aStand : largeur, hauteur, décalage vertical
  vUv = uv; vSeed = aAt.w;
  vec3 f = aAt.xyz - cameraPosition; vDist = length(f); f.y = 0.; f = normalize(f);
  vec3 w = aAt.xyz + vec3(-f.z, 0., f.x) * position.x * aStand.x + vec3(0., aStand.z + (position.y + .5) * aStand.y, 0.);
  gl_Position = vDist > uFar ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
/** au-delà, l'air qui tremble ne se voit plus */
const SHIMMER = 70;

interface Source { smoke: Mesh<BoxGeometry, ShaderMaterial>; at: Vector3; flame: readonly [number, number]; seed: number }

/**
 * Braseros (flamme, fumée grise, air qui tremble) et fumigènes safran de part et d'autre de chaque kicker.
 * Fumée et air chaud vivent dans leurs propres scènes : la passe finale les dessine à part.
 */
export class Fires {
  /** flammes, à ajouter à la scène principale */
  readonly group = new Group();
  readonly smoke = new Scene();
  readonly haze = new Scene();
  readonly shared = { uDepth: { value: null as Texture | null }, uInv: { value: new Matrix4() }, uRes: { value: new Vector2() }, uSteps: { value: 20 } };
  /** air qui tremble dans l'image */
  hazy = false;
  private readonly list: Source[] = [];

  constructor(course: Course, solids: Solids) {
    // feux et fumigènes vont avec le lever de soleil de Big Air, pas avec un park en plein jour
    if (course.id !== 'bigair') return;
    const { centerX, height, kickerHalf } = course, noise = cloud(), wind = [0.2, 0.06];
    const iron: Look = { color: new Color(0x23252e), rough: 0.62, metal: 0.4 }, orange: Look = { color: new Color(0xd9551a), rough: 0.6 };
    let seed = 0;
    const add = (x: number, z: number, o: { top: number; h: number; r: number; wide: number; dens: number; tint: Color; glow: Color; flame: [number, number]; lean: number }) => {
      seed += 1.618;
      const y = height(x, z), at = new Vector3(x, y + o.top, z);
      const side = o.lean, wx = wind[0] * side, wz = wind[1];
      const reach = o.r + o.wide * o.h + 0.6, lo = new Vector3(at.x - reach + Math.min(0, wx * o.h), at.y, at.z - reach + Math.min(0, wz * o.h)), hi = new Vector3(at.x + reach + Math.max(0, wx * o.h), at.y + o.h, at.z + reach + Math.max(0, wz * o.h));
      const smoke = new Mesh(new BoxGeometry(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z).translate((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2), new ShaderMaterial({
        vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, side: BackSide, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        uniforms: { ...air, ...this.shared, uNoise: { value: noise }, uBase: { value: at }, uLo: { value: lo }, uHi: { value: hi }, uTint: { value: o.tint }, uGlow: { value: o.glow }, uShape: { value: [o.h, o.r, o.wide, o.dens] }, uWind: { value: [wx, wz] }, uSeed: { value: seed } },
      }));
      this.smoke.add(smoke);
      this.list.push({ smoke, at, flame: o.flame, seed });
    };
    const brazier = (x: number, z: number, lean: number) => {
      const y = height(x, z), bowl = () => new CylinderGeometry(0.42, 0.27, 0.42, 14, 1, true).translate(x, y + 0.82, z), inside = bowl();
      // l'intérieur du panier se voit aussi : la même tôle, retournée
      const idx = inside.index!, nor = inside.getAttribute('normal');
      for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); }
      for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
      solids.add(bowl(), iron); solids.add(inside, iron);
      solids.add(new CylinderGeometry(0.28, 0.28, 0.05, 14).translate(x, y + 0.64, z), iron);
      for (let i = 0; i < 3; i++) solids.add(new CylinderGeometry(0.025, 0.025, 0.85, 5).rotateX(0.24).translate(0, 0.33, 0.28).rotateY((i / 3) * Math.PI * 2).translate(x, y, z), iron);
      add(x, z, { top: 1.15, h: 9, r: 0.34, wide: 0.24, dens: 2.6, tint: new Color(0.62, 0.62, 0.68), glow: new Color(0.9, 0.26, 0.05), flame: [0.95, 1.25], lean });
    };
    for (const k of [-1, 1]) {
      brazier(k * 4.6, -3.4, k);
      brazier(centerX(course.finish) + k * 15, -(course.finish + 4), k);
    }
    // fumigènes plantés au pied de chaque lip, hors de la trajectoire
    course.kickers.forEach((q) => {
      for (const k of [-1, 1]) {
        const s = q.lip - 5, x = centerX(s) + k * (kickerHalf(q, s) + 5.6), y = height(x, -s);
        solids.add(new CylinderGeometry(0.035, 0.035, 1.3, 7).translate(x, y + 0.45, -s), orange);
        add(x, -s, { top: 1.05, h: 19, r: 0.4, wide: 0.36, dens: 2.4, tint: new Color(1.25, 0.5, 0.12), glow: new Color(5, 1.1, 0.12), flame: [0.28, 0.42], lean: k });
      }
    });
    const stand = (frag: string, w: number, h: number, dy: number, far: number, more: object) => {
      const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(1, 1);
      g.setAttribute('position', plane.getAttribute('position')); g.setAttribute('uv', plane.getAttribute('uv')); g.setIndex(plane.index);
      g.setAttribute('aAt', new InstancedBufferAttribute(Float32Array.from(this.list.flatMap((l) => [l.at.x, l.at.y, l.at.z, l.seed])), 4));
      g.setAttribute('aStand', new InstancedBufferAttribute(Float32Array.from(this.list.flatMap((l) => [l.flame[0] * w, l.flame[1] * h, dy, 0])), 4));
      g.instanceCount = this.list.length;
      const m = new Mesh(g, new ShaderMaterial({ vertexShader: STAND_VERT, fragmentShader: frag, side: DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...air, uFar: { value: far } }, ...more }));
      m.frustumCulled = false; m.renderOrder = 4;
      return m;
    };
    this.group.add(stand(FLAME_FRAG, 1, 1, -0.08, 600, {}));
    this.haze.add(stand(HAZE_FRAG, 2.6, 4.2, 0, SHIMMER, { depthTest: false }));
  }

  /** N'anime que les foyers proches. Renvoie vrai s'il y a de la fumée à dessiner. */
  update(cam: PerspectiveCamera, range = 190) {
    let any = false;
    this.hazy = false;
    for (const s of this.list) {
      const d = s.at.distanceTo(cam.position), near = d < range && s.at.z - cam.position.z < 14;
      s.smoke.visible = near;
      s.smoke.renderOrder = -d;
      if (near) any = true;
      if (near && d < SHIMMER) this.hazy = true;
    }
    return any;
  }
}
