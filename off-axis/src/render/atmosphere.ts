import {
  BackSide, Color, DirectionalLight, HemisphereLight, Mesh, ShaderChunk, ShaderMaterial, SphereGeometry, Vector3, Vector4,
  type CubeTexture, type IUniform, type Material, type Scene, type Texture, type WebGLRenderer, Matrix4, Vector2,
} from 'three';
import { rad } from '../course/maths.ts';
import { bake } from './bake.ts';

/** Direction vers un astre : azimut mesuré depuis l'axe de la piste, positif vers la gauche. */
const skyDir = (azimuth: number, elevation: number) =>
  new Vector3(-Math.sin(rad(azimuth)) * Math.cos(rad(elevation)), Math.sin(rad(elevation)), -Math.cos(rad(azimuth)) * Math.cos(rad(elevation)));

export interface Mood {
  name: string;
  /** soleil visible dans le ciel */
  sun: Vector3;
  /** direction d'éclairage, un peu plus latérale que le soleil visible : les stries de la neige se lisent mieux */
  light: Vector3;
  lightColor: Color; lightPower: number;
  skyLight: Color; groundLight: Color; skyPower: number;
  zenith: Color; mid: Color; horizon: Color; glow: Color; disc: number;
  fogCool: Color; fogWarm: Color;
  /** densité uniforme, densité de fond de vallée, altitude de la mer de brume, épaisseur */
  fog: Vector4;
  exposure: number;
  /** voile de nuages, 0 … 1 */
  cloud?: number;
}

export const DAWN: Mood = {
  name: 'Lever de soleil',
  sun: skyDir(35, 10),
  light: skyDir(56, 17),
  lightColor: new Color(1.0, 0.5, 0.29), lightPower: 7.4,
  skyLight: new Color(0.17, 0.29, 0.92), groundLight: new Color(0.3, 0.24, 0.5), skyPower: 1.55,
  zenith: new Color(0.07, 0.1, 0.36), mid: new Color(0.3, 0.27, 0.6), horizon: new Color(0.98, 0.5, 0.4),
  glow: new Color(1.0, 0.56, 0.28), disc: 6,
  fogCool: new Color(0.3, 0.31, 0.62), fogWarm: new Color(1.05, 0.58, 0.42),
  fog: new Vector4(0.00015, 0.0011, -430, 95),
  exposure: 0.86,
};

/** Grand jour : ciel franc, soleil bas de côté, ombres longues bleu-gris, neige blanche à peine mauve. */
export const DAY: Mood = {
  name: 'Grand jour',
  sun: skyDir(74, 27),
  light: skyDir(74, 25),
  lightColor: new Color(1.0, 0.915, 0.86), lightPower: 4.1,
  skyLight: new Color(0.55, 0.6, 0.95), groundLight: new Color(0.66, 0.6, 0.76), skyPower: 1.6,
  zenith: new Color(0.02, 0.12, 0.5), mid: new Color(0.06, 0.25, 0.74), horizon: new Color(0.42, 0.65, 0.96),
  glow: new Color(1.0, 0.95, 0.86), disc: 14,
  fogCool: new Color(0.62, 0.74, 0.95), fogWarm: new Color(0.86, 0.9, 1.0),
  fog: new Vector4(0.000045, 0.0013, -228, 48),
  exposure: 0.8, cloud: 0.25,
};

export const air = {
  uSun: { value: new Vector3() }, uFogCool: { value: new Color() }, uFogWarm: { value: new Color() }, uFog: { value: new Vector4() },
  uZenith: { value: new Color() }, uMid: { value: new Color() }, uHorizon: { value: new Color() }, uGlow: { value: new Color() }, uDisc: { value: 1 },
  uShadeMap: { value: null as Texture | null }, uShadeMat: { value: new Matrix4() }, uShadeSpan: { value: new Vector2(1, 1) }, uShadeDepth: { value: 1 },
  uGround: { value: null as Texture | null },
  // nuages : 1 au lever du soleil, presque rien en plein jour
  uCloud: { value: 1 },
  // étendue de la piste chargée : premier mètre, longueur
  uSpan: { value: new Vector2(0, 1) },
  // relief seul, sans arbres ni objets : complète les cascades, qui ne contiennent pas la neige
  uReliefMap: { value: null as Texture | null },
  // ombres en cascade
  uCasc: { value: null as Texture | null }, uCascMat: { value: [new Matrix4(), new Matrix4(), new Matrix4()] }, uCascTexel: { value: new Vector3(1, 1, 1) }, uCascN: { value: 0 }, uTaps: { value: 8 },
  // reflets dynamiques, direction et couleur du soleil qui éclaire
  uMirror: { value: null as CubeTexture | null }, uMirrorTop: { value: 7 }, uLight: { value: new Vector3() }, uLightCol: { value: new Color() }, uSkyCol: { value: new Color() },
  uPom: { value: 0 }, uDeep: { value: 1 }, uCascFade: { value: 1 },
  uTime: { value: 0 },
} satisfies Record<string, IUniform>;

