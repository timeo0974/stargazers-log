import {
  Color, DepthTexture, DoubleSide, FloatType, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type Material, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three';
import { smooth } from '../course/maths.ts';
import { air } from './atmosphere.ts';
import type { Fires } from './fire.ts';
import type { Level, Now } from './quality.ts';
import { MOVER, type SkierModel } from './skier-model.ts';

/** durée d'obturation du flou de mouvement : 1/90 s, soit un demi-temps d'image à 45 i/s */
const SHUTTER = 1 / 90;

const FULL = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/** Vitesse à l'écran de chaque morceau du skieur : sa position maintenant moins sa position à l'image précédente. */
const MOVE_VERT = /* glsl */ `
#include <skinning_pars_vertex>
uniform highp sampler2D uBonesWas; uniform mat4 uNowVP, uWasVP; varying vec4 vNow, vWas;
mat4 boneWas(float i) { int w = textureSize(uBonesWas, 0).x, j = int(i) * 4, x = j % w, y = j / w; return mat4(texelFetch(uBonesWas, ivec2(x, y), 0), texelFetch(uBonesWas, ivec2(x + 1, y), 0), texelFetch(uBonesWas, ivec2(x + 2, y), 0), texelFetch(uBonesWas, ivec2(x + 3, y), 0)); }
void main() { vec4 p = getBoneMatrix(skinIndex.x) * vec4(position, 1.); vNow = uNowVP * p; vWas = uWasVP * boneWas(skinIndex.x) * vec4(position, 1.); gl_Position = projectionMatrix * viewMatrix * p; }`;
const MOVE_FRAG = /* glsl */ `
varying vec4 vNow, vWas; uniform sampler2D uDepth; uniform vec2 uRes; uniform float uK;
void main() {
  if (gl_FragCoord.z > texture2D(uDepth, gl_FragCoord.xy / uRes).r + 2e-4) discard;
  gl_FragColor = vec4((vNow.xy / vNow.w - vWas.xy / vWas.w) * .5 * uK, 0., 1.);
}`;
/** Plus forte vitesse du voisinage : le flou d'un ski déborde ainsi de sa silhouette. */
const TILE_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D uSrc; uniform vec2 uStep; uniform float uAspect;
void main() {
  vec2 best = vec2(0.); float top = 0.;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    vec2 v = texture2D(uSrc, vUv + vec2(x, y) * uStep).xy; float l = dot(v * vec2(uAspect, 1.), v * vec2(uAspect, 1.));
    if (l > top) { top = l; best = v; }
  }
  gl_FragColor = vec4(best, 0., 1.);
}`;
/** Ne garde que le ciel lumineux : tout ce qui est solide fait écran. */
const RAYS_MASK = /* glsl */ `
varying vec2 vUv; uniform sampler2D uScene, uDepth, uSmokeMap; uniform vec2 uSunAt; uniform float uAspect;
void main() {
  float open = step(.99999, texture2D(uDepth, vUv).r) * (1. - texture2D(uSmokeMap, vUv).a * .85);
  float d = length((vUv - uSunAt) * vec2(uAspect, 1.));
  vec3 c = min(texture2D(uScene, vUv).rgb, vec3(4.));
  gl_FragColor = vec4(c * open * exp(-d * d * 16.), 1.);
}`;
/** Étire la lumière depuis le soleil. Deux passes de huit pas valent soixante-quatre échantillons. */
const RAYS_BLUR = /* glsl */ `
varying vec2 vUv; uniform sampler2D uSrc; uniform vec2 uSunAt; uniform float uReach;
void main() {
  vec2 d = (uSunAt - vUv) * uReach; vec3 s = vec3(0.); float w = 1., all = 0.;
  for (int i = 0; i < 8; i++) { s += texture2D(uSrc, clamp(vUv + d * float(i) / 8., 0.001, .999)).rgb * w; all += w; w *= .93; }
  gl_FragColor = vec4(s / all, 1.);
}`;
const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uScene, uDepth, uMove, uTile, uSmokeMap, uHazeMap, uRays;
uniform mat4 uInv, uWasVP; uniform vec2 uRes; uniform float uBlur, uK, uRayPower, uHazeOn, uVeil, uAspect; uniform vec2 uSunAt;
vec2 bound(vec2 v, float top) { float l = length(v * vec2(uAspect, 1.)); return l > top ? v * top / l : v; }
void main() {
  vec2 uv = vUv;
  if (uHazeOn > 0.) {
    vec2 d = texture2D(uHazeMap, uv).rg * uHazeOn;
    // l'air chaud ne déforme pas ce qui se trouve hors de l'image
    uv = clamp(uv + d, vec2(.001), vec2(.999));
  }
  vec4 here = texture2D(uScene, uv);
  vec3 col = here.rgb;
  if (uBlur > 0.) {
    float depth = texture2D(uDepth, uv).r;
    vec4 w = uInv * vec4(uv * 2. - 1., depth * 2. - 1., 1.), p = uWasVP * vec4(w.xyz / w.w, 1.);
    vec2 world = p.w > 0. ? bound((uv * 2. - 1. - p.xy / p.w) * .5 * uK * .4, .03) : vec2(0.);
    vec4 own = texture2D(uMove, uv);
    vec2 body = bound(own.a > .5 ? own.xy : texture2D(uTile, uv).xy, .045);
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5, big = length(body * uRes), pan = length(world * uRes);
    // fond : flou de la caméra, sans jamais y mêler le skieur
    vec3 bg = here.rgb * (1. - own.a) * .5; float bw = (1. - own.a) * .5;
    if (pan > .6) for (int i = 0; i < 12; i++) {
      if (float(i) >= uBlur) break;
      vec2 q = uv + world * ((float(i) + .5 + jit) / uBlur - .5);
      float m = 1. - step(.01, texture2D(uMove, q).a);
      bg += texture2D(uScene, q).rgb * m; bw += m;
    }
    vec3 back = bw > 0. ? bg / bw : here.rgb;
    // au ras de la silhouette, les pixels mélangent déjà skieur et fond : on les garde, sinon le bord devient un escalier
    if (own.a < .5) {
      vec2 e = 1.2 / uRes;
      float rim = max(max(texture2D(uMove, uv + vec2(e.x, 0.)).a, texture2D(uMove, uv - vec2(e.x, 0.)).a), max(texture2D(uMove, uv + vec2(0., e.y)).a, texture2D(uMove, uv - vec2(0., e.y)).a));
      if (rim > .5) back = here.rgb;
    }
    // skieur : chaque morceau file dans sa propre direction, par-dessus le fond
    if (big > .6) {
      vec3 fg = vec3(0.); float cov = 0.;
      for (int i = 0; i < 12; i++) {
        if (float(i) >= uBlur) break;
        vec2 q = uv + body * ((float(i) + .5 + jit) / uBlur - .5);
        float m = texture2D(uMove, q).a;
        fg += texture2D(uScene, q).rgb * m; cov += m;
      }
      cov /= uBlur; fg /= uBlur;
      col = bw > 0. ? fg + back * (1. - cov) : fg / max(cov, .001);
    } else col = mix(back, here.rgb, own.a);
  }
  // quatre lectures décalées : la trame du lancer de rayons disparaît dans la fumée
  vec2 e = .75 / vec2(textureSize(uSmokeMap, 0));
  vec4 smoke = (texture2D(uSmokeMap, uv + e) + texture2D(uSmokeMap, uv - e) + texture2D(uSmokeMap, uv + vec2(e.x, -e.y)) + texture2D(uSmokeMap, uv + vec2(-e.x, e.y))) * .25 * uVeil;
  col = col * (1. - smoke.a) + smoke.rgb;
  // les faisceaux s'éteignent en s'éloignant du soleil, sinon ils voilent le skieur
  col += texture2D(uRays, vUv).rgb * uRayPower * exp(-length((vUv - uSunAt) * vec2(uAspect, 1.)) * 3.2);
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // un soupçon de grain : le dégradé du ciel ne fait plus de bandes
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
}`;

