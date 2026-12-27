// Terrain : une hauteur calculée une fois sur une grille, un maillage, et un masque (chemins, pavés, terre) partagé avec l'herbe.
import * as THREE from 'three';
import { borne, lisse, mel, fbm, bruit, hasard } from '../moteur/maths.js';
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
export const uniTerrain = { bruitTex: { value: null }, herbeA: { value: new THREE.Color('#6f8f3c') }, herbeB: { value: new THREE.Color('#94a44a') }, herbeC: { value: new THREE.Color('#4f7440') } };
function texBruit() {
  const n = 256, d = new Uint8Array(n * n * 4), al = hasard(5), per = (x, z, p, s) => { const xi = Math.floor(x), zi = Math.floor(z), u = x - xi, v = z - zi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), g = (i, k) => bruit(((i % p) + p) % p + s * 100, ((k % p) + p) % p + s * 57); return mel(mel(g(xi, zi), g(xi + 1, zi), a), mel(g(xi, zi + 1), g(xi + 1, zi + 1), a), b); };
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const q = (k * n + i) * 4, f = (p, s) => (per(i / n * p, k / n * p, p, s) * .5 + per(i / n * p * 2, k / n * p * 2, p * 2, s + 1) * .3 + per(i / n * p * 4, k / n * p * 4, p * 4, s + 2) * .2) * 255; d[q] = f(4, 1); d[q + 1] = f(8, 5); d[q + 2] = f(32, 9); d[q + 3] = al() * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const GLSL_HERBE = `uniform sampler2D bruitTex; uniform vec3 herbeA, herbeB, herbeC;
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
  uniTerrain.bruitTex.value = texBruit(); const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniTerrain, { masque: { value: tm } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vM; varying vec3 vNm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = position; vNm = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vM; varying vec3 vNm; uniform sampler2D masque; ${GLSL_HERBE}
      vec2 al2( vec2 p ) { return fract( sin( vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); }`).replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p = vM.xz; vec3 m = texture2D( masque, p / ${TAILLE.toFixed(1)} + .5 ).rgb; vec4 b1 = texture2D( bruitTex, p * .09 ), b2 = texture2D( bruitTex, p * .021 + .5 );
        float f = b1.b, gros = b1.g; vec3 c = teinteHerbe( p ) * ( .86 + .28 * f );
        c = mix( c, vec3( .42, .40, .37 ) * ( .72 + .5 * gros ), smoothstep( .80, .68, vNm.y + ( gros - .5 ) * .16 ) );
        float ch = smoothstep( .30, .62, m.r + ( gros - .5 ) * .5 ); vec3 terre = mix( vec3( .44, .32, .205 ), vec3( .56, .43, .29 ), b2.g ) * ( .8 + .4 * f ); terre = mix( terre, vec3( .55, .5, .43 ), smoothstep( .66, .74, f ) * .7 ); c = mix( c, terre, ch );
        float rang = smoothstep( -.4, .5, sin( p.x * 5.2 + gros * 1.5 ) ); c = mix( c, mix( vec3( .25, .165, .10 ), vec3( .40, .28, .17 ), rang ), smoothstep( .3, .7, m.b ) );
        if ( m.g > .05 ) { vec2 q = p * 1.55 + ( b2.rg - .5 ) * .8, ip = floor( q ), fp = fract( q ); float d1 = 9., d2 = 9.; vec2 id; for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { vec2 g = vec2( float( i ), float( j ) ), o = al2( ip + g ) * .7 + .15; float d = length( g + o - fp ); if ( d < d1 ) { d2 = d1; d1 = d; id = ip + g; } else if ( d < d2 ) d2 = d; }
          float joint = smoothstep( .04, .15, d2 - d1 ); vec3 pav = mix( vec3( .47, .46, .44 ), vec3( .62, .58, .52 ), al2( id ).x ) * ( .86 + .3 * f ) * ( 1.06 - d1 * .22 ); c = mix( c, mix( vec3( .30, .26, .20 ), pav, joint ), smoothstep( .38, .62, m.g + ( gros - .5 ) * .45 ) ); }
        c = mix( c, vec3( .36, .31, .22 ) * ( .8 + .4 * f ), smoothstep( -.25, -.75, vM.y ) ); c *= mix( .62, 1., smoothstep( -1.35, -.8, vM.y ) );
        diffuseColor.rgb = c; }`);
  };
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.name = 'terrain'; scene.add(m); return m;
}
// Rivière : ruban qui suit le lit, ondulations et écume calculées dans le matériau
export function creerRiviere(scene, temps) {
  const P = [], I = [], U = []; let k = 0; for (let z = -D; z <= D; z += 2, k++) { const x = RIVIERE.x(z), l = 6.2; P.push(x - l, RIVIERE.niveau, z, x + l, RIVIERE.niveau, z); U.push(-1, z, 1, z); if (k) { const a = k * 2; I.push(a - 2, a, a - 1, a - 1, a, a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I);
  const mat = new THREE.MeshPhongMaterial({ color: '#ffffff', transparent: true, shininess: 90, specular: '#8fa6b0', depthWrite: false });
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, { temps, bruitTex: uniTerrain.bruitTex }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vM; varying vec2 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = position; vU = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM; varying vec2 vU; uniform float temps; uniform sampler2D bruitTex;').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 e = vM.xz; float o1 = texture2D( bruitTex, vec2( e.x * .09, e.y * .035 - temps * .05 ) ).g, o2 = texture2D( bruitTex, vec2( e.x * .16 + .4, e.y * .07 - temps * .085 ) ).r; float bord = smoothstep( .45, .72, abs( vU.x ) );
      float ec = smoothstep( .60, .70, o1 * .6 + o2 * .5 + bord * .12 ); diffuseColor.rgb = mix( mix( vec3( .10, .25, .27 ), vec3( .22, .40, .37 ), bord ), vec3( .74, .82, .80 ), ec * .55 ); diffuseColor.a = mix( .86, .6, bord ) + ec * .1;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( normal + ( viewMatrix * vec4( ( o1 - .5 ) * .9, 0., ( o2 - .5 ) * .9, 0. ) ).xyz );'); };
  const m = new THREE.Mesh(g, mat); m.receiveShadow = false; m.renderOrder = 1; scene.add(m); return m;
}
