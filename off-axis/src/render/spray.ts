import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial } from 'three';
import { clamp, rng, sat, smooth } from '../course/maths.ts';
import type { SkierSim } from '../physics/skier.ts';
import { air, AIR_FRAG, GROUND_UV } from './atmosphere.ts';
import { inPond } from './pond.ts';

/** Poudreuse arrachée par les carres et soulevée à la réception. */
export class Spray {
  readonly points: Points;
  private readonly max: number;
  private readonly p: Float32Array; private readonly v: Float32Array; private readonly life: Float32Array; private readonly info: Float32Array;
  private readonly span: Float32Array;
  private readonly grow: Float32Array;
  private next = 0;
  private owed = 0;
  private readonly r = rng(99);
  private seen = 0;
  private rail = false;
  readonly uniforms = { ...air, uPix: { value: 1 }, uLit: { value: new Color() }, uDark: { value: new Color() } };

  constructor(max: number) {
    this.max = max;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.span = new Float32Array(max).fill(1); this.grow = new Float32Array(max);
    this.info = new Float32Array(max * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aInfo', new BufferAttribute(this.info, 3).setUsage(DynamicDrawUsage));
    this.points = new Points(g, new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aInfo; varying vec3 vWPos; varying float vA; varying float vSeed; varying float vSun; uniform float uPix; uniform sampler2D uGround;
        ${GROUND_UV}
        void main() {
          // tout près de l'œil, la neige s'efface au lieu de former des boules
          vA = aInfo.x * smoothstep(1.2, 4.2, distance(position, cameraPosition)); vSeed = fract(position.x * 7.3 + position.z * 3.1);
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          vWPos = position;
          // à l'ombre, la poudreuse reste bleue comme la neige d'où elle vient
          vSun = textureLod(uGround, groundUv(aInfo.z, -position.z), 2.).r;
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aInfo.y * projectionMatrix[1][1] * uPix / max(-mv.z, .2), 0., uPix * .34);
          if (aInfo.x <= 0.) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: /* glsl */ `
        ${AIR_FRAG}
        varying float vA; varying float vSeed; varying float vSun; uniform vec3 uLit, uDark;
        void main() {
          vec2 q = gl_PointCoord * 2. - 1.;
          float d = dot(q, q);
          if (d > 1.) discard;
          // bord effiloché, différent pour chaque bouffée
          float w = sin(q.x * 5. + vSeed * 40.) * sin(q.y * 6. - vSeed * 23.) * .5 + sin(q.x * 9. - q.y * 7. + vSeed * 71.) * .25;
          float a = vA * (1. - d) * (1. - d) * (.8 + .35 * w);
          vec3 c = mix(uDark, uLit, clamp(.55 - q.y * .35 - q.x * .3, 0., 1.) * mix(.12, 1., vSun));
          gl_FragColor = vec4(throughAir(c, vWPos), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  reset() { this.life.fill(0); this.info.fill(0); this.seen = 0; this.rail = false; }

  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, span: number, size: number, grow = 0.55) {
    const i = this.next; this.next = (i + 1) % this.max;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = this.span[i] = span;
    this.info[i * 3 + 1] = size; this.grow[i] = grow;
  }

  /** Émission et chute, calculées au pas physique : le résultat ne dépend pas du nombre d'images par seconde. */
  step(k: SkierSim, dt: number) {
    const r = this.r, speed = k.speed, { height, powder } = k.course, soft = powder > 1;
    if (k.grounded && speed > 2) {
      const down = k.fall >= 0 && k.rise === 0 && k.pos.y < height(k.pos.x, k.pos.z) + 0.35, slide = down ? 0.55 : Math.abs(Math.sin(k.slip)), edge = smooth(0.2, 0.95, Math.abs(k.lean));
      const snow = k.skis[0].snow, loose = 1 + 1.6 * snow.powder - 0.75 * snow.ice;
      const force = sat((edge * 0.75 + slide * 1.5) * smooth(4, 26, speed)) * clamp(k.load, 0.3, 2.2) * loose;
      // dans la mare de l'arrivée, l'eau gicle en deux ailes
      const wet = inPond(k.course, k.pos) ? smooth(3, 16, speed) : 0;
      this.owed += (force * 420 * (soft ? 1.5 : 1) + smooth(12, 40, speed) * 26 + wet * 900) * dt;
      const course = Math.atan2(k.vel.x, -k.vel.z), rx = Math.cos(course), rz = Math.sin(course);
      // la gerbe part vers l'extérieur du virage
      const out = -Math.sign(slide > 0.25 ? -k.slip : k.lean || 1);
      while (this.owed > 1) {
        this.owed--;
        // à terre, la neige gicle sur toute la largeur du corps
        const along = (r() - 0.65) * 1.5, foot = down ? (r() - 0.5) * 1.7 : (r() < 0.65 && !wet ? out : r() < 0.5 ? 1 : -1) * 0.18, w = Math.max(force, wet * 0.9) * (0.35 + r() * 0.65);
        const fx = Math.sin(k.yaw), fz = -Math.cos(k.yaw);
        const x = k.pos.x + rx * foot + fx * along, z = k.pos.z + rz * foot + fz * along;
        const push = (wet ? Math.sign(foot) : out) * w * (2.2 + speed * 0.13), carry = 0.35 + 0.3 * r();
        this.emit(x, height(x, z) + 0.03, z,
          k.vel.x * carry + rx * push + (r() - 0.5), k.vel.y * carry + w * (1.1 + speed * 0.055) * (0.4 + r()) + 0.25, k.vel.z * carry + rz * push + (r() - 0.5),
          0.35 + r() * (0.35 + 0.5 * w), wet ? 0.025 + r() * r() * 0.075 : 0.05 + r() * 0.12 + w * 0.16, wet ? 0.05 : 0.55);
      }
    }
    // sortie de rail : un petit jet de givre raclé par les carres
    if (this.rail && !k.ride.rail && k.fall < 0) for (let i = 0; i < 34; i++) {
      const w = r() - 0.5, keep = 0.55 + r() * 0.35;
      this.emit(k.pos.x + w * 1.3, k.pos.y + 0.02, k.pos.z + (r() - 0.5) * 0.4, k.vel.x * keep + w * 3.4, k.vel.y * keep + 0.4 + r() * 1.7, k.vel.z * keep, 0.25 + r() * 0.4, 0.05 + r() * 0.13, 0.5);
    }
    this.rail = k.ride.rail !== null;
    if (soft && k.landings !== this.seen && (k.lastJump?.airTime ?? 0) > 0.22) {
      // neige molle : un nuage à hauteur de corps, qui avance avec le skieur puis reste derrière lui et retombe
      const hit = clamp((k.lastJump?.impact ?? 0) / 6.5, 0.3, 1.15), n = Math.min(this.max * 0.36, 250) * hit;
      for (let i = 0; i < n; i++) {
        // en dôme : large au ras du sol, étroit en haut, avec des bouffées qui partent plus loin que les autres
        const a = r() * 6.283, high = r() ** 1.15, girth = Math.sqrt(1 - 0.88 * high * high) * (0.35 + 1.0 * r() ** 0.8), d = girth * 0.62, keep = 0.8 + r() * 0.2;
        const x = k.pos.x + Math.cos(a) * d, z = k.pos.z + Math.sin(a) * d + 0.25;
        this.emit(x, height(x, z) + 0.12 + high * 0.95 * hit, z, k.vel.x * keep + Math.cos(a) * 2.5 * girth * hit, k.vel.y * 0.6 + (0.5 + 4.1 * high) * hit, k.vel.z * keep + Math.sin(a) * 2 * girth * hit, 0.26 + r() * r() * 0.62, 0.22 + r() * 0.36, 0.9);
      }
    }
    if (k.landings !== this.seen) {
      this.seen = k.landings;
      const hit = sat((k.lastJump?.impact ?? 0) / 13);
      for (let i = 0, n = 60 + 190 * hit; i < n; i++) {
        const a = r() * 6.283, d = 0.25 + r() * 0.5, up = (0.8 + r() * 3.4) * (0.4 + hit), o = (1.2 + r() * 4) * (0.4 + hit);
        const x = k.pos.x + Math.cos(a) * d, z = k.pos.z + Math.sin(a) * d, keep = 0.45 + r() * 0.4;
        this.emit(x, height(x, z) + 0.05, z, k.vel.x * keep + Math.cos(a) * o, k.vel.y * keep + up, k.vel.z * keep + Math.sin(a) * o, 0.5 + r() * 0.8, 0.12 + r() * 0.36);
      }
    }
    const drag = Math.exp(-dt * 2.4);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.info[i * 3] = 0; continue; }
      this.life[i] -= dt;
      const j = i * 3;
      this.v[j] *= drag; this.v[j + 1] = this.v[j + 1] * drag - 5.2 * dt; this.v[j + 2] *= drag;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      const t = sat(this.life[i] / this.span[i]);
      this.info[i * 3] = Math.min(1, t * 1.7) * smooth(1, 0.85, t) * 0.62;
      this.info[i * 3 + 1] += dt * this.grow[i];
    }
  }

  /** @param centerX axe de la piste : la poudreuse lit la lumière du sol juste sous elle */
  upload(centerX: (s: number) => number) {
    for (let i = 0; i < this.max; i++) if (this.life[i] > 0) this.info[i * 3 + 2] = this.p[i * 3] - centerX(-this.p[i * 3 + 2]);
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aInfo.needsUpdate = true;
  }
}