const target = (o: object = {}) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...o });

/**
 * Passe finale en HDR : la scène est dessinée dans une cible haute dynamique, puis viennent la fumée, l'air chaud,
 * les rayons du soleil, le flou de mouvement par objet et l'étalonnage.
 */
export class Pipeline {
  private readonly scene: WebGLRenderTarget;
  private readonly move = target({ depthBuffer: true, minFilter: NearestFilter, magFilter: NearestFilter });
  private readonly tileA = target({ minFilter: NearestFilter, magFilter: NearestFilter });
  private readonly tileB = target();
  private readonly smoke = target();
  private readonly haze = target();
  private readonly rayA = target();
  private readonly rayB = target();
  private readonly stage = new Scene();
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly sunAt = new Vector2();
  private readonly nowVP = new Matrix4(); private readonly wasVP = new Matrix4(); private readonly inv = new Matrix4(); private readonly nextVP = new Matrix4();
  private model: SkierModel | null = null;
  private readonly sunView = new Vector3();
  private readonly mMove: ShaderMaterial; private readonly mTile: ShaderMaterial; private readonly mMask: ShaderMaterial; private readonly mRay: ShaderMaterial; private readonly mFinal: ShaderMaterial;
  private readonly renderer: WebGLRenderer;
  private readonly clear = new Color(0, 0, 0);
  private fresh = true;
  private k = 0;

