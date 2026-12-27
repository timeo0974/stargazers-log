// Ciel, soleil, lune, étoiles, nuages, brume, ambiance et étalonnage : tout découle de l'heure et de l'état du temps.
import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { hasard, TAU, mel, lisse, vers, fbm, ecartAngle } from '../moteur/maths.js';
import { HEURES, METEO, ETALONNAGE } from '../donnees/meteo.js';
import { Modeles } from '../moteur/modeles.js';
import { K, U, matiere } from '../moteur/matieres.js';
import { CHATEAU } from '../donnees/village.js';
const C = HEURES.map(h => ({ h: h[0], haut: new THREE.Color(h[1]), hor: new THREE.Color(h[2]), sol: new THREE.Color(h[3]), ac: new THREE.Color(h[4]), as: new THREE.Color(h[5]), is: h[6], ia: h[7], br: h[8] })), PLOMB = new THREE.Color(), GRIS = new THREE.Color();
// Les monts qui ferment la vallée : un anneau de crêtes, abaissé dans l'axe du château pour qu'il se détache sur le ciel.
function cretes() {
  const N = 220, A = [[172, 0], [190, .1], [212, .28], [236, .5], [258, .74], [280, .93], [300, 1], [345, .8], [400, .3]], ac = Math.atan2(CHATEAU.z, CHATEAU.x), P = [], I = [], al = hasard(41), L = A.length;
  for (let i = 0; i < N; i++) for (let k = 0; k < L; k++) { const [r0, f] = A[k], a = (i + (k && k < 8 ? (al() - .5) * .5 : 0)) / N * TAU, X = Math.cos(a) * r0, Z = Math.sin(a) * r0, n = fbm(X * .017 + 9, Z * .017, 4), cr = 1 - Math.abs(fbm(X * .024 + 40, Z * .024 + 7, 4) * 2 - 1), r = r0 + (al() - .5) * (k ? 12 : 0), ec = Math.abs(ecartAngle(ac, a)), ouvert = lisse(.13, .46, ec); let y = -12 + f * (22 + n * 120 + cr * cr * 66) * mel(.12, 1, ouvert); y = Math.max(y, mel(-99, CHATEAU.y + .5, lisse(66, 34, Math.hypot(Math.cos(a) * r - CHATEAU.x, Math.sin(a) * r - CHATEAU.z)))); P.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  for (let i = 0; i < N; i++) for (let k = 0; k < L - 1; k++) { const a = i * L + k, b = (i + 1) % N * L + k; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(3) < 0) for (let i = 0, n = g.attributes.normal; i < n.array.length; i++) n.array[i] *= -1;
  return new THREE.Mesh(g, matiere({ cle: 'monts', sansMaison: true, fCorps: `vec2 p = vMonde.xz; float a = texture2D( bruitTex, p * .011 ).g, b = texture2D( bruitTex, p * .05 + vMonde.y * .02 ).b, c = texture2D( bruitTex, p * .021 ).b, pe = normalize( vNMonde ).y; vec3 fo = mix( vec3( .055, .085, .035 ), vec3( .15, .125, .05 ), a ) * ( .55 + .9 * b ), ro = vec3( .20, .195, .20 ) * ( .6 + .8 * c ); float haut = vMonde.y + ( a - .5 ) * 44.; vec3 co = mix( fo, ro, smoothstep( .74, .56, pe + ( c - .5 ) * .3 ) * .8 + smoothstep( 42., 80., haut ) * .8 ); co = mix( co, vec3( .74, .78, .84 ), smoothstep( mix( 98., -30., neige ), mix( 122., 10., neige ), haut + pe * 14. ) * smoothstep( .3, .6, pe + ( c - .5 ) * .4 ) ); diffuseColor.rgb = co; roughnessFactor = .95; normal = normalize( normal + ( viewMatrix * vec4( ( b - .5 ) * .7, 0., ( c - .5 ) * .7, 0. ) ).xyz );` }, { side: THREE.DoubleSide }));
}
export class Ciel {
  constructor(scene, rendu) {
    this.scene = scene; this.rendu = rendu; this.meteo = { ...METEO.clair }; this.etat = 'clair'; this.dir = new THREE.Vector3(); this.interieur = 0; this.eclair = 0;
    // Deux soleils au choix : ombres en deux cascades (nettes de près, larges au loin), ou une seule carte pour la qualité Rapide
    this.cascade = new SunLight('#fff', 1); this.simple = new THREE.DirectionalLight('#fff', 1); for (const l of [this.cascade, this.simple]) { l.castShadow = true; l.shadow.bias = -.0004; l.shadow.normalBias = .04; } this.simple.shadow.camera.near = 1; this.simple.shadow.camera.far = 190; this.sol = this.simple; scene.add(this.simple, this.simple.target);
    this.amb = new THREE.HemisphereLight('#fff', '#888', 1); scene.add(this.amb); scene.fog = new THREE.FogExp2('#fff', .003);
    this.u = { haut: U.cHaut, hor: U.cHor, coulSol: { value: new THREE.Color() }, dirSol: U.dSol, nuit: { value: 0 }, voile: { value: 0 }, temps: { value: 0 }, couv: { value: .3 }, sombre: { value: 0 }, defile: { value: new THREE.Vector2() }, eclair: U.eclair, bruitTex: U.bruitTex };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
      fragmentShader: `varying vec3 d; uniform vec3 haut, hor, coulSol, dirSol; uniform float nuit, voile, temps, couv, sombre, eclair; uniform vec2 defile; uniform sampler2D bruitTex;
        float al( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
        float masse( vec2 p ) { vec2 o = defile; float a = texture2D( bruitTex, p * .16 + o ).r * .52 + texture2D( bruitTex, p * .37 + o * 1.6 + .3 ).g * .30 + texture2D( bruitTex, p * .55 + o * 2.3 ).b * .13 + texture2D( bruitTex, p * 1.4 + o * 3. ).b * .05; return a; }
        void main() { vec3 n = normalize( d ); float h = max( n.y, 0. ), s = max( dot( n, dirSol ), 0. ); vec3 c = mix( hor, haut, pow( smoothstep( 0., .62, h ), .62 ) );
          c += coulSol * ( pow( s, 6. ) * .12 * ( 1. - nuit ) + pow( s, 60. ) * .3 ) * ( 1. - voile * .7 ); c += coulSol * smoothstep( .99925, .9995, s ) * mix( 9., 2.2, nuit ) * ( 1. - voile * .9 );
          vec3 g = floor( n * 150. ), f = fract( n * 150. ) - .5; float e = al( g ); if ( nuit > .01 && e > .992 ) c += vec3( .8, .86, 1. ) * smoothstep( .32, .0, length( f ) ) * nuit * ( 1. - voile ) * smoothstep( .03, .25, h ) * ( .55 + .45 * sin( temps * ( 1. + e * 40. ) + e * 900. ) );
          c = mix( c, vec3( dot( c, vec3( .33 ) ) ) * vec3( .96, 1., 1.05 ), voile * .65 );
          // Nuages : une nappe vue par en dessous, éclairée du côté du soleil
          if ( n.y > .015 ) { vec2 p = n.xz / ( n.y + .16 ); float seuil = mix( .66, .30, couv ), a = masse( p ), k = smoothstep( seuil, seuil + .17, a ) * smoothstep( .015, .16, n.y ); if ( k > .002 ) { vec2 v = normalize( dirSol.xz + 1e-4 ) * .16; float o = masse( p + v ) * .6 + masse( p + v * 2.4 ) * .4, ep = smoothstep( seuil, seuil + .34, a ), cl = exp( - max( 0., o - seuil + .04 ) * 6.5 ); vec3 base = mix( hor, haut, .35 ) * mix( 1.0, .72, ep ) + .03; vec3 nu = base + coulSol * ( cl * ( .55 + 1.1 * pow( s, 5. ) ) * ( 1. - ep * .45 ) ) * mix( 1., .16, nuit ) * ( 1. - voile * .8 ); nu = mix( nu, vec3( dot( nu, vec3( .33 ) ) ) * vec3( .95, 1., 1.06 ), voile * .7 ); nu *= mix( 1., .62 + .5 * ( 1. - ep ), max( voile, .3 ) ); c = mix( c, nu, k * mix( .9, .97, voile ) ); } }
          c *= 1. - sombre * mix( .75, .35, smoothstep( .25, 0., h ) ); c += vec3( .55, .65, .95 ) * eclair * ( .4 + .8 * masse( n.xz * 1.5 ) ); gl_FragColor = vec4( c, 1. );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);
    // Silhouettes lointaines : le château du dernier royaume et les monts
    const loin = this.loin = new THREE.Group(); for (const g of Modeles.pieces('hexagon/building-castle')) { const m = new THREE.Mesh(g, Modeles.matieres.hexagon); m.position.set(CHATEAU.x, CHATEAU.y, CHATEAU.z); m.scale.setScalar(CHATEAU.e); m.rotation.y = .9; loin.add(m); } loin.add(cretes()); scene.add(loin); this.p = 42;
  }
  // Choix du soleil et finesse des ombres selon la qualité
  regler(q) {
    const s = q.cascade ? this.cascade : this.simple; if (s !== this.sol) { this.scene.remove(this.sol, this.sol.target || this.sol); this.scene.add(s); if (s.target) this.scene.add(s.target); this.sol = s; } s.shadow.mapSize.set(q.ombre, q.ombre); s.shadow.map?.depthTexture?.dispose(); s.shadow.map?.dispose(); s.shadow.map = null; this.rendu.sol = s;
    if (q.cascade) { s.shadow.camera.near = .5; s.shadow.camera.far = q.loinOmbre; s.shadow.radius = 1.4; } else { const p = this.p = 30, c = s.shadow.camera; c.left = c.bottom = -p; c.right = c.top = p; c.updateProjectionMatrix(); }
  }
  changer(e, tout = false) { this.etat = e; if (tout) Object.assign(this.meteo, METEO[e]); }
  avancer(dt, heure, centre, dedans) {
    const but = METEO[this.etat]; for (const k in but) if (typeof but[k] === 'number') this.meteo[k] = vers(this.meteo[k], but[k], k === 'pluie' || k === 'neige' ? .22 : .3, dt); this.interieur = vers(this.interieur, dedans ? 1 : 0, 3, dt); const w = this.meteo, u = this.u;
    let i = 1; while (C[i].h < heure) i++; const a = C[i - 1], b = C[i], t = (heure - a.h) / (b.h - a.h); u.haut.value.lerpColors(a.haut, b.haut, t); u.hor.value.lerpColors(a.hor, b.hor, t); u.coulSol.value.lerpColors(a.sol, b.sol, t); u.temps.value += dt; this.eclair = Math.max(0, this.eclair - dt * 3.2); U.eclair.value = this.eclair * (.5 + .5 * Math.sin(this.eclair * 40)) * 1.6; u.defile.value.x += dt * w.vent * .0011; u.defile.value.y += dt * w.vent * .0004; u.couv.value = w.couverture; u.sombre.value = w.sombre;
    // Soleil de 5 h 40 à 20 h 20, lune le reste du temps ; l'intensité passe par zéro au moment du relais.
    const lev = 5.65, cou = 20.35, jour = heure > lev && heure < cou, f = jour ? (heure - lev) / (cou - lev) : ((heure - cou + 24) % 24) / (24 - cou + lev), an = Math.PI * f; this.dir.set(Math.cos(an), Math.sin(an) * (jour ? .92 : .8) + .06, (jour ? .42 : -.5)).normalize();
    const relais = Math.min(lisse(0, .035, f), lisse(1, .965, f)), nuit = u.nuit.value = 1 - lisse(5, 6.4, heure) * lisse(20.9, 19.7, heure); u.dirSol.value.copy(this.dir); u.voile.value = w.voile; U.nuit.value = nuit;
    const S = this.sol; S.color.copy(u.coulSol.value); S.intensity = mel(a.is, b.is, t) * w.soleil * relais * 1.35; if (S.isSunLight) S.position.copy(this.dir); else { const pas = this.p * 2 / S.shadow.mapSize.x * 4, cx = Math.round(centre.x / pas) * pas, cz = Math.round(centre.z / pas) * pas; S.target.position.set(cx, centre.y, cz); S.position.copy(this.dir).multiplyScalar(95).add(S.target.position); }
    this.amb.color.lerpColors(a.ac, b.ac, t); this.amb.groundColor.lerpColors(a.as, b.as, t); this.amb.intensity = mel(a.ia, b.ia, t) * w.ambiance * (1 - w.sombre * .45) * 1.35; U.dedansAmb.value = mel(.42, .62, nuit); U.cSol.value.copy(S.color).multiplyScalar(S.intensity * .35);
    // Le ciel voilé tire au gris, le ciel d'orage au plomb ; la brume suit
    for (const k of [u.hor.value, u.haut.value]) { const m = (k.r + k.g + k.b) / 3; k.lerp(PLOMB.setRGB(m * .95, m, m * 1.07), w.voile * .7).multiplyScalar(1 - w.sombre * .5); }
    this.scene.fog.color.copy(u.hor.value).lerp(u.haut.value, .18); this.scene.fog.density = mel(a.br, b.br, t) * w.brume; this.dome.position.copy(this.rendu.camera.position);
    const B = this.rendu.brume; B.densite = (.0013 + .011 * lisse(9.5, 6, heure) * lisse(4.5, 6, heure) + .0052 * lisse(16.5, 19.5, heure) * lisse(22.5, 20.5, heure) + .0012 * nuit) * w.volume; B.base = centre.y - 1; B.chute = mel(.10, .24, lisse(3, 5, w.volume)); B.soleil.copy(S.color).multiplyScalar(S.intensity * mel(1, .5, nuit)); B.ambiance.copy(this.scene.fog.color).multiplyScalar(.55 * (1 - this.interieur * .8)); B.dir.copy(this.dir); B.poussiere = this.interieur * .012;
    // Étalonnage : l'heure donne la teinte, le temps couvert désature, l'intérieur se réchauffe et l'œil s'adapte
    let j = 1; while (ETALONNAGE[j][0] < heure) j++; const p = ETALONNAGE[j - 1], q = ETALONNAGE[j], m = (heure - p[0]) / (q[0] - p[0]), I = this.rendu.image_, n = this.interieur, v = w.voile; I.expo = mel(p[1], q[1], m) * mel(1, 1.22, n * (1 - nuit)); I.ombres.setRGB(...p[2].map((x, k) => mel(mel(x, q[2][k], m), [1, .985, .985][k], n * .7))); I.clairs.setRGB(...p[3].map((x, k) => mel(mel(mel(x, q[3][k], m), [.97, 1, 1.03][k], v * .6), [1, 1, .98][k], n * .8))); I.sat = mel(p[3 + 1], q[4], m) * (1 - v * .2) * (1 - w.sombre * .15); I.contraste = mel(p[5], q[5], m); I.vignette = mel(.26, .42, Math.max(n, nuit * .7)); I.halo = mel(.5, .85, Math.max(nuit, n));
  }
}
