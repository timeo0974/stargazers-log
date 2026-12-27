// Modèles GLB et atlas de couleurs embarqués. Les décors fixes sont fusionnés par atlas pour limiter les appels d'affichage.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { matiere } from './matieres.js';
import { clone as cloneSquelette } from 'three/examples/jsm/utils/SkeletonUtils.js';
const octets = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function degonfler(b64) { const f = new Blob([octets(b64)]).stream().pipeThrough(new DecompressionStream('gzip')); return new Uint8Array(await new Response(f).arrayBuffer()); }
export const Modeles = {
  brut: new Map(), pret: new Map(), matieres: {}, textures: {}, clips: {},
  async charger(paquet, avance) {
    const tout = await degonfler(paquet.modeles), noms = paquet.index; for (const [n, o, l] of noms) this.brut.set(n, tout.buffer.slice(tout.byteOffset + o, tout.byteOffset + o + l));
    await Promise.all(Object.entries(paquet.textures).map(async ([n, b]) => { const im = new Image(); im.src = 'data:image/webp;base64,' + b; await im.decode(); const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; this.textures[n] = t; }));
    for (const n of ['dungeon', 'hexagon', 'forest', 'resources', 'weapons']) this.matieres[n] = matiere({ genre: 'atlas' }, { map: this.textures[n] });
    this.lecteur = new GLTFLoader(); let k = 0;
    for (const [n] of noms) { const g = await this.lecteur.parseAsync(this.brut.get(n), ''); this.pret.set(n, g); if (n.startsWith('anims/')) for (const c of g.animations) this.clips[c.name] = c; if (++k % 12 === 0) { avance?.(k / noms.length); await new Promise(r => setTimeout(r)); } }
    this.brut.clear();
  },
  scene(n) { const g = this.pret.get(n); if (!g) throw new Error('Modèle absent : ' + n); return g.scene; },
  // Objet mobile isolé (porte, couvercle, objet à ramasser)
  objet(n) { const o = this.scene(n).clone(), m = this.matieres[n.split('/')[0]]; o.traverse(q => { if (q.isMesh) { q.material = m; q.castShadow = q.receiveShadow = true; } }); return o; },
  personnage(n, texture) { const o = cloneSquelette(this.scene('adventurers/' + n)), m = matiere({ genre: 'perso' }, { map: this.textures[texture] }); o.traverse(q => { if (q.isMesh) { q.material = m; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; } }); return o; },
  // Géométries en mètres, une par maillage, sans quantification
  pieces(n) {
    const c = (this.cache ||= new Map()); if (c.has(n)) return c.get(n); const l = [], s = this.scene(n); s.updateMatrixWorld(true);
    s.traverse(q => { if (!q.isMesh) return; const g = q.geometry, p = g.attributes.position, no = g.attributes.normal, uv = g.attributes.uv, N = new THREE.Matrix3().getNormalMatrix(q.matrixWorld), v = new THREE.Vector3(), P = new Float32Array(p.count * 3), No = new Float32Array(p.count * 3), U = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(no, i).applyMatrix3(N).normalize().toArray(No, i * 3); U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); }
      const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(No, 3)); r.setAttribute('uv', new THREE.BufferAttribute(U, 2)); r.setIndex(g.index ? [...g.index.array] : [...Array(p.count).keys()]); r.computeBoundingBox(); r.nom = q.name; l.push(r); });
    c.set(n, l); return l;
  },
  boite(n) { const b = new THREE.Box3(); for (const g of this.pieces(n)) b.union(g.boundingBox); return b; },
};
// Recueil de décors fixes : poser(...) puis fondre(scene)
export class Decor {
  constructor() { this.lots = new Map(); }
  poser(n, matrice, zone = '') {
    const k = n.split('/')[0] + '|' + zone; let l = this.lots.get(k); if (!l) this.lots.set(k, l = { p: [], n: [], u: [], i: [], k: 0 }); const N = new THREE.Matrix3().getNormalMatrix(matrice), v = new THREE.Vector3();
    for (const g of Modeles.pieces(n)) { const { position: p, normal: no, uv } = g.attributes; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(matrice); l.p.push(v.x, v.y, v.z); v.fromBufferAttribute(no, i).applyMatrix3(N).normalize(); l.n.push(v.x, v.y, v.z); l.u.push(uv.getX(i), uv.getY(i)); } for (const i of g.index.array) l.i.push(i + l.k); l.k += p.count; }
  }
  fondre(scene) {
    const r = []; for (const [k, l] of this.lots) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(l.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(l.u, 2)); g.setIndex(l.i); g.computeBoundingSphere(); const m = new THREE.Mesh(g, Modeles.matieres[k.split('|')[0]]); m.castShadow = m.receiveShadow = true; m.name = 'decor ' + k; scene.add(m); r.push(m); }
    this.lots.clear(); return r;
  }
}
