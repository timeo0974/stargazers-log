// Rendu : étalonnage des couleurs, ombres qui suivent le joueur, résolution qui s'adapte à la machine.
import * as THREE from 'three';
// Étalonnage maison branché dans la correction de tons de Three.js : aucun passage plein écran en plus.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float l = dot( color, vec3( .2126, .7152, .0722 ) );
  color = max( mix( vec3( l ), color, .86 ), 0. );
  color = ( color * ( 2.51 * color + .03 ) ) / ( color * ( 2.43 * color + .59 ) + .14 );
  float k = dot( color, vec3( .2126, .7152, .0722 ) );
  color *= mix( vec3( .93, .97, 1.1 ), vec3( 1.045, 1.0, .945 ), smoothstep( .05, .7, k ) );
  return clamp( color, 0., 1. );
}`);
export const QUALITES = { basse: { px: .75, ombre: 1024, herbe: .35, portee: 30 }, moyenne: { px: 1, ombre: 2048, herbe: .7, portee: 42 }, haute: { px: 1.5, ombre: 2048, herbe: 1, portee: 55 } };
export class Rendu {
  constructor(toile) {
    this.r = new THREE.WebGLRenderer({ canvas: toile, antialias: true, powerPreference: 'high-performance' }); if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes('.86 ), 0.')) console.warn('étalonnage non branché');
    this.r.toneMapping = THREE.CustomToneMapping; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.info.autoReset = true;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(55, 1, .08, 900); this.facteur = 1; this.moy = 16; this.attente = 3; this.qualite = 'moyenne';
  }
  regler(q) { this.qualite = q; this.q = QUALITES[q]; this.facteur = 1; this.taille(); }
  taille() { const w = innerWidth || 1, h = innerHeight || 1; this.r.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.px) * this.facteur); this.r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  // Si la machine peine, baisser un peu la résolution ; la remonter quand elle a de la marge.
  adapter(ms) {
    if (ms > 200) return; this.moy += (ms - this.moy) * .04; if ((this.attente -= ms / 1000) > 0) return;
    if (this.moy > 24 && this.facteur > .55) { this.facteur = Math.max(.55, this.facteur - .1); this.attente = 2; this.taille(); } else if (this.moy < 14.5 && this.facteur < 1) { this.facteur = Math.min(1, this.facteur + .05); this.attente = 5; this.taille(); }
  }
  image() { this.r.render(this.scene, this.camera); }
}