export const AIR_VERT = /* glsl */ `varying vec3 vWPos;`;
export const AIR_VERT_MAIN = /* glsl */ `vWPos = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;`;
export const AIR_FRAG = /* glsl */ `
varying vec3 vWPos;
uniform vec3 uSun, uFogCool, uFogWarm;
uniform vec4 uFog;
vec3 throughAir(vec3 col, vec3 wpos) {
  vec3 d = wpos - cameraPosition;
  float D = length(d);
  float a = max((cameraPosition.y - uFog.z) / uFog.w, -2.2), b = max((wpos.y - uFog.z) / uFog.w, -2.2);
  float dy = b - a;
  float e = abs(dy) < 1e-3 ? exp(-a) : (exp(-a) - exp(-b)) / dy;
  float f = 1. - exp(-D * (uFog.x + uFog.y * e));
  float s = pow(max(dot(d / D, uSun) * .5 + .5, 0.), 7.);
  return mix(col, mix(uFogCool, uFogWarm, s), f);
}`;
/**
 * Ombres en cascade. Renvoie (lumière reçue, confiance) : la confiance tombe à zéro au bord de la dernière carte,
 * où l'ombre précalculée prend le relais.
 */
export const CASCADE_FRAG = /* glsl */ `
uniform highp sampler2DShadow uCasc;
uniform mat4 uCascMat[3];
uniform vec3 uCascTexel;
uniform int uCascN, uTaps; uniform float uCascFade;
float cascadeTaps(vec3 c, int k, float soft) {
  // quatre lectures, ou huit en qualité haute. Directions écrites d'avance : ni sinus, ni boucle à longueur variable
  float s = 0., r = soft / (uCascTexel[k] * float(textureSize(uCasc, 0).y)) / sqrt(float(uTaps));
  #define TAP(X, Y) { vec2 p = clamp(c.xy + vec2(X, Y) * r, .002, .998); s += texture(uCasc, vec3((p.x + float(k)) / 3., p.y, c.z)); }
  TAP(.7071, 0.) TAP(-.9031, .8273) TAP(.1382, -1.5751) TAP(1.1383, 1.4847)
  if (uTaps <= 4) return s * .25;
  TAP(-2.0889, -.3695) TAP(1.9788, -1.2588) TAP(-.6618, 2.4621) TAP(-1.2623, -2.4303)
  return s * .125;
}
vec2 cascadeLight(vec3 wpos, vec3 wn) {
  float lit = 0., left = 1.;
  for (int k = 0; k < uCascN && left > .003; k++) {
    // décalage le long de la normale : l'objet ne s'ombre pas lui-même
    vec3 c = (uCascMat[k] * vec4(wpos + wn * (uCascTexel[k] * 1.6 + .006), 1.)).xyz;
    vec2 e = abs(c.xy * 2. - 1.);
    // uCascFade : une carte qui arrive ou s'en va pendant un changement de qualité
    float inside = (1. - smoothstep(.8, .97, max(e.x, e.y))) * step(c.z, 1.) * (k == uCascN - 1 ? uCascFade : 1.);
    if (inside <= 0.) continue;
    lit += left * inside * cascadeTaps(vec3(c.xy, c.z - (uCascTexel[k] * .9 + .004) / 329.), k, k == 0 ? .045 : k == 1 ? .1 : .24);
    left *= 1. - inside;
  }
  return left < 1. ? vec2(lit / (1. - left), 1. - left) : vec2(1., 0.);
}`;
/** Ombre portée du décor fixe sur les objets, lue dans la carte de profondeur unique (rayon de flou en mètres). */
export const SHADE_FRAG = /* glsl */ `
uniform highp sampler2D uShadeMap;
uniform mat4 uShadeMat;
uniform vec2 uShadeSpan;
uniform float uShadeDepth;
float sunShade(vec3 wpos, float soft) {
  vec4 c = uShadeMat * vec4(wpos, 1.);
  if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1.) return 1.;
  float z = c.z - 1.1 / uShadeDepth, s = 0.;
  for (int i = 0; i < SHADE_TAPS; i++) {
    float f = (float(i) + .5) / float(SHADE_TAPS), t = float(i) * 2.39996;
    s += step(z, texture2D(uShadeMap, c.xy + vec2(cos(t), sin(t)) * sqrt(f) * soft / uShadeSpan).r);
  }
  return s / float(SHADE_TAPS);
}
uniform highp sampler2D uReliefMap;
float reliefShade(vec3 wpos) {
  vec4 c = uShadeMat * vec4(wpos, 1.);
  if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1.) return 1.;
  return clamp(1. - ((c.z - texture2D(uReliefMap, c.xy).r) * uShadeDepth - 1.2) / 1.5, 0., 1.);
}
vec3 worldNormal(vec3 n) { return normalize((vec4(n, 0.) * viewMatrix).xyz); }
float objectLight(vec3 wpos, vec3 wn, float soft) {
  vec2 c = cascadeLight(wpos, wn);
  float near = c.y > 0. ? c.x * reliefShade(wpos) : 1.;
  return c.y >= 1. ? near : mix(sunShade(wpos, soft), near, c.y);
}`;

