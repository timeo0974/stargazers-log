import {
  BufferAttribute, BufferGeometry, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RGFormat, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type Vector3, type WebGLRenderer,
} from 'three';
import type { Course, Pool } from '../course/course.ts';
import { clamp, noise2 } from '../course/maths.ts';
import { air, AIR_FRAG, CASCADE_FRAG, GROUND_UV } from './atmosphere.ts';

/** Vrai si les skis sont dans l'eau. */
export const inPond = (c: Course, p: { x: number; y: number; z: number }) => {
  const w = c.pond;
  return !!w && p.y < w.level - 0.015 && Math.abs(-p.z - w.s) < w.halfS && Math.hypot((p.x - c.centerX(w.s)) / w.halfU, (-p.z - w.s) / w.halfS) < 0.95;
};

const N = 256, SPAN = 28, STEP = 1 / 90;

const FULL = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
/** Équation d'onde sur une grille : rouge = hauteur, vert = vitesse. Les skis poussent l'eau, les bords l'absorbent. */
const SIM = /* glsl */ `
varying vec2 vUv; uniform sampler2D uPrev; uniform vec4 uSeg; uniform float uPush, uTime; uniform vec4 uDrop; uniform float uGust;
const float PX = 1. / ${N}.;
void main() {
  vec4 c = texture2D(uPrev, vUv);
  float l = texture2D(uPrev, vUv - vec2(PX, 0.)).r, r = texture2D(uPrev, vUv + vec2(PX, 0.)).r, d = texture2D(uPrev, vUv - vec2(0., PX)).r, u = texture2D(uPrev, vUv + vec2(0., PX)).r;
  float vel = c.g + ((l + r + d + u) * .25 - c.r) * 1.05;
  vel *= .991;
  float h = (c.r + vel) * .9985;
  vec2 p = (vUv - .5) * ${SPAN.toFixed(1)};
  if (uPush > 0.) {
    // sillage : un creux sous les skis, un bourrelet de chaque côté, le long du trajet du dernier pas
    vec2 a = uSeg.xy, b = uSeg.zw, e = b - a;
    float t = clamp(dot(p - a, e) / max(dot(e, e), 1e-5), 0., 1.), k = length(p - a - e * t);
    vel += uPush * (exp(-pow((k - .75) / .3, 2.)) * .75 - exp(-k * k / .16)) * .042;
  }
  float g = length(p - uDrop.xy);
  vel += uDrop.z * exp(-g * g / uDrop.w);
  // rafales : de fines rides poussées en travers
  vel += uGust * sin(p.x * 5.1 + p.y * 2.3 - uTime * 7.) * sin(p.x * 1.1 - p.y * 3.7 + uTime * 3.1) * .00011;
  float edge = smoothstep(.5, .42, abs(vUv.x - .5)) * smoothstep(.5, .42, abs(vUv.y - .5));
  gl_FragColor = vec4(clamp(h, -.25, .25) * edge, clamp(vel, -.12, .12) * edge, 0., 1.);
}`;

