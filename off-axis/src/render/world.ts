import { Group, Mesh, ShaderMaterial, type Material, type MeshStandardMaterial, type Scene, type Texture, type WebGLRenderer } from 'three';
import type { Course } from '../course/course.ts';
import { air, type Atmosphere } from './atmosphere.ts';
import { Fires } from './fire.ts';
import { Pond } from './pond.ts';
import { ParkSet } from './park.ts';
import { buildRails } from './rails.ts';
import { buildFinish, buildMountains, buildNets, buildStart } from './scenery.ts';
import { bakeGround, bakeShade } from './shade.ts';
import { buildTerrain, OLD, POWDER } from './terrain.ts';
import { Forest } from './trees.ts';

export interface WorldOptions { trees: number; near: number; shade: number; aniso: number }

/** Tout ce qui se voit et n'appartient qu'à une piste : neige, forêt, filets, décor, ombres précalculées. */
export class World {
  readonly course: Course;
  readonly group = new Group();
  readonly fires: Fires;
  readonly pond: Pond | null;
  readonly forest: Forest;
  readonly park: ParkSet | null;
  private readonly scene: Scene;

  private constructor(scene: Scene, course: Course, parts: { fires: Fires; pond: Pond | null; forest: Forest; park: ParkSet | null }) {
    this.scene = scene; this.course = course; this.fires = parts.fires; this.pond = parts.pond; this.forest = parts.forest; this.park = parts.park;
  }

  /** Construit la montagne par étapes, pour que l'écran réponde pendant ce temps. */
  static async build(renderer: WebGLRenderer, scene: Scene, sky: Atmosphere, course: Course, o: WorldOptions, breath: () => Promise<void>) {
    air.uSpan.value.set(course.sMin, course.sMax - course.sMin);
    const terrain = buildTerrain(course, o.aniso);
    await breath();
    const mountains = buildMountains(course);
    await breath();
    const forest = new Forest(course, o.trees, o.near, o.aniso);
    await breath();
    const park = course.id === 'snowpark' ? new ParkSet(course) : null;
    const w = new World(scene, course, { fires: new Fires(course), pond: course.pond ? new Pond(course, course.pond, POWDER) : null, forest, park });
    w.group.add(terrain, mountains, forest.group, park?.group ?? buildNets(course, o.aniso), buildStart(course), buildFinish(course), buildRails(course), w.fires.group);
    if (w.pond) w.group.add(w.pond.mesh);
    scene.add(w.group);
    await breath();
    forest.showAllFar();
    const { view } = bakeShade(renderer, scene, course, sky.mood.light, o.shade);
    await bakeGround(renderer, terrain, view, o.shade, o.aniso, breath);
    return w;
  }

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
