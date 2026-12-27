// Ciel, soleil, lune, étoiles, nuages, brume et ambiance : tout découle de l'heure et de l'état du temps.
import * as THREE from 'three';
import { hasard, TAU, mel, lisse, vers, fbm, ecartAngle } from '../moteur/maths.js';
import { HEURES, METEO } from '../donnees/meteo.js';
import { Modeles } from '../moteur/modeles.js';
import { CHATEAU } from '../donnees/village.js';
const C = HEURES.map(h => ({ h: h[0], haut: new THREE.Color(h[1]), hor: new THREE.Color(h[2]), sol: new THREE.Color(h[3]), ac: new THREE.Color(h[4]), as: new THREE.Color(h[5]), is: h[6], ia: h[7], br: h[8] }));
// Les monts qui ferment la vallée : un anneau de cretes, abaissé dans l'axe du château pour qu'il se détache sur le ciel.
function cretes() {
  const N = 150, K = [[172, 0], [200, .16], [232, .42], [262, .74], [296, 1], [345, .8], [400, .3]], ac = Math.atan2(CHATEAU.z, CHATEAU.x), rc = Math.hypot(CHATEAU.x, CHATEAU.z), P = [], C_ = [], I = [], roc = new THREE.Color('#8b8792'), bois = new THREE.Color('#5d7350'), neige = new THREE.Color('#e9edf2'), c = new THREE.Color(), al = hasard(41);
  for (let i = 0; i < N; i++) for (let k = 0; k < K.length; k++) { const [r0, f] = K[k], a = (i + (k && k < 6 ? (al() - .5) * .85 : 0)) / N * TAU, n = fbm(Math.cos(a) * 4.4 + 9 + k * 1.7, Math.sin(a) * 4.4 + k * .9, 4), r = r0 + (al() - .5) * (k ? 26 : 0), ec = Math.abs(ecartAngle(ac, a)), ouvert = lisse(.13, .46, ec); let y = -12 + f * (38 + n * 175) * mel(.12, 1, ouvert); y = Math.max(y, mel(-99, CHATEAU.y + .5, lisse(66, 34, Math.hypot(Math.cos(a) * r - CHATEAU.x, Math.sin(a) * r - CHATEAU.z)))); P.push(Math.cos(a) * r, y, Math.sin(a) * r); c.copy(bois).lerp(roc, lisse(22, 62, y + n * 24)).lerp(neige, lisse(96, 122, y + n * 20)); C_.push(c.r, c.g, c.b); }
  const L = K.length; for (let i = 0; i < N; i++) for (let k = 0; k < L - 1; k++) { const a = i * L + k, b = (i + 1) % N * L + k; I.push(a, a + 1, b, b, a + 1, b + 1); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C_, 3)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}