/**
 * Lumière au sol : une texture dépliée le long de la piste, calculée une fois avec un vrai flou de pénombre.
 * Les colonnes sont serrées au centre et s'écartent vers la forêt.
 */
export const GROUND_UV = /* glsl */ `
uniform vec2 uSpan;
vec2 groundUv(float u, float s) { return vec2(sign(u) * (1. - exp(-abs(u) / 52.)) * .5 + .5, (s - uSpan.x) / uSpan.y); }`;

export interface PatchOptions {
  /** morceaux insérés dans le shader */
  vertPars?: string; vertMain?: string; fragPars?: string;
  /** à la place de la lecture du sommet : doit écrire `transformed` */
  begin?: string;
  /** après le calcul de la couleur diffuse */
  color?: string;
  /** après le calcul de la normale (variable `normal`, espace caméra) */
  normal?: string;
  uniforms?: Record<string, IUniform>;
  /** reçoit les ombres du décor fixe : rayon de flou en mètres, 0 pour s'en passer */
  shade?: number;
  taps?: number;
  /** juste avant l'écriture de la couleur : peut modifier `outgoingLight` (repère caméra) */
  after?: string;
  /** expression GLSL d'éclairage direct, à la place de la lecture d'ombre (la neige lit sa texture précalculée) */
  lit?: string;
}

/** Donne à un matériau standard la brume et les ombres du jeu. */
export function weathered<T extends Material>(m: T, o: PatchOptions = {}): T {
  const shade = o.shade ?? 0;
  // objets : cascades de près, carte de profondeur unique au loin
  const lit = o.lit ?? (shade > 0 ? `objectLight(vWPos, worldNormal(normal), ${shade.toFixed(2)})` : '');
  Object.assign(m, { fog: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, air, o.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${AIR_VERT}\n${o.vertPars ?? ''}`)
      .replace('#include <begin_vertex>', o.begin ?? '#include <begin_vertex>')
      .replace('#include <fog_vertex>', `${AIR_VERT_MAIN}\n${o.vertMain ?? ''}`);
    let f = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${AIR_FRAG}\n${lit ? `float sunLit = 1.;\n${CASCADE_FRAG}` : ''}\n${shade > 0 ? `#define SHADE_TAPS ${o.taps ?? 6}\n${SHADE_FRAG}` : ''}\n${o.fragPars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.color ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normal ?? ''}`)
      .replace('#include <opaque_fragment>', `${o.after ?? ''}\n#include <opaque_fragment>\ngl_FragColor.rgb = throughAir(gl_FragColor.rgb, vWPos);`);
    if (lit)
      f = f.replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        `getDirectionalLightInfo( directionalLight, directLight );
         sunLit = ${lit};
         directLight.color *= sunLit;`,
      ));
    sh.fragmentShader = f;
  };
  const key = JSON.stringify([o.vertPars, o.begin, o.vertMain, o.fragPars, o.color, o.normal, o.after, shade, o.taps, o.lit]);
  m.customProgramCacheKey = () => key;
  return m;
}

