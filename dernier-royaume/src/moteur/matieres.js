// Matières PBR : dix textures rangées dans deux tableaux (couleur+rugosité, relief), partagées par tout le décor.
// Un seul jeu de textures reste branché : pas de changement de texture entre deux objets.
import * as THREE from 'three';
export const COUCHES = ['pierre', 'mousse', 'ecorce', 'terre', 'herbe', 'crepi', 'bois', 'paves', 'moellons', 'chaume'];
export const K = Object.fromEntries(COUCHES.map((n, i) => [n, i]));
const TAILLES = [[1.5, 1.5], [2.6, 2.6], [1.7, 2.6], [2.6, 2.6], [4, 4], [2.6, 2.6], [2.2, .38], [2.6, 2.6], [2, 2], [1.15, 1.15]], RES = 512, n1 = v => Number(v).toFixed(4); // mètres couverts par une répétition
// Valeurs lues par tous les matériaux ; le ciel et la météo les tiennent à jour.
export const U = {
  tCoul: { value: null }, tRel: { value: null }, bruitTex: { value: null }, temps: { value: 0 }, mouille: { value: 0 }, flaques: { value: 0 }, pluie: { value: 0 }, neige: { value: 0 }, eclair: { value: 0 }, nuit: { value: 0 }, ventF: { value: .6 },
  cHaut: { value: new THREE.Color() }, cHor: { value: new THREE.Color() }, cSol: { value: new THREE.Color() }, dSol: { value: new THREE.Vector3(0, 1, 0) }, dedansAmb: { value: .4 },
  maisA: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 9999, 1, 0)) }, maisB: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) },
};
export async function chargerMatieres(b64) {
  const N = COUCHES.length, A = new Uint8Array(N * RES * RES * 4), B = new Uint8Array(N * RES * RES * 4), image = async (s, t) => { const im = new Image(); im.src = 'data:image/webp;base64,' + s; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = t; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, t, t); return g.getImageData(0, 0, t, t).data; };
  await Promise.all(COUCHES.map(async (n, k) => { const [c, r] = await Promise.all([image(b64[n], RES), image(b64[n + '_r'], RES * 2)]), L = RES * 2; for (let y = 0, q = k * RES * RES * 4; y < RES; y++) for (let x = 0; x < RES; x++, q += 4) { const p = (y * RES + x) * 4, a = (y * L + x) * 4, b = ((y + RES) * L + x) * 4; A[q] = c[p]; A[q + 1] = c[p + 1]; A[q + 2] = c[p + 2]; A[q + 3] = r[b + RES * 4]; B[q] = r[a]; B[q + 1] = r[a + RES * 4]; B[q + 2] = r[b]; B[q + 3] = 255; } }));
  const tex = (d, srgb) => { const t = new THREE.DataArrayTexture(d, RES, RES, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  U.tCoul.value = tex(A, true); U.tRel.value = tex(B, false);
}
// Volumes des maisons : ce qui est dedans ne reçoit ni pluie, ni neige, ni pleine lumière du ciel.
export function declarerMaisons(l) { l.forEach(({ b, y0 }, i) => { U.maisA.value[i].set(b.x, b.z, Math.cos(b.rot), Math.sin(b.rot)); U.maisB.value[i].set(b.l / 2, b.p / 2, y0 + b.h, b.pente); }); }
export const GLSL_MAISONS = `uniform vec4 maisA[5], maisB[5];
float dehors( vec3 p ) { for ( int i = 0; i < 5; i ++ ) { vec2 d = p.xz - maisA[ i ].xy; d = abs( vec2( d.x * maisA[ i ].z - d.y * maisA[ i ].w, d.x * maisA[ i ].w + d.y * maisA[ i ].z ) ); if ( d.x < maisB[ i ].x && d.y < maisB[ i ].y && p.y < maisB[ i ].z + ( maisB[ i ].y - d.y ) * maisB[ i ].w ) return 0.; } return 1.; }`;
const V_PARS = `varying vec3 vMonde, vNMonde; varying float vExpo; uniform float temps, ventF; ${GLSL_MAISONS}`;
// Au ras du sol, ce sont les arbres et les maisons qui se reflètent, pas le ciel : l'horizon y est assombri.
export const GLSL_CIEL = `uniform vec3 cHaut, cHor, cSol, dSol;
vec3 reflet( vec3 d, float r ) { float h = d.y; vec3 c = mix( cHor, cHaut, smoothstep( 0., .62, h ) ); c = mix( c, cHor * vec3( .24, .25, .20 ), smoothstep( .56 + r * .2, .14 - r * .4, h ) ); c = mix( c, mix( cHor, cHaut, .5 ) * .75, r * r * .6 ); return c + cSol * pow( max( dot( d, dSol ), 0. ), mix( 90., 5., r ) ) * mix( .5, .06, r ); }`;
const F_PARS = `precision highp sampler2DArray; uniform sampler2DArray tCoul, tRel; uniform sampler2D bruitTex; uniform float temps, ventF, mouille, flaques, pluie, neige, dedansAmb, eclair, nuit; varying vec3 vMonde, vNMonde; varying float vExpo; ${GLSL_CIEL}
float gAO = 1., gPeau = 0., gLisse = 0.; vec3 gTranslu = vec3( 0. ); const vec2 TAI[ ${COUCHES.length} ] = vec2[ ${COUCHES.length} ]( ${TAILLES.map(t => `vec2( ${n1(t[0])}, ${n1(t[1])} )`).join(', ')} );
struct Mat { vec3 c; vec3 n; float h; float r; };
Mat lire( float k, vec2 uv, vec2 dx, vec2 dy ) { vec4 a = textureGrad( tCoul, vec3( uv, k ), dx, dy ); vec3 b = textureGrad( tRel, vec3( uv, k ), dx, dy ).rgb; Mat m; m.c = a.rgb * 2.38; m.r = a.a; m.n = vec3( b.r * 2. - 1., 1. - b.g * 2., 0. ); m.n.z = sqrt( max( .05, 1. - dot( m.n.xy, m.n.xy ) ) ); m.h = b.b; return m; }
mat3 repere( vec3 N, vec2 uv ) { vec3 q0 = - dFdx( vViewPosition ), q1 = - dFdy( vViewPosition ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv ); vec3 a = cross( q1, N ), b = cross( N, q0 ), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ), s = d == 0. ? 0. : inversesqrt( d ); return mat3( T * s, B * s, N ); }
// Parallaxe par occlusion : le rayon du regard descend dans le relief au lieu de rester à la surface.
vec2 creuser( vec2 uv, float k, vec2 dx, vec2 dy, vec3 V, vec2 prof ) { float n = floor( mix( 22., 9., clamp( V.z, 0., 1. ) ) ), pas = 1. / n, z = 1., h = textureGrad( tRel, vec3( uv, k ), dx, dy ).b, hp = h; vec2 d = V.xy / max( V.z, .22 ) * prof * pas; for ( int i = 0; i < 22; i ++ ) { if ( h >= z ) break; hp = h; z -= pas; uv -= d; h = textureGrad( tRel, vec3( uv, k ), dx, dy ).b; } float a = h - z, b = z + pas - hp; return uv + d * clamp( a / max( a + b, 1e-4 ), 0., 1. ); }
vec2 al22( vec2 p ) { return fract( sin( vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); }
vec2 ronds( vec2 p ) { vec2 g = vec2( 0. ); for ( int i = 0; i < 2; i ++ ) { vec2 q = p * ( 3.1 + float( i ) * 1.7 ) + float( i ) * 7.3, c = floor( q ), h = al22( c ), f = fract( q ) - .5 - ( h - .5 ) * .5; float t = fract( temps * 1.35 + h.x * 7. ), d = length( f ), o = d - t * .42; g += f / max( d, .01 ) * sin( o * 60. ) * smoothstep( .07, 0., abs( o ) ) * ( 1. - t ); } return g; }
void saison( inout vec3 c, inout float r, inout vec3 n, float poro, float creux ) {
  float w = mouille * vExpo * smoothstep( -.5, .5, vNMonde.y ); c *= mix( 1., .56, w * poro ); r = mix( r, r * .42, w );
  if ( neige > .01 ) { float s = smoothstep( .30, .62, vNMonde.y + ( texture2D( bruitTex, vMonde.xz * .23 ).g - .5 ) * .5 + ( creux - .5 ) * .12 ) * smoothstep( 0., .5, neige * 1.4 - ( 1. - creux ) * .4 ) * vExpo; c = mix( c, vec3( .80, .84, .90 ) * ( .92 + .1 * creux ), s ); r = mix( r, .72, s ); gLisse = s; gTranslu *= 1. - s; } }`;
const DIRECT = [['float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'if ( directLight.color.r + directLight.color.g + directLight.color.b < 1e-5 ) return; float brutNL = dot( geometryNormal, directLight.direction ), dotNL = saturate( brutNL );'],
  ['reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', `reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
	reflectedLight.directDiffuse += directLight.color * gTranslu * ( .30 * saturate( - brutNL ) + .75 * pow( saturate( dot( - directLight.direction, geometryViewDir ) ), 3. ) ); // lumière qui traverse les feuilles
	reflectedLight.directDiffuse += directLight.color * gPeau * vec3( .30, .10, .055 ) * max( 0., saturate( ( brutNL + .45 ) / 1.45 ) - dotNL ) * material.diffuseContribution; // peau : la lumière déborde dans l'ombre, en rouge`]];
const CORPS = {
  // Pièces de charpente et de maçonnerie : couche et coordonnées en mètres données par sommet
  forme: `float k = floor( vCouche + .5 ); vec2 ta = TAI[ int( k ) ], uvm = vUm / ta, dx = dFdx( uvm ), dy = dFdy( uvm ); mat3 tb = repere( normal, vUm ); float dist = length( vViewPosition );
#ifdef POM
if ( k > 6.5 && k < 8.5 && dist < 17. ) { vec3 V = normalize( vViewPosition ); uvm = creuser( uvm, k, dx, dy, vec3( dot( tb[ 0 ], V ), dot( tb[ 1 ], V ), dot( tb[ 2 ], V ) ), vec2( .055 ) / ta * smoothstep( 17., 9., dist ) ); }
#endif
Mat m = lire( k, uvm, dx, dy ); vec4 gr = texture2D( bruitTex, vec2( vMonde.x + vMonde.z, vMonde.y * ( k == 5. ? .16 : 1. ) ) * .11 ); diffuseColor.rgb *= mix( vec3( 1. ), m.c, k == 5. ? .55 : 1. ) * ( .74 + .5 * gr.g ); roughnessFactor = m.r; gAO = mix( .45, 1., smoothstep( .0, .55, m.h ) );
if ( k == 0. || k == 9. ) diffuseColor.rgb = mix( diffuseColor.rgb, m.c * vec3( .13, .15, .06 ), smoothstep( .58, .80, gr.r * .6 + gr.g * .5 ) * smoothstep( .2, .7, vNMonde.y ) * ( k == 9. ? .5 : .75 ) );
saison( diffuseColor.rgb, roughnessFactor, normal, k == 0. ? .8 : 1., m.h );
#ifdef RELIEF
normal = normalize( tb * vec3( m.n.xy * ( 1. - gLisse * .7 ) * smoothstep( 90., 30., dist ), m.n.z ) );
#endif`,
  // Objets à palette de couleurs : bois sur les bruns, pierre et métal sur le reste, projetés selon la face
  atlas: `vec3 cb = diffuseColor.rgb, an = abs( vNLoc ); vec2 q, dx, dy; vec3 px = dFdx( vLoc ), py = dFdy( vLoc ); if ( an.y > an.x && an.y > an.z ) { q = vLoc.xz; dx = px.xz; dy = py.xz; } else if ( an.x > an.z ) { q = vLoc.yz; dx = px.yz; dy = py.yz; } else { q = vLoc.yx; dx = px.yx; dy = py.yx; }
float brun = smoothstep( 1.25, 1.7, cb.r / max( cb.b, .004 ) ) * step( cb.g, cb.r ), sat = max( max( cb.r, cb.g ), cb.b ) - min( min( cb.r, cb.g ), cb.b ), gris = smoothstep( .10, .04, sat ), k = brun > .5 ? 6. : gris > .5 ? 0. : 5.; cb = mix( cb, vec3( dot( cb, vec3( .3, .59, .11 ) ) ) * vec3( 1.42, .94, .56 ), brun * .62 ); diffuseColor.rgb = cb; vec2 ta = TAI[ int( k ) ]; Mat m = lire( k, q / ta, dx / ta, dy / ta );
diffuseColor.rgb *= mix( vec3( 1. ), m.c, k == 5. ? .45 : .8 ) * .92; roughnessFactor = mix( m.r, 1., k == 5. ? .6 : 0. ); gAO = mix( .7, 1., m.h ); saison( diffuseColor.rgb, roughnessFactor, normal, .9, m.h );
#ifdef RELIEF
{ mat3 tb = repere( normal, q ); normal = normalize( tb * vec3( m.n.xy * .8 * ( 1. - gLisse ), m.n.z ) ); }
#endif`,
  perso: `{ vec3 c = diffuseColor.rgb; float t = c.r - c.b, l = dot( c, vec3( .3, .6, .1 ) ); gPeau = smoothstep( .12, .24, t ) * smoothstep( .28, .42, l ) * smoothstep( 1.02, 1.15, c.r / max( c.g, .01 ) ) * smoothstep( .13, .2, c.b ); roughnessFactor = mix( .86, .55, gPeau ); Mat m = lire( 5., vLoc.xy * 1.9 + vLoc.z, dFdx( vLoc.xy ) * 1.9, dFdy( vLoc.xy ) * 1.9 ); diffuseColor.rgb *= mix( mix( vec3( 1. ), m.c, .35 ), vec3( 1. ), gPeau ); vec3 sec = diffuseColor.rgb; saison( diffuseColor.rgb, roughnessFactor, normal, .5, .2 ); if ( neige > .01 ) diffuseColor.rgb = mix( sec, diffuseColor.rgb, .22 ); gLisse = 0.; }`,
};
const PARS = { forme: { v: 'attribute vec2 uvm; attribute float couche; varying vec2 vUm; flat varying float vCouche;', c: 'vUm = uvm; vCouche = couche;', f: 'varying vec2 vUm; flat varying float vCouche;' }, atlas: { v: 'varying vec3 vLoc, vNLoc;', c: 'vLoc = position; vNLoc = normal;', f: 'varying vec3 vLoc, vNLoc;' }, perso: { v: 'varying vec3 vLoc;', c: 'vLoc = position;', f: 'varying vec3 vLoc;' } };
const registre = new Set(), drapeaux = {};
// o : genre (forme, atlas, perso) ou code libre : vPars, vNormale, vCorps, fPars, fCorps ; u : uniformes en plus ; sansMaison
export function habiller(mat, o) {
  const P = PARS[o.genre] || { v: o.vPars || '', c: '', f: o.fPars || '' }, corps = CORPS[o.genre] || o.fCorps; mat.defines = { ...mat.defines, ...drapeaux };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.u); let v = s.vertexShader.replace('#include <common>', `#include <common>\n${V_PARS}\n${P.v}`), f = s.fragmentShader; if (o.vNormale) v = v.replace('#include <beginnormal_vertex>', o.vNormale);
    v = v.replace('#include <begin_vertex>', (o.vCorps || '#include <begin_vertex>') + '\n' + P.c).replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 mo = vec4( transformed, 1. ); vec3 no = objectNormal;
      #ifdef USE_SKINNING
        no = ( skinMatrix * vec4( normal, 0. ) ).xyz;
      #endif
      #ifdef USE_INSTANCING
        mo = instanceMatrix * mo; no = mat3( instanceMatrix ) * no;
      #endif
      vMonde = ( modelMatrix * mo ).xyz; vNMonde = normalize( mat3( modelMatrix ) * no ); vExpo = ${o.sansMaison ? '1.' : 'dehors( vMonde + vNMonde * .17 )'}; }`);
    let direct = THREE.ShaderChunk.lights_physical_pars_fragment; for (const [a, b] of DIRECT) { if (!direct.includes(a)) throw new Error('Éclairage : repère absent, version de Three.js différente'); direct = direct.replace(a, b); }
    f = f.replace('#include <common>', `#include <common>\n${F_PARS}\n${P.f}`).replace('#include <lights_physical_pars_fragment>', direct)
      .replace('#include <normal_fragment_maps>', `{ ${corps}\n}`)
      .replace('#include <lights_fragment_end>', `irradiance *= gAO * mix( dedansAmb, 1., vExpo ); irradiance += vec3( .75, .85, 1. ) * eclair * vExpo; vec3 dRef = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix ); radiance += ${o.fReflet || 'reflet( dRef, material.roughness )'} * vExpo * gAO;\n#include <lights_fragment_end>`);
    // Un reflet infini deviendrait un point noir, puis un carré noir une fois étalé par le halo
    f = f.replace('#include <opaque_fragment>', `if ( any( isnan( outgoingLight ) ) || any( isinf( outgoingLight ) ) ) outgoingLight = vec3( .05 ); outgoingLight = clamp( outgoingLight, 0., 60. );\n#include <opaque_fragment>`);
    s.vertexShader = v; s.fragmentShader = f;
  };
  const cle = o.genre || o.cle; mat.customProgramCacheKey = () => 'mat:' + cle; registre.add(mat); return mat;
}
export const matiere = (o, m = {}) => habiller(new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, ...m }), o);
export function reglerMatieres(d, aniso = 4) { for (const t of [U.tCoul.value, U.tRel.value]) if (t && t.anisotropy !== aniso) { t.anisotropy = aniso; t.needsUpdate = true; } for (const k in d) if (d[k]) drapeaux[k] = ''; else delete drapeaux[k]; for (const m of registre) { for (const k in d) if (d[k]) m.defines[k] = ''; else delete m.defines[k]; m.needsUpdate = true; } }