const VERT = /* glsl */ `attribute float aBed; varying vec3 vWPos; varying float vBed; varying vec2 vP; void main() { vWPos = position; vBed = aBed; vP = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const FRAG = /* glsl */ `
${AIR_FRAG}
${CASCADE_FRAG}
${GROUND_UV}
varying float vBed; varying vec2 vP;
uniform vec2 uHalf; uniform sampler2D uWater, uPowder, uGround; uniform samplerCube uMirror; uniform float uMirrorTop, uTime; uniform vec3 uLight, uLightCol, uSkyCol;
void main() {
  vec2 uv = vP / ${SPAN.toFixed(1)} + .5, px = vec2(1. / ${N}., 0.);
  float cell = ${(SPAN / N).toFixed(5)};
  vec2 slope = vec2(texture2D(uWater, uv + px).r - texture2D(uWater, uv - px).r, texture2D(uWater, uv + px.yx).r - texture2D(uWater, uv - px.yx).r) / (2. * cell);
  vec2 fine = (texture2D(uPowder, vP / 2.1 + uTime * vec2(.05, .03)).xy + texture2D(uPowder, vP / 1.3 - uTime * vec2(.04, .06)).xy - 1.) * .11;
  float h = texture2D(uWater, uv).r, deep = vBed + h * .5;
  // rive : neige imbibée, irrégulière
  float rough = (texture2D(uPowder, vP / 23.).b - .35) * .13 + (texture2D(uPowder, vP / 7.).b - .5) * .06 + texture2D(uPowder, vP / 1.4).b * .02;
  float out2 = length(vP / uHalf);
  float wet = deep - rough - smoothstep(.6, 1., out2) * .13, a = smoothstep(-.004, .012, wet);
  if (a <= .003) discard;
  vec3 n = normalize(vec3(-slope.x - fine.x, 1., slope.y + fine.y)), v = normalize(cameraPosition - vWPos);
  vec2 g = texture2D(uGround, groundUv(vP.x, -vWPos.z)).rg, c = cascadeLight(vWPos, vec3(0., 1., 0.));
  float sun = mix(g.r, min(g.g, c.x), c.y);
  // le fond de neige vu à travers l'eau vire au turquoise ; les rides y concentrent la lumière
  float focus = clamp(1. + (slope.x + slope.y) * 1.6, .4, 2.2);
  vec3 bed = vec3(.8, .86, .92) * (uSkyCol * .42 + uLightCol * sun * max(uLight.y, 0.) * .3 * focus);
  vec3 col = bed * mix(vec3(.72, .84, .9), vec3(.24, .52, .6), smoothstep(0., .1, wet));
  float nv = max(dot(n, v), 0.), f = .02 + .98 * pow(1. - nv, 5.);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  col = mix(col, textureLod(uMirror, r, .08 * uMirrorTop).rgb, clamp(f * 1.15, 0., 1.));
  vec3 hv = normalize(v + uLight);
  col += uLightCol * sun * pow(max(dot(n, hv), 0.), 900.) * 7.;
  // liseré brillant au bord
  col += uSkyCol * .12 * smoothstep(.02, .0, wet);
  gl_FragColor = vec4(throughAir(col, vWPos), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Mare de fonte simulée : le skieur y laisse un vrai sillage qui rebondit sur les rives. */
export class Pond {
  readonly mesh: Mesh;
  private readonly rts: WebGLRenderTarget[];
  private cur = 0;
  private owed = 0;
  private readonly sim: ShaderMaterial;
  private readonly stage = new Scene();
  private readonly eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly last = new Vector2(1e9, 0); private readonly from = new Vector2();
  private t = 0;
  private fresh = true;

  private readonly course: Course;
  private readonly pool: Pool;

  constructor(course: Course, pool: Pool, powder: { value: unknown }) {
    this.course = course; this.pool = pool;
    this.rts = [0, 1].map(() => new WebGLRenderTarget(N, N, { type: HalfFloatType, format: RGFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }));
    this.sim = new ShaderMaterial({ vertexShader: FULL, fragmentShader: SIM, depthTest: false, depthWrite: false, uniforms: { uPrev: { value: null }, uSeg: { value: new Vector4() }, uPush: { value: 0 }, uTime: { value: 0 }, uDrop: { value: new Vector4(0, 0, 0, 1) }, uGust: { value: 1 } } });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.sim);
    quad.frustumCulled = false;
    this.stage.add(quad);
    const nx = 60, ny = 60, pos: number[] = [], bed: number[] = [], uv: number[] = [], idx: number[] = [], cx = course.centerX(pool.s);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = (i / nx - 0.5) * 2 * pool.halfU, d = (j / ny - 0.5) * 2 * pool.halfS, x = cx + u, z = -(pool.s + d);
      pos.push(x, pool.level, z); bed.push(pool.level - course.height(x, z)); uv.push(u, d);
      if (i < nx && j < ny) { const o = j * (nx + 1) + i; idx.push(o, o + 1, o + nx + 1, o + 1, o + nx + 2, o + nx + 1); }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aBed', new BufferAttribute(new Float32Array(bed), 1)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, uniforms: { ...air, uWater: { value: this.rts[0].texture }, uPowder: powder, uHalf: { value: new Vector2(pool.halfU, pool.halfS) } } }));
    this.mesh.renderOrder = 2;
  }

  dispose() { for (const t of this.rts) t.dispose(); }
  reset() { this.fresh = true; this.last.set(1e9, 0); }

  /** Rien n'est calculé tant que la mare est loin. */
  update(renderer: WebGLRenderer, skier: Vector3, speed: number, dt: number) {
    const near = Math.abs(-skier.z - this.pool.s) < 130;
    this.mesh.visible = near;
    if (!near) return;
    const u = this.sim.uniforms, auto = renderer.autoClear;
    renderer.autoClear = false;
    if (this.fresh) { for (const t of this.rts) { renderer.setRenderTarget(t); renderer.clear(); } this.fresh = false; }
    this.owed = Math.min(6 * STEP, this.owed + dt);
    const n = Math.floor(this.owed / STEP + 1e-6), x = skier.x - this.course.centerX(this.pool.s), y = -skier.z - this.pool.s, wet = inPond(this.course, skier);
    if (!wet) this.last.set(1e9, 0);
    const from = this.last.x > 1e8 ? this.from.set(x, y) : this.from.copy(this.last);
    for (let i = 0; i < n; i++) {
      this.owed -= STEP; this.t += STEP;
      const a = i / n, b = (i + 1) / n;
      u.uSeg.value.set(from.x + (x - from.x) * a, from.y + (y - from.y) * a, from.x + (x - from.x) * b, from.y + (y - from.y) * b);
      u.uPush.value = wet ? clamp(speed / 9, 0, 1.6) : 0;
      u.uTime.value = this.t;
      // gouttes de fonte, de temps en temps
      const k = Math.floor(this.t * 2.5), drop = Math.floor((this.t - STEP) * 2.5) !== k;
      u.uDrop.value.set(noise2(k * 7.31, 3.7) * 11, noise2(k * 5.17, 9.1) * 7, drop ? -0.02 : 0, 0.03);
      u.uGust.value = 0.5 + 0.5 * noise2(this.t * 0.5, 2.2);
      u.uPrev.value = this.rts[this.cur].texture;
      this.cur ^= 1;
      renderer.setRenderTarget(this.rts[this.cur]);
      renderer.render(this.stage, this.eye);
    }
    if (n > 0 && wet) this.last.set(x, y);
    renderer.setRenderTarget(null);
    renderer.autoClear = auto;
    (this.mesh.material as ShaderMaterial).uniforms.uWater.value = this.rts[this.cur].texture;
  }
}