/** Voile de nuages, déplié sur la moitié haute de la sphère du ciel. */
const CLOUD_VERT = /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = vec4(uv.x * 2. - 1., (uv.y - .5) * 4. - 1., 0., 1.); }`;
const CLOUD_FRAG = /* glsl */ `
varying vec3 vDir;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * n(p); p = p * 2.03 + 11.7; a *= .5; } return v; }
void main() {
  vec3 d = normalize(vDir);
  gl_FragColor = vec4(smoothstep(.42, .86, fbm(d.xz / (max(d.y, 0.) + .16) * vec2(.55, 1.5) + 3.1)));
}`;

const SKY_FRAG = /* glsl */ `
varying vec3 vDir; varying vec2 vSky; uniform sampler2D uVeil;
uniform vec3 uSun, uZenith, uMid, uHorizon, uGlow, uFogCool, uFogWarm;
uniform float uDisc, uCloud;
void main() {
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.);
  float toSun = max(dot(d, uSun) * .5 + .5, 0.);
  vec3 low = mix(uFogCool, uFogWarm, pow(toSun, 7.));
  vec3 col = mix(mix(uHorizon, uFogCool, .55 * (1. - pow(toSun, 3.))), uMid, smoothstep(.02, .3, y));
  col = mix(col, uZenith, smoothstep(.16, .85, y));
  col = mix(low, col, smoothstep(-.02, .11, d.y));
  // voile de nuages étirés, plus dense près du soleil
  float c = texture2D(uVeil, vec2(vSky.x, max(vSky.y * 2. - 1., .001))).r;
  float band = smoothstep(.0, .12, d.y) * (1. - smoothstep(.35, .8, d.y));
  col = mix(col, mix(uMid * 1.25, uGlow * 1.05, pow(toSun, 5.)), c * band * .6 * uCloud);
  // soleil voilé : disque adouci et large halo
  float a = acos(clamp(dot(d, uSun), -1., 1.));
  float veil = 1. - .55 * c * uCloud;
  col += uGlow * (exp(-a * a * 900.) * uDisc * veil + exp(-a * 9.) * .85 + exp(-a * 2.6) * .22);
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Atmosphere {
  readonly sun = new DirectionalLight();
  readonly hemi = new HemisphereLight();
  readonly sky: Mesh;
  mood: Mood = DAWN;

  constructor(scene: Scene, renderer: WebGLRenderer, clouds: number) {
    this.sky = new Mesh(new SphereGeometry(1, 48, 24), new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: { ...air, uVeil: { value: null as Texture | null } },
      vertexShader: /* glsl */ `varying vec3 vDir; varying vec2 vSky; void main() { vDir = position; vSky = uv; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }`,
      fragmentShader: SKY_FRAG,
    }));
    this.veil(renderer, clouds);
    this.sky.frustumCulled = false;
    // en dernier parmi les objets pleins : ses nuages ne sont calculés que là où rien ne le cache
    this.sky.renderOrder = 10;
    scene.add(this.sky, this.hemi, this.sun, this.sun.target);
  }

  /** Calcule le voile de nuages ; à refaire si la carte graphique a tout oublié. */
  veil(renderer: WebGLRenderer, clouds: number) {
    (this.sky.material as ShaderMaterial).uniforms.uVeil.value = bake(renderer, clouds, clouds / 2, CLOUD_VERT, CLOUD_FRAG, {}, { shape: this.sky.geometry }).texture;
  }

  set(m: Mood) {
    this.mood = m;
    air.uSun.value.copy(m.sun); air.uFog.value.copy(m.fog); air.uDisc.value = m.disc; air.uCloud.value = m.cloud ?? 1;
    for (const [u, c] of [['uFogCool', m.fogCool], ['uFogWarm', m.fogWarm], ['uZenith', m.zenith], ['uMid', m.mid], ['uHorizon', m.horizon], ['uGlow', m.glow]] as const)
      air[u].value.copy(c);
    this.sun.color.copy(m.lightColor); this.sun.intensity = m.lightPower;
    air.uLight.value.copy(m.light); air.uLightCol.value.copy(m.lightColor).multiplyScalar(m.lightPower); air.uSkyCol.value.copy(m.skyLight).multiplyScalar(m.skyPower);
    this.hemi.color.copy(m.skyLight); this.hemi.groundColor.copy(m.groundLight); this.hemi.intensity = m.skyPower;
  }

  follow(p: Vector3) {
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.mood.light, 60);
  }
}
