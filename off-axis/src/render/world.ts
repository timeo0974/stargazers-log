import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Mesh, ShaderMaterial, type Material, type MeshStandardMaterial, type Object3D, type OrthographicCamera, type PerspectiveCamera, type Scene, type Texture, type Vector3, type WebGLRenderer } from 'three';
import type { Course } from '../course/course.ts';
import { air, type Atmosphere } from './atmosphere.ts';
import { Fires } from './fire.ts';
import { Pond } from './pond.ts';
import { ParkSet } from './park.ts';
import { buildRails, type Rails } from './rails.ts';
import { aimMountains, buildFinish, buildMountains, buildNets, buildStart } from './scenery.ts';
import { bakeGround, bakeShade } from './shade.ts';
import type { Now } from './quality.ts';
import { Solids } from './solid.ts';
import { OLD, POWDER, snowMaterial, Terrain } from './terrain.ts';
import { Forest } from './trees.ts';

/** `cards` : hauteur, en pixels, de l'image d'un arbre lointain */
export interface WorldOptions { trees: number; cards: number; shade: number; aniso: number; rock: number }

/** Tout ce qui se voit et n'appartient qu'à une piste : neige, forêt, filets, décor, ombres précalculées. */
export class World {
  readonly course: Course;
  readonly group = new Group();
  readonly fires: Fires;
  readonly pond: Pond | null;
  readonly forest: Forest;
  readonly park: ParkSet | null;
  private readonly scene: Scene;
  private readonly terrain: Terrain;
  private readonly solids: Solids;
  private readonly rails: Rails | null;
  private readonly mountains: Group;

  private constructor(scene: Scene, course: Course, parts: { fires: Fires; pond: Pond | null; forest: Forest; park: ParkSet | null; terrain: Terrain; solids: Solids; mountains: Group; rails: Rails | null }) {
    this.terrain = parts.terrain; this.solids = parts.solids; this.rails = parts.rails; this.mountains = parts.mountains;
    this.scene = scene; this.course = course; this.fires = parts.fires; this.pond = parts.pond; this.forest = parts.forest; this.park = parts.park;
  }

  /** Construit la montagne par étapes, pour que l'écran réponde pendant ce temps. */
  static async build(renderer: WebGLRenderer, scene: Scene, sky: Atmosphere, course: Course, o: WorldOptions, breath: () => Promise<void>, prepare: (fires: Fires) => void) {
    air.uSpan.value.set(course.sMin, course.sMax - course.sMin);
    const powder = snowMaterial(course, o.aniso);
    await breath();
    const mountains = buildMountains(course, renderer, o.rock);
    await breath();
    const forest = new Forest(renderer, course, o.trees, o.aniso, o.cards);
    await breath();
    // tout ce qui est fixe et mat finit dans un seul maillage
    const solids = new Solids(), park = course.id === 'snowpark' ? new ParkSet(course, solids) : null, nets = park ? null : buildNets(course, o.aniso, solids), rails = buildRails(course, solids), fires = new Fires(course, solids);
    buildStart(course, solids); buildFinish(course, solids); solids.build();
    const pond = course.pond ? new Pond(course, course.pond, POWDER) : null;
    // la neige est longue à construire : pendant ce temps, la carte graphique compile déjà tous les shaders
    const early = new Group(), patch = new Mesh(new BufferGeometry(), powder);
    patch.geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3)); patch.geometry.setAttribute('normal', new BufferAttribute(new Float32Array(9), 3));
    for (const k of [patch, mountains, forest.group, solids.group, park?.group, nets, rails?.group, fires.group, pond?.mesh]) if (k) early.add(k);
    scene.add(early); prepare(fires); scene.remove(early); patch.geometry.dispose();
    await breath();
    const terrain = new Terrain(course, powder), w = new World(scene, course, { fires, pond, forest, park, terrain, solids, mountains, rails });
    const add = (name: string, k: Object3D | null | undefined) => { if (!k) return; k.traverse((c) => { c.userData.cost ??= name; }); w.group.add(k); };
    add('neige de la piste', terrain.group); add('montagnes', mountains); add('forêt', forest.group); add('mobilier fixe', solids.group); add('télésiège', park?.group); add('filets', nets); add('rails', rails?.group); add('flammes', fires.group); add('mare', pond?.mesh);
    scene.add(w.group);
    await breath();
    const trees = forest.shadows();
    w.group.add(trees);
    const { view } = bakeShade(renderer, scene, course, sky.mood.light, o.shade);
    w.group.remove(trees);
    trees.traverse((k) => { if (k instanceof InstancedMesh) k.dispose(); });
    await bakeGround(renderer, terrain.pieces(), view, o.shade, o.aniso, breath);
    // le décor ne bouge pas : inutile de recalculer ses positions à chaque passe
    w.group.updateMatrixWorld(true);
    w.group.traverse((k) => { k.matrixAutoUpdate = false; });
    return w;
  }

  /** À appeler avant chaque image : on ne garde que ce que la caméra voit, au détail qu'elle peut distinguer. */
  focus(cam: PerspectiveCamera, skier: Vector3, l: Now) {
    this.terrain.aim(cam, -skier.z, l.relief);
    this.solids.aim(-cam.position.z, cam.matrixWorld.elements[10], -skier.z, l.props);
    this.rails?.aim(-cam.position.z, cam.matrixWorld.elements[10], -skier.z, l.props);
    aimMountains(this.mountains, cam, l.peaks);
    this.forest.update(cam, l.trees);
  }
  /** Ce qui projette une ombre dans une cascade. */
  readonly cast = (level: number, sun: OrthographicCamera, at: Vector3, half: number) => { this.forest.cast(level, sun, at, half); this.solids.cast(level, at, half); this.rails?.cast(at, half); };

  /** Rend la mémoire de la carte graphique : sur téléphone, deux pistes à la fois ne tiendraient pas. */
  dispose() {
    this.scene.remove(this.group);
    this.pond?.dispose();
    this.forest.dispose();
    OLD.value?.dispose();
    for (const root of [this.group, this.fires.smoke, this.fires.haze])
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as Material[]) {
          (m as MeshStandardMaterial).map?.dispose();
          if (m instanceof ShaderMaterial) (m.uniforms.uNoise?.value as Texture | undefined)?.dispose();
          m.dispose();
        }
      });
  }
}
