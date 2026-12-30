import { DepthTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera as Ortho, RGFormat, ShaderMaterial, UnsignedByteType, Matrix3, Matrix4, MeshDepthMaterial, OrthographicCamera, UnsignedIntType, Vector3, WebGLRenderTarget, DoubleSide, NearestFilter, type BufferGeometry, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { air, GROUND_UV } from './atmosphere.ts';
import type { Course } from '../course/course.ts';

export const SHADE_LAYER = 3, RELIEF_LAYER = 2;
/** Marque un objet fixe comme projetant une ombre dans la carte précalculée. */
export const castsShade = <T extends Object3D>(o: T) => { o.layers.enable(SHADE_LAYER); return o; };

/** cartes de la piste chargée, libérées quand on en change */
const made: WebGLRenderTarget[] = [];

/**
 * Une seule carte de profondeur, vue du soleil, pour toute la piste. Elle est rendue une fois par ambiance.
 * La caméra est alignée sur la piste : 1,4 km tient dans une texture longue et étroite.
 */
export function bakeShade(renderer: WebGLRenderer, scene: Scene, course: Course, light: Vector3, long: number) {
  for (const t of made.splice(0)) { t.depthTexture?.dispose(); t.dispose(); }
  const s0 = course.sMin, s1 = course.sMax - 60, half = 78;
  const a = new Vector3(0, course.baseHeight(s0), -s0), b = new Vector3(0, course.baseHeight(s1), -s1);
  const mid = a.clone().add(b).multiplyScalar(0.5), axis = b.clone().sub(a);
  const len = axis.length();
  axis.normalize();
  const across = Math.sqrt(1 - axis.dot(light) ** 2);
  const cam = new OrthographicCamera(-half, half, (len * across) / 2 + 20, -(len * across) / 2 - 20, 1, 2400);
  cam.up.copy(axis);
  cam.position.copy(mid).addScaledVector(light, 1200);
  cam.lookAt(mid);
  cam.updateMatrixWorld();
  const was = scene.overrideMaterial, shadow = renderer.shadowMap.enabled;
  const flat = (scene.overrideMaterial = new MeshDepthMaterial({ side: DoubleSide }));
  renderer.shadowMap.enabled = false;
  const shoot = (layer: number, size: number) => {
    const w = size / 8, depth = new DepthTexture(w, size, renderer.capabilities.isWebGL2 ? FloatType : UnsignedIntType);
    depth.minFilter = depth.magFilter = NearestFilter;
    const rt = new WebGLRenderTarget(w, size, { depthTexture: depth });
    made.push(rt);
    cam.layers.set(layer);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    return depth;
  };
  const depth = shoot(SHADE_LAYER, long), relief = shoot(RELIEF_LAYER, long);
  renderer.shadowMap.enabled = shadow;
  scene.overrideMaterial = was; flat.dispose();
  air.uReliefMap.value = relief;
  air.uShadeMap.value = depth;
  air.uShadeSpan.value.set(half * 2, len * across + 40);
  air.uShadeDepth.value = 2399;
  air.uShadeMat.value.copy(new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1))
    .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  return { view: new Matrix3().setFromMatrix4(cam.matrixWorldInverse) };
}

const BAKE_VERT = /* glsl */ `
attribute vec4 aSnow; varying vec3 vP; varying vec3 vN;
${GROUND_UV}
void main() { vP = position; vN = normal; gl_Position = vec4(groundUv(aSnow.x, -position.z) * 2. - 1., 0., 1.); }`;
const BAKE_FRAG = /* glsl */ `
varying vec3 vP; varying vec3 vN;
uniform highp sampler2D uShadeMap, uReliefMap; uniform mat4 uShadeMat; uniform vec2 uShadeSpan; uniform float uShadeDepth; uniform mat3 uLightView;
float bake(highp sampler2D map, vec3 c, vec2 plane, float bias) {
  float sum = 0., near = 0., s = 0.;
  // la tolérance suit la taille réelle des pixels de la carte : sans ça, une neige rasée par le soleil s'ombre par plaques
  bias += dot(abs(plane), uShadeSpan / vec2(textureSize(map, 0))) * .8;
  for (int i = 0; i < 28; i++) {
    float f = (float(i) + .5) / 28., t = float(i) * 2.39996;
    vec2 o = vec2(cos(t), sin(t)) * sqrt(f) * 2.4;
    float gap = (c.z - texture2D(map, c.xy + o / uShadeSpan).r) * uShadeDepth + dot(plane, o);
    if (gap > bias) { sum += gap; near += 1.; }
  }
  if (near <= 0.) return 1.;
  // plus l'obstacle est loin, plus le bord de l'ombre est flou
  float pen = clamp(sum / near * .03, .16, 2.4);
  for (int i = 0; i < 56; i++) {
    float f = (float(i) + .5) / 56., t = float(i) * 2.39996 + 1.3;
    vec2 o = vec2(cos(t), sin(t)) * sqrt(f) * pen;
    float gap = (c.z - texture2D(map, c.xy + o / uShadeSpan).r) * uShadeDepth + dot(plane, o);
    s += gap > bias ? 0. : 1.;
  }
  return s / 56.;
}
void main() {
  vec3 c = (uShadeMat * vec4(vP, 1.)).xyz, n = normalize(uLightView * vN);
  // le sol est incliné par rapport au soleil : la profondeur attendue suit son plan, sinon il s'ombre lui-même
  vec2 plane = n.xy / max(n.z, .03);
  // rouge : tout le décor. vert : le relief seul, pour les cascades
  gl_FragColor = vec4(bake(uShadeMap, c, plane, .3), bake(uReliefMap, c, plane, .7), 0., 1.);
}`;

/** Déplie la piste dans une texture et y range la part de soleil reçue par chaque point de neige. */
export async function bakeGround(renderer: WebGLRenderer, { geometry, ranges }: { geometry: BufferGeometry; ranges: ReadonlyArray<readonly [number, number]> }, view: Matrix3, long: number, aniso: number, breath: () => Promise<void>) {
  const rt = new WebGLRenderTarget(long / 8, long, { format: RGFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  rt.texture.anisotropy = Math.max(2, aniso / 4);
  made.push(rt);
  const mat = new ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, side: DoubleSide, depthTest: false, depthWrite: false, uniforms: { ...air, uLightView: { value: view } } });
  const cam = new Ortho(), auto = renderer.autoClear;
  const m = new Mesh(geometry, mat);
  m.frustumCulled = false;
  for (let i = 0; i < ranges.length; i++) {
    geometry.setDrawRange(...ranges[i]);
    renderer.autoClear = i === 0;
    // les mipmaps ne servent qu'une fois la texture complète
    rt.texture.generateMipmaps = i === ranges.length - 1;
    renderer.setRenderTarget(rt);
    renderer.render(m, cam);
    renderer.setRenderTarget(null);
    if (i % 10 === 9) await breath();
  }
  mat.dispose();
  renderer.autoClear = auto;
  air.uGround.value = rt.texture;
}
