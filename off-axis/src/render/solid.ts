import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Color } from 'three';
import { weathered } from './atmosphere.ts';
import { CAST_LAYER } from './cascades.ts';
import { MIRROR_LAYER } from './mirror.ts';
import { SHADE_LAYER } from './shade.ts';

export interface Look { color: Color; rough: number; metal?: number; /** lumière propre, en part de la couleur */ glow?: number }
interface Piece { geometry: BufferGeometry; look: Look; s: number; reach: number; casts: boolean; mirrored: boolean }

/** Réunit des formes, chacune avec sa couleur et sa brillance écrites dans les sommets. `base` : premier sommet de chacune. */
export function inked(list: ReadonlyArray<{ geometry: BufferGeometry; look: Look }>) {
  const nv = list.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0), pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), ink = new Uint8Array(nv * 4), shine = new Uint8Array(nv * 4), base: number[] = [];
  const byte = (x: number) => Math.round(Math.min(1, x) * 255);
  let v = 0;
  for (const { geometry: g, look: k } of list) {
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    base.push(v);
    pos.set(P.array as Float32Array, v * 3);
    for (let i = 0; i < P.count; i++, v++) {
      nor.set([N.getX(i) * 127, N.getY(i) * 127, N.getZ(i) * 127, 0], v * 4);
      // racine carrée : les teintes sombres gardent leurs nuances sur 8 bits
      ink.set([byte(Math.sqrt(k.color.r)), byte(Math.sqrt(k.color.g)), byte(Math.sqrt(k.color.b)), 255], v * 4);
      shine.set([byte(k.rough), byte(k.metal ?? 0), byte((k.glow ?? 0) / 2), 0], v * 4);
    }
  }
  return { base, attributes: { position: new BufferAttribute(pos, 3), normal: new BufferAttribute(nor, 4, true), aInk: new BufferAttribute(ink, 4, true), aLook: new BufferAttribute(shine, 4, true) } };
}
/** Une seule forme prête à dessiner, avec `inkedMaterial`. */
export function inkedShape(list: ReadonlyArray<{ geometry: BufferGeometry; look: Look }>) {
  const { attributes, base } = inked(list), g = new BufferGeometry(), index: number[] = [];
  for (const [k, v] of Object.entries(attributes)) g.setAttribute(k, v);
  list.forEach((p, i) => { const idx = p.geometry.index!; for (let k = 0; k < idx.count; k++) index.push(base[i] + idx.getX(k)); p.geometry.dispose(); });
  g.setIndex(index);
  return g;
}
export const inkedMaterial = () => weathered(new MeshStandardMaterial(), {
  shade: 0.3, taps: 2, vertPars: 'attribute vec4 aInk; attribute vec4 aLook; varying vec3 vInk; varying vec3 vLook;', vertMain: 'vInk = aInk.rgb * aInk.rgb; vLook = aLook.rgb;', fragPars: 'varying vec3 vInk; varying vec3 vLook;',
  color: 'diffuseColor.rgb = vInk;', normal: 'roughnessFactor = vLook.x; metalnessFactor = vLook.y;', after: 'outgoingLight += vInk * vLook.z * 2.;',
});

/**
 * Tout le mobilier fixe d'une piste dans un seul maillage : cabane, poteaux, mâts, pylônes, braseros, pieds de rail…
 * La couleur et la brillance sont écrites dans les sommets : une seule matière, un seul appel, quel que soit le nombre d'objets.
 * Les pièces sont rangées le long de la piste, donc « ce qui est devant moi » est une tranche du maillage.
 */
export class Solids {
  readonly group = new Group();
  private readonly pieces: Piece[] = [];
  private readonly lists: Array<{ mesh: Mesh; from: Float32Array; start: Uint32Array; reach: number }> = [];

  /** @param at positions où répéter la forme. Sans elle, la forme est déjà à sa place. */
  add(geometry: BufferGeometry, look: Look, o: { at?: readonly Matrix4[]; casts?: boolean; mirrored?: boolean } = {}) {
    for (const m of o.at ?? [null]) {
      const g = m ? geometry.clone().applyMatrix4(m) : geometry;
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      this.pieces.push({ geometry: g, look, s: -(min.z + max.z) / 2, reach: (max.z - min.z) / 2, casts: o.casts ?? true, mirrored: o.mirrored ?? false });
    }
    if (o.at) geometry.dispose();
  }

  build() {
    this.pieces.sort((a, b) => a.s - b.s);
    const { attributes, base } = inked(this.pieces), mat = inkedMaterial(), index: number[] = [];
    for (const [layers, keep] of [[[0], () => true], [[CAST_LAYER, SHADE_LAYER], (p: Piece) => p.casts], [[CAST_LAYER + 1], (p: Piece) => p.casts], [[CAST_LAYER + 2], (p: Piece) => p.casts], [[MIRROR_LAYER], (p: Piece) => p.mirrored]] as Array<[number[], (p: Piece) => boolean]>) {
      const from: number[] = [], start: number[] = [];
      let reach = 0;
      this.pieces.forEach((p, i) => {
        if (!keep(p)) return;
        from.push(p.s); start.push(index.length); reach = Math.max(reach, p.reach);
        const idx = p.geometry.index;
        if (idx) for (let k = 0; k < idx.count; k++) index.push(base[i] + idx.getX(k)); else for (let k = 0; k < p.geometry.getAttribute('position').count; k++) index.push(base[i] + k);
      });
      start.push(index.length);
      const g = new BufferGeometry(), m = new Mesh(g, mat);
      for (const [k, v] of Object.entries(attributes)) g.setAttribute(k, v);
      m.frustumCulled = false; m.matrixAutoUpdate = false; m.layers.disableAll();
      for (const l of layers) m.layers.enable(l);
      this.group.add(m);
      this.lists.push({ mesh: m, from: Float32Array.from(from), start: Uint32Array.from(start), reach });
    }
    const all = new BufferAttribute(Uint32Array.from(index), 1);
    for (const l of this.lists) l.mesh.geometry.setIndex(all);
    for (const p of this.pieces.splice(0)) p.geometry.dispose();
    this.whole();
    return this;
  }

  /** @param list 0 = image, 1 à 3 = cascades d'ombre, 4 = reflets */
  private show(list: number, a: number, b: number) {
    const { mesh, from, start, reach } = this.lists[list], n = from.length;
    let i = 0, j = n;
    // recherche par moitié : premier morceau dans la tranche, puis premier après
    for (let hi = n; i < hi; ) { const m = (i + hi) >> 1; if (from[m] < a - reach) i = m + 1; else hi = m; }
    for (let lo = i; lo < j; ) { const m = (lo + j) >> 1; if (from[m] <= b + reach) lo = m + 1; else j = m; }
    mesh.visible = j > i;
    if (j > i) mesh.geometry.setDrawRange(start[i], start[j] - start[i]);
  }
  whole() { for (let l = 0; l < this.lists.length; l++) this.show(l, -1e4, 1e5); }
  /** @param cam position de la caméra le long de la piste ; `down` : regard vers le bas de la piste (1), vers le haut (-1) ou de côté */
  aim(cam: number, down: number, skier: number, far: number) {
    this.show(0, down > 0.7 ? cam - 6 : cam - far, down < -0.7 ? cam + 6 : cam + far);
    this.show(4, skier - 25, skier + 45);
  }
  cast(level: number, at: Vector3, half: number) { this.show(level + 1, -at.z - half * 1.3 - 30, -at.z + half * 1.3 + 30); }
}
