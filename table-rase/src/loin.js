// L'horizon : des milliers de gros blocs qui portent un dessin de blocs, triés parcelle par parcelle.
import * as THREE from 'three';
import { g } from './grid.js';
import { M, delta, NX, NZ } from './monde.js';
import { PW, PD, PAL } from './worlds.js';
import { U, LIGHT, VERRE, scene, lin, Q } from './gfx.js';
const CAPF = 30000; let me = null, A, B, C, cols = [], lv = -1, st = { x: 1e9, y: 0, z: 0, a: 0, b: 0, c: 0, f: 0 }; export const loin = { n: 0, on: true };
const VERT = `attribute vec4 aA, aB; attribute vec3 aC; varying vec3 vP, vN, vC; varying vec2 vS;
void main(){ vec3 p=vec3(aA.x+position.x*aB.x, aA.y+position.y*aB.y, aA.z+position.z*aB.z); vP=p; vN=normal; vC=aC; vS=vec2(aA.w,aB.w); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FRAG = () => `${LIGHT} ${VERRE} varying vec3 vP, vN, vC; varying vec2 vS; float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); }
void main(){ vec3 a=vC, n=vN, q=vP+vec3(200.), V=normalize(cameraPosition-vP); float ln=1., f, bv; vec2 id, e; vec3 u=abs(n.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.), w=n.y>.5?vec3(0.,0.,1.):vec3(0.,1.,0.);
  if(n.y>.5){ vec2 z=fwidth(q.xz), c=q.xz/vec2(4.,2.); c.x+=mod(floor(c.y),2.)*.5; f=1.-smoothstep(.35,1.1,max(z.x,z.y)); id=floor(c); e=(fract(c)-.5)*vec2(4.,2.); bv=min(2.-abs(e.x),1.-abs(e.y)); }
  else { float s=abs(n.x)>.5?q.z:q.x, y=vP.y/1.2, x=s/4.+mod(floor(y),2.)*.5; f=1.-smoothstep(.3,1.,max(fwidth(vP.y),fwidth(s))); id=vec2(floor(x),floor(y)); e=vec2(fract(x)-.5,fract(y)-.5)*vec2(4.,1.2); bv=min(2.-abs(e.x),.6-abs(e.y)); }
  a*=1.+(h2(id)-.5)*.2*f; ln=mix(.96,.5+.5*smoothstep(0.,.05,bv),f); float b=(1.-smoothstep(.02,.14,bv))*f; vec3 N=normalize(n+(u*(.02*(h2(id+3.)-.5))+w*(.02*(h2(id+7.)-.5)))*f);
  float nl=max(dot(n,uSun),0.); vec3 tn=mix(a,vec3(1.),.42), c=teint(a,1.)*(mix(uGnd,uSky,n.y*.35+.6)*.77*mix(.75,1.,vS.x)+uSunC*(nl*.6+.32)*vS.x); c=mix(c,tn*(uSky*.85+uSunC*(.25+nl*.6)*vS.x),b*.75); c+=(tn*.5+.5)*traits(dot(e,vec2(.22))+h2(id+5.)+dot(V,vec3(.9,.4,.7)))*(1.-b)*.2*f*vS.x; c=brille(c,N,V,vS.x,vS.x,.7)*ln; gl_FragColor=vec4(haze(outc(c),vP),1.); }`;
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