export class Ciel {
  constructor(scene, rendu) {
    this.scene = scene; this.rendu = rendu; this.meteo = { ...METEO.clair }; this.etat = 'clair'; this.dir = new THREE.Vector3(); this.interieur = 0;
    this.sol = new THREE.DirectionalLight('#fff', 1); this.sol.castShadow = true; this.sol.shadow.bias = -.0004; this.sol.shadow.normalBias = .035; const c = this.sol.shadow.camera; c.near = 1; c.far = 190; scene.add(this.sol, this.sol.target);
    this.amb = new THREE.HemisphereLight('#fff', '#888', 1); scene.add(this.amb); scene.fog = new THREE.FogExp2('#fff', .003);
    this.u = { haut: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, coulSol: { value: new THREE.Color() }, dirSol: { value: new THREE.Vector3() }, nuit: { value: 0 }, voile: { value: 0 }, temps: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
      fragmentShader: `varying vec3 d; uniform vec3 haut, hor, coulSol, dirSol; uniform float nuit, voile, temps;
        float al( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
        void main() { vec3 n = normalize( d ); float h = max( n.y, 0. ); vec3 c = mix( hor, haut, pow( smoothstep( 0., .62, h ), .62 ) ); float s = max( dot( n, dirSol ), 0. );
          c += coulSol * ( pow( s, 6. ) * .12 * ( 1. - nuit ) + pow( s, 60. ) * .3 ) * ( 1. - voile * .7 ); c += coulSol * smoothstep( .99925, .9995, s ) * mix( 5., 1.8, nuit ) * ( 1. - voile * .8 );
          vec3 g = floor( n * 150. ), f = fract( n * 150. ) - .5; float e = al( g ); if ( nuit > .01 && e > .992 ) c += vec3( .8, .86, 1. ) * smoothstep( .32, .0, length( f ) ) * nuit * ( 1. - voile ) * smoothstep( .03, .25, h ) * ( .55 + .45 * sin( temps * ( 1. + e * 40. ) + e * 900. ) );
          c = mix( c, vec3( dot( c, vec3( .33 ) ) ) * vec3( .96, 1., 1.05 ), voile * .65 ); gl_FragColor = vec4( c, 1. );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);
    const al = hasard(77); this.nuages = []; this.matNuage = new THREE.MeshLambertMaterial({ map: Modeles.textures.hexagon, transparent: true, opacity: .9, fog: false });
    for (let i = 0; i < 16; i++) { const g = Modeles.pieces(al() < .6 ? 'hexagon/cloud-big' : 'hexagon/cloud-small')[0], m = new THREE.Mesh(g, this.matNuage), a = al() * TAU, r = 200 + al() * 260, e = 13 + al() * 17; m.position.set(Math.cos(a) * r, 150 + al() * 70, Math.sin(a) * r); m.scale.set(e * 1.35, e * .55, e); m.rotation.y = al() * TAU; m.userData.seuil = i / 16; scene.add(m); this.nuages.push(m); }
    // Silhouettes lointaines : le château du dernier royaume et les monts
    const loin = new THREE.Group(); for (const g of Modeles.pieces('hexagon/building-castle')) { const m = new THREE.Mesh(g, Modeles.matieres.hexagon); m.position.set(CHATEAU.x, CHATEAU.y, CHATEAU.z); m.scale.setScalar(CHATEAU.e); m.rotation.y = .9; loin.add(m); }
    loin.add(cretes());
    scene.add(loin); this.portee(42);
  }
  portee(p) { this.p = p; const c = this.sol.shadow.camera; c.left = c.bottom = -p; c.right = c.top = p; c.updateProjectionMatrix(); }
  changer(e, tout = false) { this.etat = e; if (tout) Object.assign(this.meteo, METEO[e]); }
  avancer(dt, heure, centre, dedans) {
    const but = METEO[this.etat]; for (const k in but) if (typeof but[k] === 'number') this.meteo[k] = vers(this.meteo[k], but[k], .35, dt); this.interieur = vers(this.interieur, dedans ? 1 : 0, 3, dt); const w = this.meteo, u = this.u;
    let i = 1; while (C[i].h < heure) i++; const a = C[i - 1], b = C[i], t = (heure - a.h) / (b.h - a.h); u.haut.value.lerpColors(a.haut, b.haut, t); u.hor.value.lerpColors(a.hor, b.hor, t); u.coulSol.value.lerpColors(a.sol, b.sol, t); u.temps.value += dt;
    // Soleil de 5 h 40 à 20 h 20, lune le reste du temps ; l'intensité passe par zéro au moment du relais.
    const lev = 5.65, cou = 20.35, jour = heure > lev && heure < cou, f = jour ? (heure - lev) / (cou - lev) : ((heure - cou + 24) % 24) / (24 - cou + lev), an = Math.PI * f; this.dir.set(Math.cos(an), Math.sin(an) * (jour ? .92 : .8) + .06, (jour ? .42 : -.5)).normalize();
    const relais = Math.min(lisse(0, .035, f), lisse(1, .965, f)); u.nuit.value = 1 - lisse(5, 6.4, heure) * lisse(20.9, 19.7, heure); u.dirSol.value.copy(this.dir); u.voile.value = w.voile;
    this.sol.color.copy(u.coulSol.value); this.sol.intensity = mel(a.is, b.is, t) * w.soleil * relais; const pas = this.p * 2 / this.sol.shadow.mapSize.x * 4, cx = Math.round(centre.x / pas) * pas, cz = Math.round(centre.z / pas) * pas; this.sol.target.position.set(cx, centre.y, cz); this.sol.position.copy(this.dir).multiplyScalar(95).add(this.sol.target.position);
    this.amb.color.lerpColors(a.ac, b.ac, t); this.amb.groundColor.lerpColors(a.as, b.as, t); this.amb.intensity = mel(a.ia, b.ia, t) * w.ambiance * mel(1, .98, this.interieur) * 1.35;
    this.scene.fog.color.copy(u.hor.value).lerp(u.haut.value, .18); if (w.voile > .01) { const g = this.scene.fog.color, m = (g.r + g.g + g.b) / 3; g.lerp(new THREE.Color(m * .96, m, m * 1.05), w.voile * .65); } this.scene.fog.density = mel(a.br, b.br, t) * w.brume;
    this.dome.position.copy(this.rendu.camera.position); this.matNuage.color.copy(u.hor.value).lerp(new THREE.Color('#fff'), .45 * (1 - u.nuit.value)); this.matNuage.emissive.copy(this.matNuage.color).multiplyScalar(.5); this.matNuage.opacity = .88; for (const n of this.nuages) { n.position.x += dt * w.vent * 1.4; if (n.position.x > 470) n.position.x -= 940; n.visible = n.userData.seuil < w.nuages; }
  }
}
