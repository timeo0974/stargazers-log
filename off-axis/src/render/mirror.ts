import { CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, WebGLCubeRenderTarget, type Object3D, type PerspectiveCamera, type Scene, type Vector3, type WebGLRenderer } from 'three';
import { air } from './atmosphere.ts';

export const MIRROR_LAYER = 4;
/** Marque un objet comme visible dans les reflets : ciel, neige, montagnes, arbres simplifiés, lumières. */
export const reflects = <T extends Object3D>(o: T) => { o.traverse((k) => k.layers.enable(MIRROR_LAYER)); return o; };

/**
 * Reflets dynamiques : le décor vu depuis le skieur, dans un cube redessiné face après face pendant la descente.
 * Le masque, le casque, les skis et l'eau y lisent ce qui les entoure vraiment.
 */
export class Mirror {
  private readonly rt: WebGLCubeRenderTarget;
  private readonly cube: CubeCamera;
  private face = 0;
  private owed = 6;

  constructor(renderer: WebGLRenderer, size: number) {
    this.rt = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.cube = new CubeCamera(0.4, 9000, this.rt);
    this.cube.coordinateSystem = renderer.coordinateSystem;
    this.cube.updateCoordinateSystem();
    for (const c of this.cube.children) c.layers.set(MIRROR_LAYER);
    air.uMirrorTop.value = Math.log2(size);
  }

  /** après un saut de caméra, le cube entier est à refaire */
  cut() { this.owed = 6; }

  update(renderer: WebGLRenderer, scene: Scene, at: Vector3, faces: number) {
    this.owed = Math.min(6, this.owed + faces);
    if (this.owed < 1) return;
    this.cube.position.copy(at); this.cube.position.y += 1.3;
    this.cube.updateMatrixWorld();
    // le détail de la neige ne se voit pas dans un reflet
    const pom = air.uPom.value, seen = air.uMirror.value;
    air.uPom.value = 0; air.uMirror.value = null;
    for (; this.owed >= 1; this.owed--) {
      renderer.setRenderTarget(this.rt, this.face);
      renderer.clear();
      renderer.render(scene, this.cube.children[this.face] as PerspectiveCamera);
      this.face = (this.face + 1) % 6;
    }
    renderer.setRenderTarget(null);
    air.uPom.value = pom; air.uMirror.value = seen ?? this.rt.texture;
  }
}
