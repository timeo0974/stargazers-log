import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { clamp } from '../course/maths.ts';
import type { SkierSim } from '../physics/skier.ts';
import { weathered } from './atmosphere.ts';

const MAX = 3400, STEP = 0.42;

/**
 * Traces de skis : deux rubans posés sur la neige, qui restent jusqu'à la fin du run.
 * Le profil en creux (fond lisse, parois, bourrelets) est dessiné dans le shader.
 */
export class Tracks {
  readonly mesh: Mesh;
  private readonly pos: BufferAttribute;
  private readonly nor: BufferAttribute;
  private readonly cut: BufferAttribute;
  private readonly index: BufferAttribute;
  private readonly last = new Vector3();
  private readonly nn = new Vector3();
  private n = 0;
  private quads = 0;
  private joined = false;

  constructor() {
    const g = new BufferGeometry(), dyn = (a: BufferAttribute) => { a.setUsage(DynamicDrawUsage); return a; };
    this.pos = dyn(new BufferAttribute(new Float32Array(MAX * 4 * 3), 3));
    this.nor = dyn(new BufferAttribute(new Float32Array(MAX * 4 * 3), 3));
    this.cut = dyn(new BufferAttribute(new Float32Array(MAX * 4 * 4), 4));
    this.index = dyn(new BufferAttribute(new Uint32Array(MAX * 12), 1));
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('aCut', this.cut);
    g.setIndex(this.index);
    g.setDrawRange(0, 0);
    const m = weathered(new MeshStandardMaterial({ color: new Color(0.8, 0.83, 0.9), roughness: 0.6, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), {
      // aCut : position en travers (-1 … 1), profondeur, direction de travers
      vertPars: 'attribute vec4 aCut; varying vec4 vCut;', vertMain: 'vCut = aCut;', fragPars: /* glsl */ `
        varying vec4 vCut;
        uniform float uPom, uDeep;
        float cutAt(float x) { float a = abs(x); return -(1. - smoothstep(.5, .74, a)) + .22 * smoothstep(.72, .85, a) * (1. - smoothstep(.87, 1., a)); }`,
      color: /* glsl */ `
        // relief en parallaxe : le regard descend jusqu'au fond de la trace, profond de quelques centimètres
        float wide = max(length(vCut.zw), .01);
        vec2 across = vCut.zw / wide;
        float cx = vCut.x;
        if (uPom > 0.) {
          vec3 gn = normalize((vec4(normalize(vNormal), 0.) * viewMatrix).xyz), v = normalize(cameraPosition - vWPos);
          float slide = -dot(v.xz, across) / max(dot(v, gn), .12) * min(.045, wide * .4) * vCut.y / wide * uDeep;
          float d = 0.;
          for (int i = 0; i < 10; i++) { if (d >= -cutAt(cx)) break; d += .1; cx = clamp(vCut.x + slide * d, -1., 1.); }
        }
        float av = abs(cx), px = max(fwidth(vCut.x), .001);
        float floorIn = 1. - smoothstep(.5, .72, av), wall = smoothstep(.42, .6, av) * (1. - smoothstep(.66, .8, av));
        diffuseColor.rgb *= mix(1.04, .8, floorIn) - wall * .22;
        diffuseColor.a *= (1. - smoothstep(1. - max(.16, px), 1., abs(vCut.x))) * vCut.y;`,
      normal: /* glsl */ `
        {
          float lip = smoothstep(.74, .86, av) * (1. - smoothstep(.88, 1., av));
          float tilt = sign(cx) * (-wall * 1.5 + lip * .5) * vCut.y;
          vec3 w = normalize((vec4(normal, 0.) * viewMatrix).xyz + vec3(across.x, 0., across.y) * tilt);
          normal = normalize((viewMatrix * vec4(w, 0.)).xyz);
        }`,
      shade: 0.5, taps: 6,
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  reset() { this.n = this.quads = 0; this.joined = false; this.mesh.geometry.setDrawRange(0, 0); }

  /** Le skieur a été posé ailleurs : la trace ne relie pas les deux endroits. Presque pleine, elle repart de zéro. */
  lift() { this.joined = false; if (this.n > MAX * 0.75) this.reset(); }

  /** Appelé à chaque pas physique. */
  step(k: SkierSim) {
    // à terre, un corps qui rebondit ne creuse rien
    if (!k.grounded || (k.fall >= 0 && k.rise === 0 && k.pos.y > k.course.height(k.pos.x, k.pos.z) + 0.3)) { this.joined = false; return; }
    if (k.speed < 0.4 || this.n >= MAX) return;
    if (this.joined && this.last.distanceToSquared(k.pos) < STEP * STEP) return;
    const course = Math.atan2(k.vel.x, -k.vel.z), rx = Math.cos(course), rz = Math.sin(course), { nn } = this, { height, normalAt } = k.course;
    // à terre, c'est le corps couché qui creuse : deux larges sillons qui se touchent
    const down = k.fall >= 0 && k.rise === 0;
    const slide = down ? 0.8 : Math.abs(Math.sin(k.slip)), edge = Math.abs(k.lean), base = this.n * 4;
    for (let s = 0; s < 2; s++) {
      const side = s ? 1 : -1, off = side * (down ? 0.45 : 0.2 * Math.cos(k.slip) + 0.02);
      // le ski extérieur porte le virage : sa trace est plus profonde
      const outer = side * k.lean < 0 ? 1 : 0.75;
      const width = 0.075 + 0.02 * edge + 0.75 * slide, bite = clamp((0.62 + edge * 0.5 + slide * 0.3) * outer, 0, 1);
      for (let e = 0; e < 2; e++) {
        const v = e ? 1 : -1, x = k.pos.x + rx * (off + v * width), z = k.pos.z + rz * (off + v * width), i = base + s * 2 + e;
        normalAt(x, z, nn);
        this.pos.setXYZ(i, x, height(x, z) + 0.01, z);
        this.nor.setXYZ(i, nn.x, nn.y, nn.z);
        this.cut.setXYZW(i, v, bite, rx * width, rz * width);
      }
    }
    if (this.joined) {
      let q = this.quads * 6;
      for (let a = 0; a < 4; a += 2) {
        const p = base - 4 + a, c = base + a;
        this.index.setXYZ(q, p, p + 1, c); this.index.setXYZ(q + 3, p + 1, c + 1, c); q += 6;
        this.quads++;
      }
      this.index.addUpdateRange((this.quads - 2) * 6, 12);
      this.index.needsUpdate = true;
      this.mesh.geometry.setDrawRange(0, this.quads * 6);
    }
    this.pos.addUpdateRange(base * 3, 12); this.nor.addUpdateRange(base * 3, 12); this.cut.addUpdateRange(base * 4, 16);
    this.pos.needsUpdate = this.nor.needsUpdate = this.cut.needsUpdate = true;
    this.joined = true;
    this.last.copy(k.pos);
    this.n++;
  }
}
