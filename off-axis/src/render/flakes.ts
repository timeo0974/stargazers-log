import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { rng } from '../course/maths.ts';
import { air } from './atmosphere.ts';

/**
 * Flocons légers qui flottent autour de la caméra. Chacun est étiré par le mouvement réel de la caméra :
 * à l'arrêt ce sont des points, à 180 km/h des traits fins. C'est la seule « ligne de vitesse » du jeu.
 */
export class Flakes {
  readonly mesh: Mesh;
  private readonly speed = new Vector3();
  private readonly last = new Vector3();
  private readonly now = new Vector3();
  private fresh = true;
  readonly uniforms = { ...air, uMove: { value: new Vector3() }, uDrift: { value: new Vector3() }, uAspect: { value: 1 } };

  constructor(count: number) {
    const g = new InstancedBufferGeometry(), r = rng(5), seed = new Float32Array(count * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = r();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform vec3 uMove, uDrift; uniform float uAspect; varying float vA; varying vec2 vQ;
        const vec3 BOX = vec3(34., 18., 34.);
        void main() {
          vec3 p = mod(aSeed.xyz * BOX + uDrift - cameraPosition + BOX * .5, BOX) - BOX * .5;
          vec3 tail = p + uMove;
          vec4 a = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.), b = projectionMatrix * vec4(mat3(viewMatrix) * tail, 1.);
          float d = length(p);
          vQ = vec2(position.x, position.y * 2. - 1.);
          if (a.w < .5 || b.w < .5) { gl_Position = vec4(2., 2., 2., 1.); vA = 0.; return; }
          vec2 dir = (b.xy / b.w - a.xy / a.w) * vec2(uAspect, 1.);
          float len = length(dir);
          dir = len > 1e-5 ? dir / len : vec2(0., 1.);
          vec4 c = mix(a, b, position.y);
          float w = (.006 + .007 * aSeed.w) * projectionMatrix[1][1];
          vec2 off = vec2(-dir.y, dir.x) * position.x * w + dir * (position.y * 2. - 1.) * w;
          c.xy += off / vec2(uAspect, 1.);
          gl_Position = c;
          // un trait long répartit sa lumière : il pâlit au lieu de barrer l'image
          vA = smoothstep(1.6, 4., d) * (1. - smoothstep(11., 17., d)) * mix(.75, .3, clamp(len * 5., 0., 1.));
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying vec2 vQ; uniform vec3 uFogWarm;
        void main() {
          // en HDR, un alpha négatif creuserait un trou coloré
          float a = vA * max(1. - vQ.x * vQ.x, 0.) * max(1. - pow(abs(vQ.y), 4.), 0.);
          gl_FragColor = vec4(mix(uFogWarm, vec3(1.1), .55), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  cut() { this.fresh = true; }

  update(cam: Vector3, dt: number, aspect: number) {
    if (this.fresh) { this.last.copy(cam); this.speed.set(0, 0, 0); this.fresh = false; }
    if (dt > 0) {
      this.speed.lerp(this.now.subVectors(cam, this.last).divideScalar(dt), 1 - Math.exp(-dt / 0.08));
    }
    this.last.copy(cam);
    this.uniforms.uAspect.value = aspect;
    const u = this.uniforms.uDrift.value;
    u.x += dt * 0.5; u.y -= dt * 0.75; u.z += dt * 0.2;
    // obturateur de 1/45 s
    this.uniforms.uMove.value.copy(this.speed).multiplyScalar(-1 / 45);
  }
}