  constructor(renderer: WebGLRenderer, samples: number) {
    this.renderer = renderer;
    const depth = new DepthTexture(4, 4, FloatType);
    this.scene = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthTexture: depth, minFilter: LinearFilter, magFilter: LinearFilter });
    const mk = (frag: string, uniforms: Record<string, { value: unknown }>) => new ShaderMaterial({ vertexShader: FULL, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
    const sun = { value: this.sunAt }, aspect = { value: 1 }, res = { value: new Vector2() }, d = { value: depth as Texture }, s = { value: this.scene.texture }, sm = { value: this.smoke.texture };
    this.mMove = new ShaderMaterial({ vertexShader: MOVE_VERT, fragmentShader: MOVE_FRAG, side: DoubleSide, uniforms: { uBonesWas: { value: null as Texture | null }, uNowVP: { value: this.nowVP }, uWasVP: { value: this.wasVP }, uDepth: d, uRes: { value: new Vector2() }, uK: { value: 0 } }, blending: NoBlending });
    this.mTile = mk(TILE_FRAG, { uSrc: { value: null }, uStep: { value: new Vector2() }, uAspect: aspect });
    this.mMask = mk(RAYS_MASK, { uScene: s, uDepth: d, uSmokeMap: sm, uSunAt: sun, uAspect: aspect });
    this.mRay = mk(RAYS_BLUR, { uSrc: { value: null }, uSunAt: sun, uReach: { value: 0 } });
    this.mFinal = mk(FINAL, {
      uScene: s, uDepth: d, uMove: { value: this.move.texture }, uTile: { value: this.tileB.texture }, uSmokeMap: sm, uHazeMap: { value: this.haze.texture }, uRays: { value: this.rayB.texture },
      uInv: { value: this.inv }, uWasVP: { value: this.wasVP }, uRes: res, uBlur: { value: 0 }, uK: this.mMove.uniforms.uK, uRayPower: { value: 0 }, uSunAt: sun, uHazeOn: { value: 0 }, uVeil: { value: 0 }, uAspect: aspect,
    });
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
  }

  /** Le skieur reçoit son propre flou de mouvement, morceau par morceau. */
  follow(model: SkierModel) { this.model = model; this.mMove.uniforms.uBonesWas.value = model.frame.before; }

  /**
   * Fait compiler tous les shaders d'un coup, sans attendre : la carte graphique s'en occupe pendant que la montagne se construit,
   * et plus rien ne se compile en pleine descente. @param dark matière d'ombre du décor
   */
  prepare(scene: Scene, cam: PerspectiveCamera, fires: Fires, dark: Material) {
    const { renderer } = this, small = this.quad.geometry, stage = new Scene(), was = renderer.getRenderTarget();
    // un shader dépend de la cible où il dessine : celle de la scène, puis l'écran pour l'image finale
    renderer.setRenderTarget(this.scene);
    renderer.compile(scene, cam); renderer.compile(fires.smoke, cam); renderer.compile(fires.haze, cam);
    for (const m of [this.mTile, this.mMask, this.mRay]) stage.add(new Mesh(small, m));
    renderer.compile(stage, this.eye); stage.clear();
    const shade = new Mesh(small, dark); scene.add(shade); renderer.compile(shade, cam, scene); scene.remove(shade);
    const ghost = this.model?.ghost;
    if (ghost) { const own = ghost.material; ghost.material = this.mMove; renderer.compile(ghost, cam, scene); ghost.material = own; }
    renderer.setRenderTarget(null);
    stage.add(new Mesh(small, this.mFinal)); renderer.compile(stage, this.eye);
    renderer.setRenderTarget(was);
  }

  resize(level: Level) {
    const v = this.renderer.getDrawingBufferSize(new Vector2()), w = v.x, h = v.y, part = (k: number) => [Math.max(4, Math.round(w * k)), Math.max(4, Math.round(h * k))] as const;
    this.scene.setSize(w, h);
    const half = level.blur > 6 ? part(1) : part(0.5);
    this.move.setSize(...half); this.tileA.setSize(...part(1 / 12)); this.tileB.setSize(...part(1 / 12));
    this.smoke.setSize(...part(level.smokeRes)); this.haze.setSize(...part(0.33));
    this.rayA.setSize(...part(0.25)); this.rayB.setSize(...part(0.25));
    this.mFinal.uniforms.uRes.value.set(w, h); this.mFinal.uniforms.uAspect.value = w / h;
    this.mMove.uniforms.uRes.value.set(...half);
  }

  /** la caméra vient de sauter : pas de traînée d'un bout à l'autre de la piste */
  cut() { this.fresh = true; }

  /** À appeler à chaque image, dessinée ou non : mémorise où était chaque morceau à l'image d'avant. */
  track(cam: PerspectiveCamera, dt: number) {
    this.model?.frame.step(dt > 0, dt > 0 && this.fresh);
    if (dt <= 0) return;
    this.wasVP.copy(this.nextVP);
    this.nextVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.nowVP.copy(this.nextVP);
    if (this.fresh) { this.wasVP.copy(this.nextVP); this.fresh = false; }
    this.k = Math.min(1.5, SHUTTER / dt);
  }

  private pass(mat: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.stage, this.eye);
  }
  private wipe(t: WebGLRenderTarget) { this.renderer.setRenderTarget(t); this.renderer.setClearColor(this.clear, 0); this.renderer.clear(); }

  /** @param still vue libre (photo) : la caméra n'a pas de passé, on ne floute que rien */
  render(scene: Scene, cam: PerspectiveCamera, fires: Fires, smoky: boolean, now: Now, still = false) {
    const { renderer } = this, auto = renderer.autoClear, f = this.mFinal.uniforms;
    renderer.setRenderTarget(this.scene);
    renderer.autoClear = true;
    renderer.render(scene, cam);
    renderer.autoClear = false;
    this.inv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();

    // --- fumée, à définition réduite
    this.wipe(this.smoke);
    f.uVeil.value = now.veil;
    if (smoky && now.veil > 0) {
      const u = fires.shared;
      u.uDepth.value = this.scene.depthTexture; u.uInv.value.copy(this.inv); u.uRes.value.set(this.smoke.width, this.smoke.height); u.uSteps.value = now.smoke;
      renderer.render(fires.smoke, cam);
    }
    // --- air chaud
    const hazy = now.haze > 0 && fires.hazy;
    f.uHazeOn.value = hazy ? now.haze : 0;
    if (hazy) { this.wipe(this.haze); renderer.render(fires.haze, cam); }

    // --- vitesses du skieur, puis leur voisinage
    f.uBlur.value = still || now.smear <= 0 ? 0 : now.blur;
    const ghost = this.model?.ghost;
    if (f.uBlur.value > 0 && ghost) {
      this.mMove.uniforms.uK.value = this.k * now.smear;
      this.wipe(this.move);
      const was = ghost.material, layers = cam.layers.mask;
      ghost.material = this.mMove; cam.layers.set(MOVER);
      renderer.render(scene, cam);
      ghost.material = was; cam.layers.mask = layers;
      const t = this.mTile.uniforms;
      t.uSrc.value = this.move.texture; t.uStep.value.set(1 / 12 / 6 / this.tileA.width * 12, 1 / 12 / 6 / this.tileA.height * 12);
      this.pass(this.mTile, this.tileA);
      t.uSrc.value = this.tileA.texture; t.uStep.value.set(1 / this.tileA.width, 1 / this.tileA.height);
      this.pass(this.mTile, this.tileB);
    }

    // --- rayons du soleil : s'effacent quand il sort de l'image
    let power = 0;
    if (now.rays > 0) {
      const p = this.sunView.copy(air.uSun.value).transformDirection(cam.matrixWorldInverse);
      if (p.z < -0.05) {
        p.applyMatrix4(cam.projectionMatrix);
        this.sunAt.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
        power = smooth(1.75, 1.0, Math.max(Math.abs(p.x), Math.abs(p.y))) * now.rays;
      }
    }
    f.uRayPower.value = power * 0.34;
    if (power > 0) {
      this.pass(this.mMask, this.rayA);
      const r = this.mRay.uniforms;
      r.uSrc.value = this.rayA.texture; r.uReach.value = 0.85; this.pass(this.mRay, this.rayB);
      r.uSrc.value = this.rayB.texture; r.uReach.value = 0.85 / 8; this.pass(this.mRay, this.rayA);
      f.uRays.value = this.rayA.texture;
    }

    this.pass(this.mFinal, null);
    renderer.autoClear = auto;
  }
}
