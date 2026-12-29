import { DepthTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera as Ortho, RedFormat, ShaderMaterial, UnsignedByteType, Matrix3, Matrix4, MeshDepthMaterial, OrthographicCamera, UnsignedIntType, Vector3, WebGLRenderTarget, DoubleSide, NearestFilter, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { air, GROUND_UV } from './atmosphere.ts';
import { baseHeight, S_MAX, S_MIN } from '../course/course.ts';

export const SHADE_LAYER = 3;
/** Marque un objet fixe comme projetant une ombre dans la carte précalculée. */
export const castsShade = <T extends Object3D>(o: T) => { o.layers.enable(SHADE_LAYER); return o; };

/**
 * Une seule carte de profondeur, vue du soleil, pour toute la piste. Elle est rendue une fois par ambiance.
 * La caméra est alignée sur la piste : 1,4 km tient dans une texture longue et étroite.
 */
export function bakeShade(renderer: WebGLRenderer, scene: Scene, light: Vector3, long: number) {
  const s0 = S_MIN, s1 = S_MAX - 60, half = 78;
  const a = new Vector3(0, baseHeight(s0), -s0), b = new Vector3(0, baseHeight(s1), -s1);
  const mid = a.clone().add(b).multiplyScalar(0.5), axis = b.clone().sub(a);
  const len = axis.length();
  axis.normalize();
  const across = Math.sqrt(1 - axis.dot(light) ** 2);
  const cam = new OrthographicCamera(-half, half, (len * across) / 2 + 20, -(len * across) / 2 - 20, 1, 2400);
  cam.up.copy(axis);
  cam.position.copy(mid).addScaledVector(light, 1200);
  cam.lookAt(mid);
  cam.layers.set(SHADE_LAYER);
  cam.updateMatrixWorld();
  const w = long / 8;
  const depth = new DepthTexture(w, long, renderer.capabilities.isWebGL2 ? FloatType : UnsignedIntType);
  depth.minFilter = depth.magFilter = NearestFilter;
  const rt = new WebGLRenderTarget(w, long, { depthTexture: depth });
  const was = scene.overrideMaterial;
  scene.overrideMaterial = new MeshDepthMaterial({ side: DoubleSide });
  const shadow = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.setRenderTarget(null);
  renderer.shadowMap.enabled = shadow;
  scene.overrideMaterial = was;
  air.uShadeMap.value = depth;
  air.uShadeSpan.value.set(half * 2, len * across + 40);
  air.uShadeDepth.value = 2399;
  air.uShadeMat.value.copy(new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1))
    .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  return { rt, view: new Matrix3().setFromMatrix4(cam.matrixWorldInverse) };
}

const BAKE_VERT = /* glsl */ `
attribute vec2 aSnow; varying vec3 vP; varying vec3 vN;
${GROUND_UV}
void main() { vP = position; vN = normal; gl_Position = vec4(groundUv(aSnow.x, -position.z) * 2. - 1., 0., 1.); }`;
const BAKE_FRAG = /* glsl */ `
varying vec3 vP; varying vec3 vN;
uniform highp sampler2D uShadeMap; uniform mat4 uShadeMat; uniform vec2 uShadeSpan; uniform float uShadeDepth; uniform mat3 uLightView;
void main() {
  vec3 c = (uShadeMat * vec4(vP, 1.)).xyz, n = normalize(uLightView * vN);
  // le sol est incliné par rapport au soleil : la profondeur attendue suit son plan, sinon il s'ombre lui-même
  vec2 plane = n.z > .02 ? clamp(n.xy / n.z, -7., 7.) : vec2(0.);
  float bias = .55, sum = 0., near = 0., s = 0.;
  for (int i = 0; i < 28; i++) {
    float f = (float(i) + .5) / 28., t = float(i) * 2.39996;
    vec2 o = vec2(cos(t), sin(t)) * sqrt(f) * 2.4;
    float gap = (c.z - texture2D(uShadeMap, c.xy + o / uShadeSpan).r) * uShadeDepth + dot(plane, o);
    if (gap > bias) { sum += gap; near += 1.; }
  }
  if (near > 0.) {
    // plus l'obstacle est loin, plus le bord de l'ombre est flou
    float pen = clamp(sum / near * .03, .16, 2.4);
    for (int i = 0; i < 56; i++) {
      float f = (float(i) + .5) / 56., t = float(i) * 2.39996 + 1.3;
      vec2 o = vec2(cos(t), sin(t)) * sqrt(f) * pen;
      float gap = (c.z - texture2D(uShadeMap, c.xy + o / uShadeSpan).r) * uShadeDepth + dot(plane, o);
      s += gap > bias ? 0. : 1.;
    }
    s /= 56.;
  } else s = 1.;
  gl_FragColor = vec4(s, 0., 0., 1.);
}`;

/** Déplie la piste dans une texture et y range la part de soleil reçue par chaque point de neige. */
export async function bakeGround(renderer: WebGLRenderer, terrain: Object3D, view: Matrix3, long: number, aniso: number, breath: () => Promise<void>) {
  const rt = new WebGLRenderTarget(long / 8, long, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  rt.texture.anisotropy = aniso;
  const mat = new ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, side: DoubleSide, depthTest: false, depthWrite: false, uniforms: { ...air, uLightView: { value: view } } });
  const cam = new Ortho(), auto = renderer.autoClear;
  const chunks = terrain.children.filter((o): o is Mesh => o instanceof Mesh);
  for (let i = 0; i < chunks.length; i++) {
    const m = new Mesh(chunks[i].geometry, mat);
    m.frustumCulled = false;
    renderer.autoClear = i === 0;
    // les mipmaps ne servent qu'une fois la texture complète
    rt.texture.generateMipmaps = i === chunks.length - 1;
    renderer.setRenderTarget(rt);
    renderer.render(m, cam);
    renderer.setRenderTarget(null);
    if (i % 6 === 5) await breath();
  }
  renderer.autoClear = auto;
  air.uGround.value = rt.texture;
}
