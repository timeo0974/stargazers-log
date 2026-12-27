// Rendu. « Rapide » dessine directement à l'écran. Les deux autres qualités passent par une image HDR :
// occlusion et lumière rebondie, brume volumétrique, reflet de la rivière, halo lumineux, étalonnage.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { reglerMatieres } from './matieres.js';
// Étalonnage de la qualité Rapide, branché dans la correction de tons de Three.js : aucun passage plein écran.
const COURBE = `vec3 courbe( vec3 c ) { return ( c * ( 2.51 * c + .03 ) ) / ( c * ( 2.43 * c + .59 ) + .14 ); }`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
${COURBE}
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float l = dot( color, vec3( .2126, .7152, .0722 ) );
  color = mix( color, vec3( l ) * vec3( 1.10, .985, .86 ), smoothstep( .7, 4.5, l ) * .7 ); color = courbe( max( mix( vec3( l ), color, .9 ), 0. ) );
  float k = dot( color, vec3( .2126, .7152, .0722 ) );
  color *= mix( vec3( .93, .97, 1.1 ), vec3( 1.045, 1.0, .945 ), smoothstep( .05, .7, k ) );
  return clamp( color, 0., 1. );
}`);
// px : résolution ; ombre : côté d'une carte ; arbres : distances des niveaux de détail ; details : distance des tuiles une à une
export const QUALITES = {
  basse: { px: .75, ombre: 1024, cascade: false, herbe: .35, portee: 30, arbres: [12, 44], details: 26, hdr: false, aniso: 1, matieres: { RELIEF: false, POM: false }, particules: .4 },
  moyenne: { px: 1, ombre: 1536, cascade: true, loinOmbre: 75, herbe: .7, portee: 42, arbres: [26, 58], details: 42, hdr: true, msaa: 2, ao: 8, brume: 16, miroir: .34, aniso: 2, matieres: { RELIEF: true, POM: true }, particules: .75 },
  haute: { px: 1.5, ombre: 2048, cascade: true, loinOmbre: 95, herbe: 1, portee: 55, arbres: [38, 74], details: 62, hdr: true, msaa: 4, ao: 14, brume: 28, miroir: .5, aniso: 6, matieres: { RELIEF: true, POM: true }, particules: 1 },
};
const PLEIN = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4( position.xy, 0., 1. ); }', HF = { type: THREE.HalfFloatType, depthBuffer: false };
const PROF = `uniform sampler2D tProf; uniform vec4 vue; // tan x, tan y, proche, loin
float loin( vec2 q ) { float d = texture2D( tProf, q ).r; return vue.z * vue.w / ( vue.w - d * ( vue.w - vue.z ) ); }
vec3 lieu( vec2 q ) { float z = loin( q ); return vec3( ( q * 2. - 1. ) * vue.xy * z, - z ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }`;
const passe = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: PLEIN, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o });
export class Rendu {
  constructor(toile) {
    this.r = new THREE.WebGLRenderer({ canvas: toile, antialias: true, powerPreference: 'high-performance' }); if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes('courbe')) console.warn('étalonnage non branché');
    this.r.toneMapping = THREE.CustomToneMapping; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(55, 1, .08, 900); this.facteur = 1; this.moy = 16; this.attente = 3; this.qualite = 'moyenne'; this.quad = new FullScreenQuad(); this.sans = new Set((new URLSearchParams(location.search).get('sans') || '').split(',')); this.no = 0;
    // Réglages d'image tenus à jour par le ciel : exposition, teintes des ombres et des clairs, saturation, contraste, vignette
    this.image_ = { expo: 1, ombres: new THREE.Color(1, 1, 1), clairs: new THREE.Color(1, 1, 1), sat: 1, contraste: 1, vignette: .3, halo: .5 }; this.brume = { densite: .01, base: 0, chute: .2, soleil: new THREE.Color(), ambiance: new THREE.Color(), dir: new THREE.Vector3(0, 1, 0), poussiere: 0 }; this.lampes = []; this.sol = null; this.eau = null;
    this.preparer();
  }
  preparer() {
    const U = this.u = { tCoul: { value: null }, tProf: { value: null }, vue: { value: new THREE.Vector4() }, px: { value: new THREE.Vector2() }, no: { value: 0 } };
    // Occlusion ambiante et lumière rebondie : chaque point regarde ses voisins à l'écran ; ceux qui le masquent lui renvoient leur couleur.
    this.mAO = passe({ ...U, fort: { value: 1.25 } }, `varying vec2 u; uniform sampler2D tCoul; uniform vec2 px; uniform float fort; ${PROF}
      void main() { vec3 P = lieu( u ); if ( P.z < -70. ) { gl_FragColor = vec4( 0., 0., 0., 1. ); return; } vec3 a = lieu( u + vec2( px.x, 0. ) ) - P, b = P - lieu( u - vec2( px.x, 0. ) ), c = lieu( u + vec2( 0., px.y ) ) - P, d = P - lieu( u - vec2( 0., px.y ) ); vec3 N = normalize( cross( abs( a.z ) < abs( b.z ) ? a : b, abs( c.z ) < abs( d.z ) ? c : d ) );
        float R = mix( .75, 2.2, smoothstep( 4., 40., - P.z ) ), re = min( R / ( - P.z * vue.y ) * .5, .16 ), ph = ign( gl_FragCoord.xy ) * 6.2832, occ = 0.; vec3 reb = vec3( 0. ); vec2 asp = vec2( vue.y / vue.x, 1. ); P += N * .012 * - P.z * .12;
        for ( int i = 0; i < NB; i ++ ) { float f = ( float( i ) + .5 ) / float( NB ), g = ph + float( i ) * 2.39996; vec2 q = u + vec2( cos( g ), sin( g ) ) * sqrt( f ) * re * asp; vec3 D = lieu( q ) - P; float d2 = dot( D, D ), nd = dot( D, N ) * inversesqrt( d2 + 1e-5 ), at = max( 0., 1. - d2 / ( R * R ) ), w = max( 0., nd - .08 ) * at; occ += w; reb += min( texture2D( tCoul, q ).rgb, vec3( 3. ) ) * w; }
        gl_FragColor = vec4( reb / float( NB ) * 1.6, clamp( 1. - occ * 2.2 * fort / float( NB ), 0., 1. ) ); }`, { defines: { NB: 10 } });
    // Brume volumétrique : on avance dans l'air le long du regard et on demande à la carte d'ombres si le soleil passe.
    this.mBr = passe({ ...U, inv: { value: new THREE.Matrix4() }, oeil: { value: new THREE.Vector3() }, carte: { value: null }, mOmbre: { value: [new THREE.Matrix4(), new THREE.Matrix4()] }, casc: { value: [new THREE.Vector4(), new THREE.Vector4()] }, dens: { value: new THREE.Vector4() }, soleil: { value: new THREE.Color() }, ambiance: { value: new THREE.Color() }, dir: { value: new THREE.Vector3() }, temps: { value: 0 }, lampP: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, lampC: { value: Array.from({ length: 6 }, () => new THREE.Color()) } }, `varying vec2 u; precision highp sampler2DShadow; uniform sampler2DShadow carte; uniform mat4 inv, mOmbre[ 2 ]; uniform vec4 casc[ 2 ], dens, lampP[ 6 ]; uniform vec3 oeil, soleil, ambiance, dir, lampC[ 6 ]; uniform float temps; ${PROF}
      float bv( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); vec4 h = vec4( 0., 1., 57., 58. ) + dot( i, vec3( 1., 57., 113. ) ); vec4 a = fract( sin( h ) * 43758.5453 ), b = fract( sin( h + 113. ) * 43758.5453 ); vec4 c = mix( a, b, f.z ); return mix( mix( c.x, c.y, f.x ), mix( c.z, c.w, f.x ), f.y ); }
      float passe_( vec3 p, float z ) { int k = z < casc[ 0 ].y ? 0 : 1; if ( z > casc[ 1 ].y ) return 1.; vec4 q = mOmbre[ k ] * vec4( p, 1. ); q.xyz /= q.w; return texture( carte, vec3( q.xy, q.z - .0008 ) ); }
      void main() { float z = loin( u ), fin = min( z, PORTEE ); vec3 v = vec3( ( u * 2. - 1. ) * vue.xy, - 1. ), d = ( inv * vec4( v, 0. ) ).xyz; float L = length( d ); d /= L; fin *= L; float pas = fin / float( NB ), t = pas * ign( gl_FragCoord.xy ), Tr = 1.; vec3 S = vec3( 0. ); float mu = dot( d, dir ), g = .62, ph = ( 1. - g * g ) / pow( 1. + g * g - 2. * g * mu, 1.5 ) * .085 + .035;
        for ( int i = 0; i < NB; i ++ ) { vec3 p = oeil + d * t; float n = dens.x * exp( - max( 0., p.y - dens.y ) * dens.z ) * ( .45 + 1.1 * bv( p * vec3( .16, .3, .16 ) + vec3( temps * .12, 0., temps * .05 ) ) ) + dens.w; float a = 1. - exp( - n * pas ); S += Tr * a * ( soleil * ph * passe_( p, t / L ) * 4.2 + ambiance ); Tr *= 1. - a; t += pas; }
        for ( int i = 0; i < 6; i ++ ) { if ( lampP[ i ].w < .01 ) continue; vec3 q = oeil - lampP[ i ].xyz; float b = dot( d, q ), s = inversesqrt( max( .02, dot( q, q ) - b * b ) ); S += lampC[ i ] * lampP[ i ].w * s * ( atan( ( min( z * L, 90. ) + b ) * s ) - atan( b * s ) ) * ( .0016 + dens.x * .16 ); }
        gl_FragColor = vec4( S, Tr ); }`, { defines: { NB: 24, PORTEE: '70.' } });
    this.mFlou = passe({ ...U, tSrc: { value: null } }, `varying vec2 u; uniform sampler2D tSrc; uniform vec2 px; ${PROF} void main() { float z = loin( u ), W = 0.; vec4 c = vec4( 0. ); for ( int i = 0; i < 4; i ++ ) for ( int j = 0; j < 4; j ++ ) { vec2 q = u + ( vec2( float( i ), float( j ) ) - 1.5 ) * px; float w = 1. / ( .02 + abs( loin( q ) - z ) / z ); c += texture2D( tSrc, q ) * w; W += w; } gl_FragColor = c / W; }`);
    this.mBas = passe({ tSrc: { value: null }, px: U.px, un: { value: 0 } }, `varying vec2 u; uniform sampler2D tSrc; uniform vec2 px; uniform float un; vec3 s( vec2 o ) { vec3 c = min( texture2D( tSrc, u + o * px ).rgb, vec3( 24. ) ); if ( any( isnan( c ) ) ) c = vec3( 0. ); if ( un > .5 ) { float l = max( c.r, max( c.g, c.b ) ); c *= smoothstep( .75, 2.2, l ) / ( 1. + l * .12 ); } return c; } void main() { gl_FragColor = vec4( ( s( vec2( -1. ) ) + s( vec2( 1., -1. ) ) + s( vec2( -1., 1. ) ) + s( vec2( 1. ) ) ) * .25, 1. ); }`);
    this.mHaut = passe({ tSrc: { value: null }, px: U.px }, `varying vec2 u; uniform sampler2D tSrc; uniform vec2 px; void main() { vec3 c = texture2D( tSrc, u ).rgb * 4.; for ( int i = 0; i < 4; i ++ ) { float a = float( i ) * 1.5708; vec2 d = vec2( cos( a ), sin( a ) ); c += texture2D( tSrc, u + d * px ).rgb * 2. + texture2D( tSrc, u + vec2( d.x - d.y, d.x + d.y ) * px ).rgb; } gl_FragColor = vec4( c / 16. * .92, 1. ); }`, { blending: THREE.AdditiveBlending });
    this.mFin = passe({ ...U, tAO: { value: null }, tBr: { value: null }, tHalo: { value: null }, pxD: { value: new THREE.Vector2() }, expo: { value: 1 }, ombres: { value: this.image_.ombres }, clairs: { value: this.image_.clairs }, regl: { value: new THREE.Vector4() }, options: { value: new THREE.Vector3(1, 1, 1) } }, `varying vec2 u; uniform sampler2D tCoul, tAO, tBr, tHalo; uniform vec2 pxD; uniform float expo, no; uniform vec3 ombres, clairs, options; uniform vec4 regl; ${PROF} ${COURBE}
      void main() { vec3 c = texture2D( tCoul, u ).rgb; float z = loin( u ), W = 0.; vec4 ao = vec4( 0. ), br = vec4( 0. ); vec2 b = ( floor( u / pxD - .5 ) + .5 ) * pxD, f = fract( u / pxD - .5 ); // la demi-résolution est relue sans déborder des silhouettes
        for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( float( i & 1 ), float( i >> 1 ) ), q = b + o * pxD, k = mix( 1. - f, f, o ); float w = ( k.x * k.y + .001 ) / ( .012 + abs( loin( q ) - z ) / z ); ao += texture2D( tAO, q ) * w; br += texture2D( tBr, q ) * w; W += w; } ao /= W; br /= W;
        if ( options.x > .5 ) { float l = dot( c, vec3( .3, .6, .1 ) ), k = mix( 1., ao.a, smoothstep( 70., 35., z ) ); vec3 al = c / max( l, .02 ); c = c * mix( k, 1., smoothstep( .8, 3., l ) * .6 ) + ao.rgb * min( al, vec3( 2. ) ) * .42 * smoothstep( 70., 35., z ); }
        if ( options.y > .5 ) c = c * br.a + br.rgb; if ( options.z > .5 ) c += texture2D( tHalo, u ).rgb * regl.w; if ( any( isnan( c ) ) ) c = vec3( .05 ); c *= expo;
        float l = dot( c, vec3( .2126, .7152, .0722 ) ); c = mix( c, vec3( l ) * vec3( 1.10, .985, .86 ), smoothstep( .7, 4.5, l ) * .7 ); c = max( mix( vec3( l ), c, regl.x ), 0. ); c = courbe( pow( c / .35, vec3( regl.y ) ) * .35 ); float k = dot( c, vec3( .2126, .7152, .0722 ) ); c *= mix( ombres, clairs, smoothstep( .04, .62, k ) );
        vec2 d = ( u - .5 ) * vec2( 1.1, .95 ); c *= 1. - regl.z * smoothstep( .18, .62, dot( d, d ) * 2. ); c = clamp( c, 0., 1. ); c = mix( c * 12.92, 1.055 * pow( c, vec3( .41667 ) ) - .055, step( .0031308, c ) ); gl_FragColor = vec4( c + ( ign( gl_FragCoord.xy + no * 5.588 ) - .5 ) / 160., 1. ); }`);
  }
  regler(q) {
    this.qualite = q; this.q = QUALITES[q]; if (this.q.hdr && !this.r.extensions.has('EXT_color_buffer_float') && !this.r.extensions.has('EXT_color_buffer_half_float')) this.q = { ...this.q, hdr: false }; // carte graphique sans image HDR : dessin direct
    this.facteur = 1; reglerMatieres(this.q.matieres, this.q.aniso); this.cible?.dispose(); this.cible?.depthTexture?.dispose(); this.cible = null; if (this.q.hdr) { this.mAO.defines.NB = this.q.ao; this.mBr.defines.NB = this.q.brume; this.mAO.needsUpdate = this.mBr.needsUpdate = true; this.cible = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.msaa, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }); if (!this.demi) { const f = () => new THREE.WebGLRenderTarget(4, 4, HF); this.demi = { ao: f(), ao2: f(), br: f(), br2: f() }; this.halo = Array.from({ length: 5 }, f); this.miroir = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); } } this.taille();
  }
  taille() {
    const w = innerWidth || 1, h = innerHeight || 1; this.r.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.px) * this.facteur); this.r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (!this.cible) return;
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), t = (c, k) => c.setSize(Math.max(2, Math.ceil(s.x * k)), Math.max(2, Math.ceil(s.y * k))); t(this.cible, 1); for (const k in this.demi) t(this.demi[k], .5); this.halo.forEach((c, i) => t(c, .5 ** (i + 1))); t(this.miroir, this.q.miroir);
  }
  // Si la machine peine, baisser un peu la résolution ; la remonter quand elle a de la marge.
  adapter(ms) {
    if (ms > 200) return; this.moy += (ms - this.moy) * .04; if ((this.attente -= ms / 1000) > 0) return;
    if (this.moy > 24 && this.facteur > .55) { this.facteur = Math.max(.55, this.facteur - .1); this.attente = 2; this.taille(); } else if (this.moy < 14.5 && this.facteur < 1) { this.facteur = Math.min(1, this.facteur + .05); this.attente = 5; this.taille(); }
  }
  dessiner(m, cible, src, k = 1) { const c = cible || this.cible; if (src) m.uniforms.tSrc.value = src.texture; if (cible) this.u.px.value.set(k / (src || cible).width, k / (src || cible).height); this.quad.material = m; this.r.setRenderTarget(cible); this.quad.render(this.r); return c; }
  // Scène renversée sous le niveau de l'eau, dans une petite image lue ensuite par la rivière
  reflechir() {
    const e = this.eau, C = this.camera, y = e.niveau, M = this.camM ||= new THREE.PerspectiveCamera(); if (!this.eauVisible()) { e.u.miroir.value = 0; return; } const p = C.getWorldPosition(new THREE.Vector3()), d = C.getWorldDirection(new THREE.Vector3());
    M.position.set(p.x, 2 * y - p.y, p.z); M.up.set(0, 1, 0); M.lookAt(p.x + d.x, 2 * y - p.y - d.y, p.z + d.z); M.near = C.near; M.far = 500; M.projectionMatrix.copy(C.projectionMatrix); M.updateMatrixWorld(); M.matrixWorldInverse.copy(M.matrixWorld).invert(); e.u.mMiroir.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(M.projectionMatrix).multiply(M.matrixWorldInverse);
    // Plan de coupe : rien de ce qui est sous l'eau n'entre dans le reflet
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y + .03).applyMatrix4(M.matrixWorldInverse), P = M.projectionMatrix.elements, c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), q = new THREE.Vector4((Math.sign(c.x) + P[8]) / P[0], (Math.sign(c.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); c.multiplyScalar(2 / c.dot(q)); P[2] = c.x; P[6] = c.y; P[10] = c.z + 1; P[14] = c.w; M.projectionMatrixInverse.copy(M.projectionMatrix).invert();
    const cache = e.cacher(), vu = cache.map(o => o.visible); cache.forEach(o => { o.visible = false; }); const om = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; this.r.setRenderTarget(this.miroir); this.r.clear(); this.r.render(this.scene, M); this.r.shadowMap.autoUpdate = om; cache.forEach((o, i) => { o.visible = vu[i]; }); e.u.tMiroir.value = this.miroir.texture; e.u.miroir.value = 1;
  }
  eauVisible() { const e = this.eau, p = this.camera.position; if (!e || this.sans.has('miroir') || e.dedans || p.y < e.niveau + .1) return false; const x = e.x(p.z); if (Math.abs(p.x - x) > 75) return false; const f = (this.fr ||= new THREE.Frustum()).setFromProjectionMatrix(this.mt ||= new THREE.Matrix4()), s = this.sp ||= new THREE.Sphere(); f.setFromProjectionMatrix(this.mt.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)); for (let z = p.z - 70; z <= p.z + 70; z += 10) { s.center.set(e.x(z), e.niveau, z); s.radius = 7; if (f.intersectsSphere(s)) return true; } return false; }
  image() {
    const r = this.r, I = this.image_; r.info.reset(); this.no = (this.no + 1) % 64; r.toneMappingExposure = I.expo; if (!this.q.hdr) { if (this.eau) this.eau.u.miroir.value = 0; r.setRenderTarget(null); r.render(this.scene, this.camera); return; }
    const C = this.camera, U = this.u, S = this.sans, ty = Math.tan(C.fov * Math.PI / 360); C.updateMatrixWorld(); if (this.eau && r.shadowMap.enabled && this.no > 1) this.reflechir(); r.setRenderTarget(this.cible); r.render(this.scene, C); U.tCoul.value = this.cible.texture; U.tProf.value = this.cible.depthTexture; U.vue.value.set(ty * C.aspect, ty, C.near, C.far); U.no.value = this.no;
    const D = this.demi, F = this.mFin.uniforms, ombre = this.sol?.isSunLight && this.sol.shadow.map; F.options.value.set(S.has('ao') ? 0 : 1, S.has('brume') || !ombre ? 0 : 1, S.has('halo') ? 0 : 1);
    if (F.options.value.x) { this.dessiner(this.mAO, D.ao); this.dessiner(this.mFlou, D.ao2, D.ao); }
    if (F.options.value.y) { const u = this.mBr.uniforms, B = this.brume, s = this.sol.shadow; u.inv.value.copy(C.matrixWorld); u.oeil.value.copy(C.position); u.carte.value = s.map.depthTexture; for (let i = 0; i < 2; i++) { u.mOmbre.value[i].copy(s.getMatrix(i)); u.casc.value[i].copy(s._cascadeData[i]); } u.dens.value.set(B.densite, B.base, B.chute, B.poussiere); u.soleil.value.copy(B.soleil); u.ambiance.value.copy(B.ambiance); u.dir.value.copy(B.dir); u.temps.value = this.temps?.value || 0; this.lampes.forEach((l, i) => { u.lampP.value[i].set(l.position.x, l.position.y, l.position.z, l.intensity); u.lampC.value[i].copy(l.color); }); this.dessiner(this.mBr, D.br); this.dessiner(this.mFlou, D.br2, D.br); }
    if (F.options.value.z) { const H = this.halo; this.mBas.uniforms.un.value = 1; this.dessiner(this.mBas, H[0], this.cible); this.mBas.uniforms.un.value = 0; for (let i = 1; i < H.length; i++) this.dessiner(this.mBas, H[i], H[i - 1]); const ac = r.autoClear; r.autoClear = false; for (let i = H.length - 1; i > 0; i--) this.dessiner(this.mHaut, H[i - 1], H[i]); r.autoClear = ac; }
    F.tAO.value = D.ao2.texture; F.tBr.value = D.br2.texture; F.tHalo.value = this.halo[0].texture; F.pxD.value.set(1 / D.ao.width, 1 / D.ao.height); F.expo.value = I.expo; F.regl.value.set(I.sat, I.contraste, I.vignette, I.halo * .16); this.dessiner(this.mFin, null);
  }
}
