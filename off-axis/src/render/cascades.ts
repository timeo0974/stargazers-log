import { Color, DepthTexture, DoubleSide, FloatType, LessEqualCompare, LinearFilter, Matrix4, MeshDepthMaterial, OrthographicCamera, Vector3, WebGLRenderTarget, type Object3D, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { air } from './atmosphere.ts';

export const CAST_LAYER = 5;
/** Marque un objet (et ses enfants) comme projetant une ombre dans les cascades. */
export const castsNear = <T extends Object3D>(o: T) => { o.traverse((k) => k.layers.enable(CAST_LAYER)); return o; };

/** Demi-largeur couverte, avance du centre devant la caméra, en mètres. La première ne quitte jamais le skieur. */
const SPLITS = [{ half: 3.6, ahead: -1 }, { half: 19, ahead: 13 }, { half: 68, ahead: 52 }] as const;
const BACK = 150, DEEP = 330;

/**
 * Ombres en cascade : trois cartes de plus en plus larges, rangées côte à côte dans une seule texture.
 * Le skieur a la sienne, très fine ; les arbres proches et la cabane la deuxième ; la troisième rejoint l'ombre précalculée.
 * Chaque carte avance par pixels entiers : les bords d'ombre ne grouillent pas quand la caméra bouge.
 */
export class Cascades {
  private rt: WebGLRenderTarget | null = null;
  private size = 0;
  private count: number = SPLITS.length;
  private frame = 0;
  private readonly cams = SPLITS.map(() => new OrthographicCamera());
  private readonly mat = new MeshDepthMaterial({ side: DoubleSide });
  private readonly bias = new Matrix4();
  private readonly c = new Vector3(); private readonly f = new Vector3(); private readonly clear = new Color();

  setup(size: number, count: number) {
    this.count = count;
    air.uCascN.value = count;
    if (size === this.size) return;
    this.rt?.depthTexture?.dispose(); this.rt?.dispose();
    const w = size * SPLITS.length, depth = new DepthTexture(w, size, FloatType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.rt = new WebGLRenderTarget(w, size, { depthTexture: depth });
    this.rt.scissorTest = true;
    this.size = size;
    this.frame = 0;
    air.uCasc.value = depth;
    air.uCascTexel.value.set(...(SPLITS.map((s) => (s.half * 2) / size) as [number, number, number]));
  }

  /** @param all redessine tout, au lieu d'alterner les deux grandes cascades */
  update(renderer: WebGLRenderer, scene: Scene, light: Vector3, skier: Vector3, cam: PerspectiveCamera, all = false) {
    const { rt, size } = this;
    if (!rt) return;
    const was = scene.overrideMaterial, auto = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    scene.overrideMaterial = this.mat;
    renderer.autoClear = false;
    cam.getWorldDirection(this.f);
    const first = this.frame++ === 0;
    for (let i = 0; i < this.count; i++) {
      if (i > 0 && !first && !all && this.frame % 2 !== i % 2) continue;
      const { half, ahead } = SPLITS[i], o = this.cams[i];
      if (ahead < 0) this.c.copy(skier).setY(skier.y + 0.6); else this.c.copy(cam.position).addScaledVector(this.f, ahead);
      o.left = o.bottom = -half; o.right = o.top = half; o.near = 1; o.far = DEEP;
      o.up.set(0, 1, 0);
      o.position.copy(this.c).addScaledVector(light, BACK);
      o.lookAt(this.c);
      o.updateMatrixWorld();
      // recalage sur la grille de pixels, dans le repère de la lumière
      const px = (half * 2) / size, l = this.c.set(0, 0, 0).applyMatrix4(o.matrixWorldInverse);
      const dx = l.x - Math.round(l.x / px) * px, dy = l.y - Math.round(l.y / px) * px;
      o.position.addScaledVector(this.c.setFromMatrixColumn(o.matrixWorld, 0), dx).addScaledVector(this.c.setFromMatrixColumn(o.matrixWorld, 1), dy);
      o.updateProjectionMatrix(); o.updateMatrixWorld();
      o.layers.set(CAST_LAYER);
      rt.viewport.set(i * size, 0, size, size); rt.scissor.set(i * size, 0, size, size);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, o);
      air.uCascMat.value[i].copy(this.bias.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)).multiply(o.projectionMatrix).multiply(o.matrixWorldInverse);
    }
    renderer.setRenderTarget(null);
    renderer.autoClear = auto;
    renderer.setClearColor(this.clear, alpha);
    scene.overrideMaterial = was;
  }
}
