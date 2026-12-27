// Feux et lanternes : flammes animées, halos, et une petite réserve de vraies lumières données aux feux les plus proches.
import * as THREE from 'three';
import { lisse, vers } from '../moteur/maths.js';
const RESERVE = 5;
export class Feux {
  constructor(scene, temps) {
    this.scene = scene; this.liste = []; this.lampes = Array.from({ length: RESERVE }, () => { const l = new THREE.PointLight('#ffbd80', 0, 12, 1.6); scene.add(l); return { l, feu: null, i: 0 }; }); this.temps = temps; this.main = new THREE.PointLight('#ffcf9c', 0, 9, 1.5); scene.add(this.main);
    this.matFlamme = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { temps }, vertexShader: `attribute vec4 cen; varying vec2 u; varying float g; void main(){ u = uv; g = cen.x * 3.1 + cen.z; vec3 c = cen.xyz; vec3 av = cameraPosition - c; av.y = 0.; av = normalize( av ); vec3 dr = vec3( av.z, 0., - av.x ); gl_Position = projectionMatrix * viewMatrix * vec4( c + dr * position.x * cen.w + vec3( 0., position.y * cen.w, 0. ) + av * .12 * cen.w, 1. ); }`,
      fragmentShader: `varying vec2 u; varying float g; uniform float temps; float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); } float b( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + 1. ), f.x ), f.y ); }
        void main() { float t = temps * 1.9 + g * 7.; vec2 p = u; p.x += ( b( vec2( p.x * 3., p.y * 2.6 - t ) ) - .5 ) * .5 * p.y; float n = b( vec2( p.x * 5. + g, p.y * 3.4 - t * 1.35 ) ) * .6 + b( vec2( p.x * 11., p.y * 7. - t * 2.2 ) ) * .4; float f = ( 1. - abs( p.x - .5 ) * 2.5 ) * ( 1.12 - p.y ) * smoothstep( 0., .12, p.y ); f = smoothstep( .22, .68, f * .85 + n * .5 - p.y * .38 );
          vec3 c = mix( vec3( .85, .13, .02 ), vec3( 1.5, .62, .12 ), f ); c = mix( c, vec3( 1.9, 1.35, .6 ), smoothstep( .72, 1., f ) * ( 1. - p.y ) ); gl_FragColor = vec4( c * f * 2.1, f );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(255,205,130,.95)'); d.addColorStop(.22, 'rgba(255,160,75,.42)'); d.addColorStop(1, 'rgba(255,130,40,0)'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); this.texHalo = new THREE.CanvasTexture(cv); this.texHalo.colorSpace = THREE.SRGBColorSpace;
  }
  // genre : atre, forge, bougie, lanterne
  ajouter(f) { const G = { atre: [12, 4.6, 1.0], forge: [11, 4.4, .8], bougie: [8, 2.4, 0], lanterne: [15, 6.5, 0] }[f.genre]; const e = { ...f, portee: G[0], force: G[1], flamme: G[2], ph: f.pos.x * 1.7 + f.pos.z }; if (e.genre === 'bougie' || e.genre === 'lanterne') { e.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texHalo, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); e.halo.position.copy(f.pos); e.halo.scale.setScalar(e.genre === 'bougie' ? .55 : 1.5); this.scene.add(e.halo); } this.liste.push(e); return e; }
  finir() {
    const P = [], U = [], C = [], I = []; for (const f of this.liste) if (f.flamme) for (const [dx, e] of [[-.22, .8], [.2, .72], [0, 1.1]]) { const o = P.length / 3; for (const [x, y] of [[-.5, 0], [.5, 0], [.5, 1.2], [-.5, 1.2]]) { P.push(x, y, 0); U.push(x + .5, y / 1.2); C.push(f.pos.x + (f.axe === 'z' ? 0 : dx) * f.flamme, f.pos.y - .5 * f.flamme, f.pos.z + (f.axe === 'z' ? dx : 0) * f.flamme, f.flamme * e * .85); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('cen', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); const m = new THREE.Mesh(g, this.matFlamme); m.frustumCulled = false; m.renderOrder = 3; this.scene.add(m);
  }
  // main : la petite lanterne que le voyageur porte à la ceinture, allumée d'elle-même quand il fait noir
  avancer(dt, oeil, nuit, maison, cap = 0) {
    const noir = maison === 'grange' ? Math.max(.45, nuit) : maison ? 0 : nuit * .8; this.main.position.set(oeil.x + Math.sin(cap) * .55, oeil.y + 1.25, oeil.z + Math.cos(cap) * .55); this.main.intensity = vers(this.main.intensity, noir * 4.2, 3, dt);
    const t = this.temps.value; for (const f of this.liste) { const allume = f.genre === 'atre' || f.genre === 'forge' ? 1 : f.genre === 'bougie' ? Math.max(nuit, .55) : nuit; f.a = allume; f.v = 1 + .1 * Math.sin(t * 9 + f.ph) + .07 * Math.sin(t * 23 + f.ph * 2); f.d = f.pos.distanceTo(oeil) + (f.maison && f.maison !== maison ? 14 : 0); if (f.halo) { f.halo.visible = allume > .02 && f.d < 90; f.halo.material.opacity = allume * (.75 + .25 * f.v) * (f.genre === 'bougie' ? .8 : 1); } }
    const pris = this.liste.filter(f => f.a > .03).sort((a, b) => a.d - b.d).slice(0, RESERVE); // les plus proches gardent leur lampe pour éviter les sauts
    for (const L of this.lampes) if (L.feu && !pris.includes(L.feu)) { L.i = vers(L.i, 0, 7, dt); if (L.i < .02) L.feu = null; }
    for (const f of pris) if (!this.lampes.some(L => L.feu === f)) { const L = this.lampes.find(q => !q.feu); if (L) { L.feu = f; L.i = 0; L.l.position.copy(f.pos); L.l.distance = f.portee; } }
    for (const L of this.lampes) if (L.feu) { if (pris.includes(L.feu)) L.i = vers(L.i, 1, 4, dt); L.l.intensity = L.i * L.feu.force * L.feu.a * L.feu.v * 3.4 * lisse(46, 24, L.feu.d); } else L.l.intensity = 0;
  }
}
