// Terrain : une hauteur calculée une fois sur une grille, un maillage, et un masque (chemins, pavés, terre) partagé avec l'herbe.
import * as THREE from 'three';
import { borne, lisse, mel, fbm, bruit, hasard } from '../moteur/maths.js';
import { K, U, matiere } from '../moteur/matieres.js';
import { RIVIERE, CHEMINS, PLACE, CHAMP, BATIMENTS, PONT, MOULIN } from '../donnees/village.js';
export const TAILLE = 270, PAS = 1.25, N = Math.round(TAILLE / PAS) + 1, D = TAILLE / 2;
const H = new Float32Array(N * N), RES = 1080; let masque;
const distSeg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = borne(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
export const distChemin = (x, z) => { let m = 99; for (const c of CHEMINS) for (let i = 1; i < c.pts.length; i++) m = Math.min(m, distSeg(x, z, c.pts[i - 1], c.pts[i]) - c.l / 2); return m; };
export const distBatiment = (x, z, b) => { const X = x - b.x, Z = z - b.z, c = Math.cos(b.rot), s = Math.sin(b.rot), lx = Math.abs(X * c - Z * s) - b.l / 2, lz = Math.abs(X * s + Z * c) - b.p / 2; return Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) + Math.min(Math.max(lx, lz), 0); };
const large = (x, z) => { const r = Math.hypot(x, z); return (fbm(x * .022 + 4, z * .022 + 9, 3) - .5) * 3.4 * lisse(12, 46, r); };
export const solBatiment = b => b.y ??= large(b.x, b.z) + .12;
function brute(x, z) {
  const r = Math.hypot(x * .97, z), dr = Math.abs(x - RIVIERE.x(z)); let h = large(x, z), dc = 99;
  for (const c of CHEMINS.slice(0, 2)) for (let i = 1; i < c.pts.length; i++) dc = Math.min(dc, distSeg(x, z, c.pts[i - 1], c.pts[i]));
  // Couronne de collines : limite naturelle du monde, percée par la route et la rivière.
  const col = Math.min(lisse(5, 24, dc), lisse(9, 30, dr)); h += (lisse(68, 100, r) * 19 + lisse(92, 135, r) * 13) * mel(.16, 1, col) * (.65 + .7 * fbm(x * .03, z * .03, 3));
  const m = Math.hypot(x - MOULIN.x, z - MOULIN.z); h = mel(h, 1.9, lisse(17, 5, m)); const e = Math.hypot(x + 39, z - 23); h = mel(h, .7, lisse(15, 7, e));
  h = mel(h, borne(h, -.1, .55), lisse(17, 7, dr)); h = mel(h, -1.5 - .12 * bruit(x * .5, z * .5), lisse(6.4, 2.7, dr)); // lit de la rivière
  for (const b of BATIMENTS) { const d = distBatiment(x, z, b); if (d < 5) h = mel(h, solBatiment(b) - .1, lisse(5, 1.4, d)); }
  return h;
}
export function hauteur(x, z) {
  const u = borne((x + D) / PAS, 0, N - 1.001), v = borne((z + D) / PAS, 0, N - 1.001), i = u | 0, k = v | 0, a = u - i, b = v - k, q = k * N + i;
  // Même découpe en triangles que le maillage
  return a + b <= 1 ? H[q] + (H[q + 1] - H[q]) * a + (H[q + N] - H[q]) * b : H[q + N + 1] + (H[q + N] - H[q + N + 1]) * (1 - a) + (H[q + 1] - H[q + N + 1]) * (1 - b);
}
export const pente = (x, z) => { const e = .6, a = (hauteur(x + e, z) - hauteur(x - e, z)) / (2 * e), b = (hauteur(x, z + e) - hauteur(x, z - e)) / (2 * e); return { gx: a, gz: b, p: Math.hypot(a, b) }; };
// Masque lu par le sol (texture) et par la pose de l'herbe : r = chemin, v = pavés, b = terre retournée
export const lireMasque = (x, z) => { const i = borne(Math.round((x + D) / TAILLE * RES), 0, RES - 1), k = borne(Math.round((z + D) / TAILLE * RES), 0, RES - 1), q = (k * RES + i) * 4; return [masque[q] / 255, masque[q + 1] / 255, masque[q + 2] / 255]; };
export const uniTerrain = { herbeA: { value: new THREE.Color('#5f7436') }, herbeB: { value: new THREE.Color('#8a8a44') }, herbeC: { value: new THREE.Color('#465f34') } };
function texBruit() {
  const n = 256, d = new Uint8Array(n * n * 4), al = hasard(5), per = (x, z, p, s) => { const xi = Math.floor(x), zi = Math.floor(z), u = x - xi, v = z - zi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), g = (i, k) => bruit(((i % p) + p) % p + s * 100, ((k % p) + p) % p + s * 57); return mel(mel(g(xi, zi), g(xi + 1, zi), a), mel(g(xi, zi + 1), g(xi + 1, zi + 1), a), b); };
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const q = (k * n + i) * 4, f = (p, s) => (per(i / n * p, k / n * p, p, s) * .5 + per(i / n * p * 2, k / n * p * 2, p * 2, s + 1) * .3 + per(i / n * p * 4, k / n * p * 4, p * 4, s + 2) * .2) * 255; d[q] = f(4, 1); d[q + 1] = f(8, 5); d[q + 2] = f(32, 9); d[q + 3] = al() * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const GLSL_HERBE = `uniform vec3 herbeA, herbeB, herbeC;
vec3 teinteHerbe( vec2 p ) { float a = texture2D( bruitTex, p * .011 ).r, b = texture2D( bruitTex, p * .043 + .3 ).g; return mix( mix( herbeA, herbeB, smoothstep( .35, .68, a ) ), herbeC, smoothstep( .5, .75, b ) * .7 ); }`;
export function creerTerrain(scene) {
  const c = document.createElement('canvas'); c.width = c.height = RES; const g = c.getContext('2d', { willReadFrequently: true }), k = RES / TAILLE, X = v => (v + D) * k; g.fillStyle = '#000'; g.fillRect(0, 0, RES, RES); g.lineCap = g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter';
  for (const ch of CHEMINS) for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgb(43,0,0)'; g.lineWidth = (ch.l + 1.5 - i * .5) * k; g.beginPath(); ch.pts.forEach(([x, z], j) => { if (!j) return g.moveTo(X(x), X(z)); const [u, v] = ch.pts[j - 1], s = ch.pts[j + 1] || [x, z]; j < ch.pts.length - 1 ? g.quadraticCurveTo(X(x), X(z), X((x + s[0]) / 2), X((z + s[1]) / 2)) : g.lineTo(X(x), X(z)); }); g.stroke(); }
  for (let i = 0; i < 8; i++) { g.fillStyle = 'rgb(16,32,0)'; g.beginPath(); g.arc(X(PLACE.x), X(PLACE.z), (PLACE.r + .8 - i * .2) * k, 0, 7); g.fill(); }
  for (let i = 0; i < 5; i++) { const e = 1 - i * .4; g.fillStyle = 'rgb(0,0,52)'; g.fillRect(X(CHAMP.x - CHAMP.l / 2 - e), X(CHAMP.z - CHAMP.p / 2 - e), (CHAMP.l + 2 * e) * k, (CHAMP.p + 2 * e) * k); }
  for (const b of BATIMENTS) for (let i = 0; i < 5; i++) { const e = 1.3 - i * .3; g.fillStyle = 'rgb(40,0,0)'; g.save(); g.translate(X(b.x), X(b.z)); g.rotate(-b.rot); g.fillRect((-b.l / 2 - e) * k, (-b.p / 2 - e) * k, (b.l + 2 * e) * k, (b.p + 2 * e + (b.auvent || 0)) * k); g.restore(); }
  masque = g.getImageData(0, 0, RES, RES).data; const tm = new THREE.CanvasTexture(c); tm.flipY = false; tm.anisotropy = 4;
  for (let q = 0, z = 0; z < N; z++) for (let x = 0; x < N; x++) H[q++] = brute(x * PAS - D, z * PAS - D);
  const P = new Float32Array(N * N * 3), No = new Float32Array(N * N * 3), I = new Uint32Array((N - 1) * (N - 1) * 6), n = new THREE.Vector3();
  for (let q = 0, z = 0; z < N; z++) for (let x = 0; x < N; x++, q++) { P[q * 3] = x * PAS - D; P[q * 3 + 1] = H[q]; P[q * 3 + 2] = z * PAS - D; const a = H[q - (x > 0 ? 1 : 0)], b = H[q + (x < N - 1 ? 1 : 0)], d = H[q - (z > 0 ? N : 0)], e = H[q + (z < N - 1 ? N : 0)]; n.set(a - b, 2 * PAS, d - e).normalize().toArray(No, q * 3); }
  for (let q = 0, z = 0; z < N - 1; z++) for (let x = 0; x < N - 1; x++) { const a = z * N + x; I[q++] = a; I[q++] = a + N; I[q++] = a + 1; I[q++] = a + 1; I[q++] = a + N; I[q++] = a + N + 1; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(No, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1)); geo.computeBoundingSphere();
  U.bruitTex.value = texBruit();
  // Quatre matières fondues selon le masque, la pente et le relief : la plus haute passe devant. Les pavés sont creusés (parallaxe).
  const mat = matiere({ cle: 'terrain', sansMaison: true, u: { ...uniTerrain, masque: { value: tm } }, fPars: `uniform sampler2D masque; ${GLSL_HERBE}
    void poser( inout Mat a, Mat b, float w ) { float k = smoothstep( .0, .35, w * 1.35 - .35 + ( b.h - a.h ) * .5 * ( 1. - abs( w * 2. - 1. ) ) ); a.c = mix( a.c, b.c, k ); a.n = mix( a.n, b.n, k ); a.h = mix( a.h, b.h, k ); a.r = mix( a.r, b.r, k ); }`, fCorps: `
    vec2 p = vMonde.xz, gx = dFdx( p ), gy = dFdy( p ); vec3 msk = texture2D( masque, p / ${TAILLE.toFixed(1)} + .5 ).rgb; vec4 b1 = texture2D( bruitTex, p * .09 ), b2 = texture2D( bruitTex, p * .021 + .5 ); float dist = length( vViewPosition ), gros = b1.g, r0 = length( p ); mat3 tb = repere( normal, p );
    float ch = smoothstep( .30, .62, msk.r + ( gros - .5 ) * .5 ), roc = smoothstep( .80, .66, vNMonde.y + ( gros - .5 ) * .16 ), lab = smoothstep( .3, .7, msk.b ), pav = smoothstep( .36, .66, msk.g + ( gros - .5 ) * .5 ), bois = smoothstep( .35, .75, smoothstep( 52., 78., r0 ) + ( b2.g - .5 ) * .9 ), lit = smoothstep( -.25, -.75, vMonde.y );
    Mat m = lire( ${K.herbe}., p / 4., gx / 4., gy / 4. ); { vec2 q = mat2( .8, .6, -.6, .8 ) * p / 1.53; Mat f = lire( ${K.terre}., q, mat2( .8, .6, -.6, .8 ) * gx / 1.53, mat2( .8, .6, -.6, .8 ) * gy / 1.53 ); float lum = dot( m.c, vec3( .33 ) ); m.c = teinteHerbe( p ) * mix( vec3( lum ), m.c, .4 ) * mix( vec3( 1. ), f.c, .5 ) * mix( vec3( .74, .70, .62 ), vec3( 1. ), smoothstep( 12., 45., dist ) );
      f.c *= mix( vec3( .27, .155, .075 ), vec3( .40, .25, .105 ), b1.r ) * ( .8 + .5 * b1.b ); poser( m, f, bois * .85 ); }
    if ( roc > .01 ) { Mat f = lire( ${K.mousse}., p / 3.4, gx / 3.4, gy / 3.4 ); f.c *= vec3( .31, .30, .27 ); poser( m, f, roc ); }
    if ( ch > .01 || lit > .01 ) { vec2 q = p / 2.6; Mat f = lire( ${K.terre}., q, gx / 2.6, gy / 2.6 ); f.c *= mix( vec3( .24, .165, .105 ), vec3( .33, .24, .155 ), b2.g ); f.r = .95; f.c = mix( f.c, vec3( .33, .31, .28 ) * f.c * 3.4, smoothstep( .60, .70, b1.b ) * .6 ); poser( m, f, max( ch, lit ) ); }
    if ( lab > .01 ) { float s = sin( p.x * 5.2 + gros * 1.5 ), rang = smoothstep( -.5, .6, s ); Mat f = lire( ${K.terre}., p / 1.9, gx / 1.9, gy / 1.9 ); f.c *= mix( vec3( .10, .062, .038 ), vec3( .23, .15, .09 ), rang ); f.n.x -= cos( p.x * 5.2 + gros * 1.5 ) * .5; f.h = rang; poser( m, f, lab ); }
    if ( pav > .01 ) { vec2 ta = vec2( 2.6 ), q = p / ta, dx = gx / ta, dy = gy / ta;
      #ifdef POM
      if ( dist < 20. ) { vec3 V = normalize( vViewPosition ); q = creuser( q, ${K.paves}., dx, dy, vec3( dot( tb[ 0 ], V ), dot( tb[ 1 ], V ), dot( tb[ 2 ], V ) ), vec2( .07 ) / ta * smoothstep( 20., 10., dist ) ); }
      #endif
      Mat f = lire( ${K.paves}., q, dx, dy ); f.c *= vec3( .345, .325, .30 ) * ( .72 + .55 * gros ); f.c = mix( f.c, vec3( .13, .16, .06 ) * ( .6 + f.c ), smoothstep( .45, .15, f.h ) * smoothstep( .42, .7, b1.r ) ); poser( m, f, pav ); }
    m.c *= mix( .55, 1., smoothstep( -1.35, -.8, vMonde.y ) ); diffuseColor.rgb = m.c; roughnessFactor = m.r; gAO = mix( .55, 1., smoothstep( 0., .5, m.h ) ); vec3 geo = normal; saison( diffuseColor.rgb, roughnessFactor, normal, 1., m.h );
    #ifdef RELIEF
    normal = normalize( tb * vec3( m.n.xy * ( 1. - gLisse * .75 ) * smoothstep( 70., 22., dist ), m.n.z ) );
    #endif
    // Flaques : l'eau remplit d'abord les creux des chemins et des pavés
    float fl = flaques * smoothstep( .90, .97, vNMonde.y ) * smoothstep( .05, .5, max( ch, max( pav, lab * .7 ) ) + .12 ), eau = smoothstep( .02, .10, fl * ( .10 + 1.0 * smoothstep( .44, .66, b2.g * .5 + b1.r * .5 ) ) - m.h * .62 ) * ( 1. - neige * .8 );
    if ( eau > .001 ) { diffuseColor.rgb *= mix( 1., .42, eau ); roughnessFactor = mix( roughnessFactor, .045, eau ); gAO = mix( gAO, 1., eau ); vec2 o = ( texture2D( bruitTex, p * .5 + temps * .02 ).rg - .5 ) * .03 * ( .3 + ventF ); if ( pluie > .02 && dist < 26. ) o += ronds( p ) * .22 * pluie; normal = normalize( mix( normal, normalize( geo + ( viewMatrix * vec4( o.x, 0., o.y, 0. ) ).xyz ), eau ) ); }` });
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.name = 'terrain'; m.renderOrder = 1; /* dessiné après les maisons et les arbres : le sol caché ne coûte rien */ scene.add(m); return m;
}
// Rivière : ruban qui suit le lit, ondulations et écume calculées dans le matériau
export const uEau = { tMiroir: { value: null }, mMiroir: { value: new THREE.Matrix4() }, miroir: { value: 0 } };
export function creerRiviere(scene) {
  const P = [], I = [], U = []; let k = 0; for (let z = -D; z <= D; z += 2, k++) { const x = RIVIERE.x(z), l = 6.2; P.push(x - l, RIVIERE.niveau, z, x + l, RIVIERE.niveau, z); U.push(-1, z, 1, z); if (k) { const a = k * 2; I.push(a - 2, a, a - 1, a - 1, a, a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I);
  // Le reflet vient d'une vraie image renversée de la scène (moteur/miroir.js) si la qualité le permet, sinon du ciel seul.
  const mat = matiere({ cle: 'eau', sansMaison: true, u: uEau, vPars: 'varying vec2 vU; varying vec4 vMir; uniform mat4 mMiroir;', vCorps: '#include <begin_vertex>\nvU = uv; vMir = mMiroir * modelMatrix * vec4( position, 1. );', fPars: `varying vec2 vU; varying vec4 vMir; uniform sampler2D tMiroir; uniform float miroir; vec2 gVague = vec2( 0. );
    vec3 refletEau( vec3 d, float r ) { vec3 c = reflet( d, r ); if ( miroir > .5 ) { vec2 q = vMir.xy / vMir.w + gVague * .55; c = mix( c, texture2D( tMiroir, clamp( q, .003, .997 ) ).rgb, .92 ); } return c; }`, fReflet: 'refletEau( dRef, material.roughness )', fCorps: `
    vec2 e = vMonde.xz; float bord = smoothstep( .42, .74, abs( vU.x ) ), dist = length( vViewPosition ); vec2 a1 = vec2( e.x * .09, e.y * .035 - temps * .05 ), a2 = vec2( e.x * .16 + .4, e.y * .07 - temps * .085 ), a3 = vec2( e.x * .55, e.y * .28 - temps * .16 ); float o1 = texture2D( bruitTex, a1 ).g, o2 = texture2D( bruitTex, a2 ).r;
    gVague = vec2( texture2D( bruitTex, a2 + vec2( .008, 0. ) ).g - texture2D( bruitTex, a2 - vec2( .008, 0. ) ).g, texture2D( bruitTex, a2 + vec2( 0., .008 ) ).g - texture2D( bruitTex, a2 - vec2( 0., .008 ) ).g ) * 1.1 + ( texture2D( bruitTex, a3 ).rg - .5 ) * .16; gVague *= smoothstep( 90., 8., dist ) * .8 + .2; if ( pluie > .02 && dist < 30. ) gVague += ronds( e ) * .12 * pluie;
    float ec = smoothstep( .60, .72, o1 * .6 + o2 * .5 + bord * .10 ); diffuseColor.rgb = mix( mix( vec3( .020, .052, .050 ), vec3( .055, .085, .065 ), bord ), vec3( .50, .54, .52 ), ec * .5 ); diffuseColor.a = mix( .90, .42, bord ) + ec * .25; roughnessFactor = mix( .07, .6, ec ); normal = normalize( normal + ( viewMatrix * vec4( gVague.x, 0., gVague.y, 0. ) ).xyz );` }, { transparent: true, depthWrite: false });
  const m = new THREE.Mesh(g, mat); m.receiveShadow = false; m.renderOrder = 1; m.name = 'eau'; scene.add(m); return m;
}
