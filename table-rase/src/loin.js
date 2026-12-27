// L'horizon : des milliers de gros blocs qui portent un dessin de briques, triés parcelle par parcelle.
import * as THREE from 'three';
import { g } from './grid.js';
import { M, delta, NX, NZ } from './monde.js';
import { PW, PD, PAL } from './worlds.js';
import { U, LIGHT, scene, lin, Q } from './gfx.js';
const CAPF = 30000; let me = null, A, B, C, cols = [], lv = -1, st = { x: 1e9, y: 0, z: 0, a: 0, b: 0, c: 0, f: 0 }; export const loin = { n: 0, on: true };
const VERT = `attribute vec4 aA, aB; attribute vec3 aC; varying vec3 vP, vN, vC; varying vec2 vS;
void main(){ vec3 p=vec3(aA.x+position.x*aB.x, aA.y+position.y*aB.y, aA.z+position.z*aB.z); vP=p; vN=normal; vC=aC; vS=vec2(aA.w,aB.w); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FRAG = () => `${LIGHT} varying vec3 vP, vN, vC; varying vec2 vS; float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); }
void main(){ vec3 a=vC, n=vN, q=vP+vec3(200.); float ln=1., st=1.;
  if(n.y>.5){ vec2 w=fwidth(q.xz), c=q.xz/vec2(4.,2.); c.x+=mod(floor(c.y),2.)*.5; float f=1.-smoothstep(.35,1.1,max(w.x,w.y)), r=length(fract(q.xz)-.5); a*=1.+(h2(floor(c))-.5)*.16*f; vec2 e=min(fract(c),1.-fract(c))*vec2(4.,2.); ln=mix(.93,smoothstep(0.,.1,min(e.x,e.y)),f*.55); st=mix(.9,mix(1.,.72,smoothstep(.25,.31,r)*(1.-smoothstep(.34,.46,r)))*mix(1.,.8,smoothstep(.27,.36,length(fract(q.xz)-.5+uSun.xz*.22))),f); }
  else { float s=abs(n.x)>.5?q.z:q.x, y=vP.y/1.2, u=s/4.+mod(floor(y),2.)*.5; float f=1.-smoothstep(.3,1.,max(fwidth(vP.y),fwidth(s))); a*=1.+(h2(vec2(floor(u),floor(y)))-.5)*.16*f; vec2 e=vec2(min(fract(u),1.-fract(u))*4.,min(fract(y),1.-fract(y))*1.2); ln=mix(.94,smoothstep(0.,.09,min(e.x,e.y)),f*.6); }
  float nl=max(dot(n,uSun),0.); vec3 c=a*(mix(uGnd,uSky,n.y*.5+.5)*.6*mix(.75,1.,vS.x)+uSunC*nl*vS.x*st*1.02)*mix(.62,1.,ln); gl_FragColor=vec4(haze(outc(c),vP),1.); }`;
export function initLoin() {
  const P = [], N = [], I = [], f = (a, b, c, d, n) => { const o = P.length / 3; for (const v of [a, b, c, d]) { P.push(...v); N.push(...n); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }; f([0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0], [0, 1, 0]); f([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]); f([1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, -1]); f([1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 0]); f([0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], [-1, 0, 0]);
  const G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setIndex(I); const mk = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(CAPF * k), k); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(n, a); return a; }; A = mk('aA', 4); B = mk('aB', 4); C = mk('aC', 3); G.instanceCount = 0;
  me = new THREE.Mesh(G, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG(), uniforms: U, defines: { STEPS: 0 } })); me.frustumCulled = false; me.renderOrder = 3; scene.add(me); cols = PAL.map(p => lin(p.c));
}
/** Couleur d'un bloc ; au-delà de 64, mélange de deux couleurs (des fenêtres vues de loin). */
const mix = new Map(), teinte = c => { if (c < 64) return cols[c]; let m = mix.get(c); if (!m) { const a = cols[c % 64], b = cols[(c / 64 | 0) - 1]; mix.set(c, m = a.map((v, i) => v * .45 + b[i] * .55)); } return m; };
/** Envoie les parcelles lointaines qui sont dans le champ, de la plus proche à la plus éloignée. */
let order = [], oV = -1; export function siftFar(cam) {
  if (!me) return; if (!M.on) { me.visible = false; return; } const e = cam.matrixWorld.elements, px = e[12], py = e[13], pz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], lim = [760, 620, 470, 330][Q.lvl];
  if (oV === M.farV && lv === Q.lvl && (px - st.x) ** 2 + (py - st.y) ** 2 + (pz - st.z) ** 2 < 1 && fx * st.a + fy * st.b + fz * st.c > .9995 && Math.abs(st.f - cam.fov) < 1) return; lv = Q.lvl; Object.assign(st, { x: px, y: py, z: pz, a: fx, b: fy, c: fz, f: cam.fov });
  if (oV !== M.farV) { oV = M.farV; order = [...M.far.values()].map(f => { const [a, b] = delta(f.px, f.pz); f.x = (a - .5) * PW; f.z = (b - .5) * PD; f.D = Math.hypot(a * PW, b * PD); return f; }).filter(f => Math.abs(f.x + PW / 2) > g.W / 2 || Math.abs(f.z + PD / 2) > g.D / 2).sort((a, b) => a.D - b.D); }
  const tv = Math.tan(cam.fov * Math.PI / 360) * 1.04, th = tv * cam.aspect, rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6], kh = Math.hypot(1, th), kv = Math.hypot(1, tv), a = A.array, b = B.array, c = C.array; let n = 0;
  for (const f of order) {
    if (f.D > lim) break; const x = f.x + PW / 2 - px, y = f.hi / 2 - py, z = f.z + PD / 2 - pz, r = 29 + f.hi / 2, d = x * fx + y * fy + z * fz; if (d < -r) continue; const p = Math.abs(x * rx + y * ry + z * rz), q = Math.abs(x * ux + y * uy + z * uz); if (p > d * th + r * kh || q > d * tv + r * kv) continue; const D = f.d; if (n + f.n > CAPF) break;
    for (let i = 0; i < D.length; i += 8, n++) { const j = n * 4, k = n * 3, K = teinte(D[i + 6]); a[j] = D[i] + f.x; a[j + 1] = D[i + 4]; a[j + 2] = D[i + 1] + f.z; a[j + 3] = D[i + 7]; b[j] = D[i + 2]; b[j + 1] = D[i + 5] - D[i + 4]; b[j + 2] = D[i + 3]; c[k] = K[0]; c[k + 1] = K[1]; c[k + 2] = K[2]; }
  }
  loin.n = n; me.geometry.instanceCount = n; me.visible = n > 0; if (n) for (const [q, k] of [[A, 4], [B, 4], [C, 3]]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * k); q.needsUpdate = true; }
}
