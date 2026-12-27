// Rendu : briques instanciées triées selon la distance, ombres calculées sur la carte des hauteurs, ciel, sol, caméra, particules.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G, clamp, damp, lerp, rand, smooth } from './state.js';
import { g, TYPES, BH, K, cx, cy, cz, topAt } from './grid.js';
import { paint } from './drawings.js';
import { me } from './player.js';

export let renderer, scene, camera; export const view = { w: 1, h: 1, port: false, rem: 16 };
export const Q = { lvl: 0, dpr: 1, auto: true };
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const SUN = new THREE.Vector3(.42, .8, .34).normalize();
export const U = { uT: { value: 0 }, uSun: { value: SUN }, uH: { value: null }, uHS: { value: new THREE.Vector2(1, 1) }, uHM: { value: 1 }, uW: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 99, 0)) }, uBuild: { value: 99 }, uHi: { value: 0 }, uSky: { value: new THREE.Color('#dfeeff') }, uGnd: { value: new THREE.Color('#b9a18f') }, uSunC: { value: new THREE.Color('#fff3dc') }, uF: { value: new THREE.Vector4(0, 0, 1, 0) }, uFog: { value: new THREE.Vector4(1, 1, 1, 0) }, uShd: { value: 1 } };

/* ---------- morceaux de shader communs ---------- */
const LIGHT = `
uniform float uT; uniform vec3 uSun, uSky, uGnd, uSunC; uniform sampler2D uH; uniform vec2 uHS; uniform float uHM; uniform vec4 uFog; uniform float uShd;
vec3 haze(vec3 c, vec3 p){ float d=distance(p,cameraPosition); return mix(c,uFog.rgb,uFog.a*(1.-exp(-d*d*.00011))); }
float hAt(vec2 p, float l){ vec2 u=(p+uHS*.5)/uHS; if(l<.5){ if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return 0.; u=(floor(u*uHS)+.5)/uHS; } return textureLod(uH,u,l).r*uHM; }
float sunAt(vec3 p){ float s=1.;
#if STEPS > 0
  float t=.55; for(int i=0;i<STEPS;i++){ vec3 q=p+uSun*t; float h=hAt(q.xz,0.); s=min(s,1.-smoothstep(.05,.55+t*.12,h-q.y)); t*=1.75; }
#endif
  return mix(1.,s,uShd); }
float aoAt(vec3 p){ float a=max(0.,hAt(p.xz,1.8)-p.y)*.22+max(0.,hAt(p.xz,3.4)-p.y)*.1; return 1.-min(.62,a)*uShd; }
vec3 outc(vec3 c){ c=c*(1.+c*.12)/(1.+c*.28); return pow(clamp(c*1.1,0.,1.),vec3(.4545)); }
`;
const VERT = `
attribute vec4 aP; attribute vec4 aC; attribute vec3 aS;
#ifdef LOOSE
attribute vec4 aQ;
#else
uniform float uBuild; uniform vec4 uW[4]; uniform vec4 uF;
#endif
varying vec3 vP, vN, vL; varying vec4 vC; varying vec3 vS; varying vec4 vQ; varying float vR;
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){
  vec3 p=position; vL=p; vC=aC; vS=aS; vR=fract(aP.w);
#ifdef LOOSE
  p.y-=.6; p=rot(aQ,p*aP.w)+aP.xyz; vN=rot(aQ,normal); vQ=aQ;
#else
  float y=0.; if(uBuild<20.){ float d=length(aP.xz)*.022+fract(aP.w*7.3)*.35+aP.y*.035; float k=uBuild-d; y= k<.5 ? 34.*(1.-pow(max(k,0.)/.5,2.)) : 1.1*abs(sin((k-.5)*15.))*exp(-(k-.5)*9.); if(k<0.) y=400.; }
  for(int i=0;i<4;i++){ float d=distance(aP.xz,uW[i].xy), f=d-uW[i].z*30.; y+=uW[i].w*exp(-f*f*.09)*exp(-d*.045); }
  float fd=distance(aP.xz,uF.xy); y+=uF.w*exp(-fd*fd/(uF.z*uF.z));
  p+=aP.xyz; p.y+=y; vN=normal; vQ=vec4(0.,0.,0.,1.);
#endif
  vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const FRAG = `
${LIGHT}
uniform vec3 uE; uniform float uHi;
varying vec3 vP, vN, vL; varying vec4 vC; varying vec3 vS; varying vec4 vQ; varying float vR;
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.); }
void main(){
  vec4 qi=vec4(-vQ.xyz,vQ.w); vec3 n0=rot(qi,normalize(vN)), n=n0; float line=1., ao=1., stSh=1.;
  if(vS.z<.5){
    vec3 l=vec3(vL.x,vL.y-.6,vL.z), d=vec3(uE.x,.6,uE.z)-abs(l), t=1.-abs(n0); vec3 e=(1.-smoothstep(0.,.1,d))*step(.5,t); n=normalize(n0+sign(l)*e*.85);
    float m=min(min(t.x>.5?d.x:9.,t.y>.5?d.y:9.),t.z>.5?d.z:9.), w=fwidth(m)+.012; line=mix(smoothstep(0.,w*1.3,m-.008),.86,smoothstep(.16,.6,w));
    if(n0.y>.5){ vec2 c=fract(vL.xz+uE.xz)-.5; float r=length(c), r2=length(c+rot(qi,uSun).xz*.24); 
#ifdef FAR
      float fd=1.-smoothstep(.22,.7,length(fwidth(vL.xz))), q=smoothstep(.2,.29,r)*(1.-smoothstep(.29,.34,r)), in1=1.-smoothstep(.28,.31,r); n=normalize(n+vec3(c.x,0.,c.y)*q*4.*fd); ao*=mix(.93,mix(mix(.74,1.,smoothstep(.3,.43,r)),1.,in1),fd); stSh=mix(.9,max(in1,mix(.42,1.,smoothstep(.27,.34,r2))),fd);
#else
      ao*=mix(.74,1.,smoothstep(.27,.43,r)); stSh=mix(.42,1.,smoothstep(.27,.34,r2));
#endif
    }
  } else { float r=length(vS.xy); if(n0.y>.5) n=normalize(n0+vec3(vS.x,0.,vS.y)*smoothstep(.72,1.,r)*.9); else ao*=mix(.66,1.,clamp((vL.y-1.2)/.2,0.,1.)); }
  vec3 N=rot(vQ,n), G0=rot(vQ,n0), V=normalize(cameraPosition-vP), H=normalize(V+uSun);
  vec3 a=vC.rgb*(.94+.12*vR); float k=vC.w, gl=.5, em=0.; vec3 eC=vec3(0.);
  if(k>3.5){ a*=.85; gl=1.5; } else if(k>2.5){ a=hue(vP.x*.05+vP.z*.04+vP.y*.08-uT*.35+N.x*.12)*.8+.08; em=.42; eC=a; gl=1.2; }
  else if(k>1.5){ float p=.5+.5*sin(uT*7.+vR*9.); a=vec3(.02,.02,.026); em=1.; eC=vec3(1.6,.32,.03)*(vS.z>.5?.35+p*.9:.0)+vec3(.5,.06,.0)*(1.-line)*p; gl=1.1; }
  else if(k>.5){ a=vec3(1.,.62,.07); gl=2.4; }
  float sh=sunAt(vP+G0*.12)*stSh, A=ao*aoAt(vP+G0*.35), nl=max(dot(N,uSun),0.);
  vec3 c=a*(mix(uGnd,uSky,N.y*.5+.5)*.62*A+uSunC*nl*sh*1.02);
  float s=pow(max(dot(N,H),0.),64.)*sh+pow(max(dot(N,H),0.),10.)*.07*sh, f=pow(1.-max(dot(N,V),0.),4.);
  c+=uSunC*s*gl+uSky*f*.2*A*(k>.5&&k<1.5?2.5:1.);
  if(k>.5&&k<1.5){ vec3 r=reflect(-V,N); c+=vec3(1.,.72,.25)*(.5+.5*sin(r.x*7.+r.y*5.+uT*1.7))*.42*A; }
  if(k>3.5){ vec3 r=reflect(-V,N); c+=uSky*pow(.5+.5*sin(r.y*6.+r.x*3.),3.)*.22*A; }
  c=mix(c,eC,em*.62)+eC*em*.35; c*=mix(.5,1.,line);
#ifndef LOOSE
  c+=(vec3(1.)-c)*uHi*(.5+.5*sin(uT*8.))*.55;
#endif
  gl_FragColor=vec4(haze(outc(c),vP),1.);
}`;

/* ---------- géométrie d'une brique ---------- */
function brickGeo([w, d], SEG = 9) {
  const P = [], N = [], S = [], I = [], hx = w / 2 - .012, hz = d / 2 - .012; const quad = (a, b, c, e, n) => { const o = P.length / 3; for (const v of [a, b, c, e]) { P.push(...v); N.push(...n); S.push(0, 0, 0); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  quad([-hx, 1.19, hz], [hx, 1.19, hz], [hx, 1.19, -hz], [-hx, 1.19, -hz], [0, 1, 0]); quad([-hx, 0, hz], [hx, 0, hz], [hx, 1.19, hz], [-hx, 1.19, hz], [0, 0, 1]); quad([hx, 0, -hz], [-hx, 0, -hz], [-hx, 1.19, -hz], [hx, 1.19, -hz], [0, 0, -1]); quad([hx, 0, hz], [hx, 0, -hz], [hx, 1.19, -hz], [hx, 1.19, hz], [1, 0, 0]); quad([-hx, 0, -hz], [-hx, 0, hz], [-hx, 1.19, hz], [-hx, 1.19, -hz], [-1, 0, 0]); quad([-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz], [0, -1, 0]);
  const R = .305, T = 1.4; if (SEG) for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) { const X = a + .5 - w / 2, Z = b + .5 - d / 2, o = P.length / 3; for (let i = 0; i <= SEG; i++) { const q = i / SEG * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); P.push(X + c * R, 1.19, Z + s * R, X + c * R, T, Z + s * R); N.push(c, 0, s, c, 0, s); S.push(c, s, 1, c, s, 1); } for (let i = 0; i < SEG; i++) { const k = o + i * 2; I.push(k, k + 1, k + 3, k, k + 3, k + 2); } const m = P.length / 3; for (let i = 0; i < SEG; i++) { const q = i / SEG * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); P.push(X + c * R, T, Z + s * R); N.push(0, 1, 0); S.push(c, s, 1); } for (let i = 1; i < SEG - 1; i++) I.push(m, m + i + 1, m + i); }
  const G0 = new THREE.BufferGeometry(); G0.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G0.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G0.setAttribute('aS', new THREE.Float32BufferAttribute(S, 3)); G0.setIndex(I); return G0;
}
let base = null, low = null, flat = null, mats = []; const steps = () => [5, 4, 3, 0][Q.lvl];
function mat(t, loose, far) { const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...U, uE: { value: new THREE.Vector3(TYPES[t][0] / 2, BH, TYPES[t][1] / 2) } }, defines: { STEPS: steps(), ...(loose ? { LOOSE: 1 } : {}), ...(far ? { FAR: 1 } : {}) } }); mats.push(m); return m; }
const inst = (t, cap, geo, loose, far) => { const ge = new THREE.InstancedBufferGeometry(); for (const k in geo[t].attributes) ge.setAttribute(k, geo[t].attributes[k]); ge.setIndex(geo[t].index); const mk = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); ge.setAttribute(n, a); return a; }; const o = { P: mk('aP'), C: mk('aC'), Q: loose ? mk('aQ') : null, n: 0, cap }; const m = new THREE.Mesh(ge, mat(t, loose, far)); m.frustumCulled = false; o.m = m; ge.instanceCount = 0; scene.add(m); return o; };

/* ---------- briques posées : liste complète, puis tri par distance et par champ de vision ---------- */
let ST = null, DR = null, slot = null, LO = null, BI = null, stale = true; export const LCAP = 520;
const colors = []; export const colorOf = i => colors[g.col[i]];
g.onShow = i => { const o = ST[g.ty[i]]; slot[i] = o.n; o.ids[o.n++] = i; stale = true; };
g.onHide = i => { const o = ST[g.ty[i]], s = slot[i], l = --o.n; if (s !== l) { const j = o.ids[l]; o.ids[s] = j; slot[j] = s; } stale = true; };
const lc = { x: 1e9, y: 0, z: 0, a: 0, b: 0, c: 0, f: 0, q: -1 }; export const drawn = { n: 0, near: 0, mid: 0 };
/** Range chaque brique visible dans l'un des trois niveaux : tenons ronds, tenons à six pans, tenons peints. Ce qui est hors champ n'est pas envoyé. */
function sift() {
  const e = camera.matrixWorld.elements, px = e[12], py = e[13], pz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], mv = (px - lc.x) ** 2 + (py - lc.y) ** 2 + (pz - lc.z) ** 2, all = U.uBuild.value < 20 || cam.fp < 1;
  if (!stale && !all && mv < .5 && fx * lc.a + fy * lc.b + fz * lc.c > .9988 && Math.abs(lc.f - camera.fov) < 1 && lc.q === Q.lvl) return; stale = false; Object.assign(lc, { x: px, y: py, z: pz, a: fx, b: fy, c: fz, f: camera.fov, q: Q.lvl });
  const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect, rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6], k = view.h / 2 / tv, d0 = Q.lvl > 1 ? 0 : (k / [22, 27][Q.lvl]) ** 2, d1 = (k / [8, 9.5, 13, 18][Q.lvl]) ** 2, H = th * 1.03 + .06 * Math.hypot(1, th), V = tv * 1.03 + .06 * Math.hypot(1, tv); drawn.n = 0;
  for (const l of DR) for (const o of l) o.n = 0;
  for (let t = 0; t < ST.length; t++) { const { ids, n } = ST[t], A = DR[0][t], B = DR[1][t], C = DR[2][t];
    for (let s = 0; s < n; s++) { const i = ids[s], w = i * 8, x = BI[w] - px, y = BI[w + 1] + .6 - py, z = BI[w + 2] - pz; if (!all) { const f = x * fx + y * fy + z * fz; if (f < -4) continue; const a = x * rx + y * ry + z * rz; if (a > f * H + 4.6 || -a > f * H + 4.6) continue; const b = x * ux + y * uy + z * uz; if (b > f * V + 4.6 || -b > f * V + 4.6) continue; }
      const d = x * x + y * y + z * z, o = d < d0 ? A : d < d1 ? B : C, q = o.n++ * 4, P = o.P.array, K = o.C.array; P[q] = BI[w]; P[q + 1] = BI[w + 1]; P[q + 2] = BI[w + 2]; P[q + 3] = BI[w + 3]; K[q] = BI[w + 4]; K[q + 1] = BI[w + 5]; K[q + 2] = BI[w + 6]; K[q + 3] = BI[w + 7]; } }
  DR.forEach((l, q) => { let c = 0; for (const o of l) { if (o.n) for (const a of [o.P, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; c += o.n; } drawn.n += c; if (q === 0) drawn.near = c; if (q === 1) drawn.mid = c; });
}

/* ---------- briques libres : remplies par loose.js ---------- */
export const loose = { begin() { for (const o of LO) o.n = 0; }, put(t, x, y, z, s, qx, qy, qz, qw, col, k) { const o = LO[t]; if (o.n >= LCAP) return; const i = o.n++ * 4, p = o.P.array, q = o.Q.array, c = o.C.array; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; q[i] = qx; q[i + 1] = qy; q[i + 2] = qz; q[i + 3] = qw; c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; c[i + 3] = k; }, end() { for (const o of LO) { if (o.n) for (const a of [o.P, o.Q, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; } } };

/* ---------- sol et plateau ---------- */
const FV = `varying vec2 vU; varying vec3 vP, vN; void main(){ vU=uv; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*p; }`;
const FLOOR = `${LIGHT} uniform sampler2D uPic, uZ; uniform vec2 uZN; uniform float uAll; varying vec2 vU; varying vec3 vP, vN;
void main(){ float cd=distance(vP,cameraPosition), mo=1.-smoothstep(16.,44.,cd); vec2 tc=vU*uHS*2., tf=fract(tc); vec3 pc=mix(texture2D(uPic,vU).rgb,textureLod(uPic,(floor(tc)+.5)/(uHS*2.),1.).rgb,step(.02,mo)*step(.01,uFog.a)); pc=pow(pc,vec3(2.2)); vec2 tw=fwidth(tc)+.03, tg=smoothstep(vec2(0.),tw*1.4,min(tf,1.-tf)); float gro=mix(1.,mix(.72,1.,min(tg.x,tg.y)),mo*step(.01,uFog.a)); vec2 u=vec2(vU.x,1.-vU.y); float tz=textureLod(uZ,u,0.).r, on=tz>0.?clamp((uT-tz)*2.2,0.,1.):0.; on=max(on,uAll>0.?smoothstep(0.,.5,uAll*2.4-distance(vP.xz,vec2(0.))/max(uHS.x,uHS.y)*2.):0.);
  float g0=dot(pc,vec3(.3,.6,.1)); vec3 a=mix(mix(vec3(g0),pc,.55)*.5+.05,pc,on);
  vec3 p=vP; float sh=sunAt(p+vec3(0.,.05,0.)), A=aoAt(p+vec3(0.,.2,0.)); vec3 V=normalize(cameraPosition-p), H=normalize(V+uSun);
  a*=gro; vec3 c=a*(uSky*.6*A+uSunC*uSun.y*sh*.98); c+=uSunC*pow(max(H.y,0.),180.)*sh*(.1+.35*on)+uSky*pow(1.-V.y,3.)*.12*A*on;
  vec2 cell=fract(u*uZN); float band=(cell.x+cell.y)*.5, q=(uT-tz)*1.7-.25; if(tz>0.&&q<1.4) c+=vec3(1.)*exp(-pow((band-q)*7.,2.))*.75;
  if(uAll>0.){ float d=distance(vP.xz,vec2(0.))/max(uHS.x,uHS.y)*2.; c+=vec3(1.)*exp(-pow((d-uAll*2.4)*5.,2.))*.6; }
  gl_FragColor=vec4(haze(outc(c),vP),1.); }`;
const RIM = `${LIGHT} uniform vec3 uC; varying vec2 vU; varying vec3 vP, vN; void main(){ vec3 V=normalize(cameraPosition-vP), H=normalize(V+uSun); float sh=sunAt(vP+vN*.2); vec3 c=uC*(mix(uGnd,uSky,vN.y*.5+.5)*.62+uSunC*max(dot(vN,uSun),0.)*sh)+uSunC*pow(max(dot(vN,H),0.),50.)*.4*sh; gl_FragColor=vec4(haze(outc(c),vP),1.); }`;
let world = null, hTex, zTex; export const zones = { n: 0, nx: 0, nz: 0, s: 1, left: null };
export const floorU = { uPic: { value: null }, uZ: { value: null }, uZN: { value: new THREE.Vector2(1, 1) }, uAll: { value: 0 } };
export function buildScene(d) {
  if (world) { scene.remove(world); world.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); } for (const l of DR || []) for (const o of l) { scene.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose(); } mats = mats.filter(m => m.defines.LOOSE); hTex?.dispose(); zTex?.dispose(); floorU.uPic.value?.dispose();
  colors.length = 0; for (const p of g.pal) colors.push(lin(p.c)); const cnt = new Int32Array(TYPES.length); for (let i = 0; i < g.n; i++) if (g.st[i] !== 2) cnt[g.ty[i]]++; slot = new Int32Array(g.n); ST = TYPES.map((t, k) => ({ n: 0, ids: new Int32Array(Math.max(1, cnt[k])) })); DR = [base, low, flat].map((q, l) => TYPES.map((t, k) => { const o = inst(k, Math.max(1, cnt[k]), q, false, l === 2); o.m.renderOrder = l; return o; }));
  U.uShd.value = d.id === 'titre' ? .3 : 1; BI = new Float32Array(g.n * 8); for (let i = 0; i < g.n; i++) { const w = i * 8, C = colors[g.col[i]]; BI[w] = cx(i); BI[w + 1] = cy(i); BI[w + 2] = cz(i); BI[w + 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1; BI[w + 4] = C[0]; BI[w + 5] = C[1]; BI[w + 6] = C[2]; BI[w + 7] = g.kind[i]; if (g.st[i] === 1) g.onShow(i); }
  hTex = new THREE.DataTexture(new Uint8Array(g.W * g.D), g.W, g.D, THREE.RedFormat); hTex.magFilter = THREE.LinearFilter; hTex.minFilter = THREE.LinearMipmapLinearFilter; hTex.generateMipmaps = true; hTex.unpackAlignment = 1; U.uH.value = hTex; U.uHS.value.set(g.W, g.D); U.uHM.value = 255 / 5 * BH; g.dirty = true;
  zones.s = Math.max(8, Math.round(g.W / 9)); zones.nx = Math.ceil(g.W / zones.s); zones.nz = Math.ceil(g.D / zones.s); zones.n = zones.nx * zones.nz; zones.left = new Int32Array(zones.n); for (let z = 0; z < g.D; z++) for (let x = 0; x < g.W; x++) if (g.top[x + g.W * z]) zones.left[zoneOf(x, z)]++;
  zTex = new THREE.DataTexture(new Float32Array(zones.n), zones.nx, zones.nz, THREE.RedFormat, THREE.FloatType); zones.left.forEach((v, i) => { zTex.image.data[i] = v ? 0 : .001; }); zTex.needsUpdate = true; floorU.uZ.value = zTex; floorU.uZN.value.set(g.W / zones.s, g.D / zones.s); floorU.uAll.value = 0;
  const pic = new THREE.CanvasTexture(paint(d, 1280)); pic.anisotropy = 4; floorU.uPic.value = pic; world = new THREE.Group(); const f = new THREE.Mesh(new THREE.PlaneGeometry(g.W, g.D).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: FV, fragmentShader: FLOOR.replaceAll('uZ,u', 'uZ,u*uZN/vec2(' + zones.nx + '.,' + zones.nz + '.)'), uniforms: { ...U, ...floorU }, defines: { STEPS: steps() } })); mats.push(f.material); world.add(f);
  const B = (w, h, dd, x, y, z) => new THREE.BoxGeometry(w, h, dd).translate(x, y, z), W2 = g.W / 2, D2 = g.D / 2, r = 1.3, rm = new THREE.ShaderMaterial({ vertexShader: FV, fragmentShader: RIM, uniforms: { ...U, uC: { value: new THREE.Color(d.rim) } }, defines: { STEPS: 0 } }); mats.push(rm); rm.userData.fix = true;
  world.add(new THREE.Mesh(mergeGeometries([B(g.W + r * 2, 3.4, r, 0, -1, -D2 - r / 2 - .02), B(g.W + r * 2, 3.4, r, 0, -1, D2 + r / 2 + .02), B(r, 3.4, g.D + .04, -W2 - r / 2 - .02, -1, 0), B(r, 3.4, g.D + .04, W2 + r / 2 + .02, -1, 0)]), rm));
  scene.add(world); setSky(d);
  U.uSky.value.set(d.nuit ? '#c9c4ff' : '#e6f0ff'); U.uGnd.value.set(d.nuit ? '#6a5fb0' : '#c4a48f'); U.uSunC.value.set(d.nuit ? '#ffffff' : '#fff1d8');
}
export const zoneOf = (x, z) => (x / zones.s | 0) + zones.nx * (z / zones.s | 0);
export function zoneClean(k) { zTex.image.data[k] = Math.max(.01, U.uT.value); zTex.needsUpdate = true; }
export const zoneMid = k => [((k % zones.nx) + .5) * zones.s - g.W / 2, ((k / zones.nx | 0) + .5) * zones.s - g.D / 2];

/* ---------- ondes de choc dans les briques ---------- */
let wi = 0; export function wave(x, z, a) { const w = U.uW.value[wi++ & 3]; w.set(x, z, 0, a); }

/* ---------- ciel : dégradé, soleil ou étoiles, nuages en briques ---------- */
let sky = null, clouds = null; const SK = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uN: { value: 0 }, uSun: U.uSun, uT: U.uT };
function initSky() {
  sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: SK, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ vec4 v=inverse(projectionMatrix)*vec4(position.xy,1.,1.); d=mat3(inverse(viewMatrix))*(v.xyz/v.w); gl_Position=vec4(position.xy,.99999,1.); }', fragmentShader: `varying vec3 d; uniform vec3 uA,uB,uC,uSun; uniform float uN,uT; float h3(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
void main(){ vec3 n=normalize(d); vec3 c=n.y>0.?mix(uA,uB,smoothstep(0.,.75,n.y)):mix(uA,uC,smoothstep(0.,.55,-n.y)); float s=dot(n,uSun); if(uN<.5) c+=vec3(1.,.93,.75)*(smoothstep(.9965,.9975,s)*.8+pow(max(s,0.),24.)*.22);
 else { vec3 q=n*46., b=floor(q), f=fract(q)-.5; float r=h3(b); if(r>.86) c+=vec3(1.,.95,1.)*smoothstep(.16,.02,length(f-(vec3(h3(b+1.),h3(b+2.),h3(b+3.))-.5)*.6))*(.55+.45*sin(uT*2.+r*90.)); vec3 u=normalize(vec3(-.55,.42,-.72)); float e=dot(n,u); if(e>.95){ vec3 t=normalize(cross(vec3(0.,1.,0.),u)); vec2 p=vec2(dot(n,t),dot(n,cross(u,t)))/.312; float rr=length(p); vec3 g=mix(vec3(.12,.42,.85),vec3(.22,.68,.32),smoothstep(.05,.12,sin(p.x*5.+1.3)*sin(p.y*6.+p.x*2.)+sin(p.x*11.+p.y*7.)*.25)); g=mix(g,vec3(1.),smoothstep(.55,.75,sin(p.y*13.+sin(p.x*5.)*1.6)*.5+.5)*.55); g*=.35+.75*smoothstep(-.6,.7,dot(p,normalize(vec2(.6,.6)))); c=mix(c,g,smoothstep(1.,.985,rr)); c+=vec3(.35,.6,1.)*smoothstep(1.16,1.,rr)*smoothstep(.96,1.,rr)*.6; } } gl_FragColor=vec4(c,1.); }` })); sky.frustumCulled = false; sky.renderOrder = 4; scene.add(sky);
  const R = i => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v); }, L = []; let k = 1; for (let c = 0; c < 17; c++) { const a = c / 17 * 6.283 + R(k++) * .3, r = 190 + R(k++) * 130, y = c % 3 === 2 ? -70 + R(k++) * 40 : 22 + R(k++) * 95, n = 5 + (R(k++) * 5 | 0), sc = 4.5 + R(k++) * 3.5; for (let q = 0; q < n; q++) { const u = (q - n / 2) * 2.2 + R(k++), lv = q > 1 && q < n - 2 ? R(k++) * 2.2 | 0 : 0; for (let v = 0; v <= lv; v++) L.push([a, r, y + v * 1.2 * sc, u * sc, (R(k++) - .5) * 2.4 * sc, sc]); } }
  clouds = new THREE.InstancedMesh(flatStud(), new THREE.MeshLambertMaterial(), L.length); clouds.frustumCulled = false; const M = new THREE.Matrix4(), S = new THREE.Matrix4(); L.forEach(([a, r, y, u, v, sc], i) => { M.makeRotationY(-a).setPosition(Math.cos(a) * r, y, Math.sin(a) * r); S.makeRotationY(Math.PI / 2).scale(new THREE.Vector3(sc, sc, sc)).setPosition(v, 0, u); clouds.setMatrixAt(i, M.multiply(S)); }); scene.add(clouds);
}
const flatStud = () => { const q = brickGeo([4, 2], 8); q.deleteAttribute('aS'); return q; };
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); }, blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
function setSky(d) { const a = hex(d.bg[0]), b = hex(d.bg[1]), n = !!d.nuit, A = n ? blend(a, [.55, .45, .95], .25) : blend(a, [1, 1, 1], .42), B = n ? b : blend(b, a, .12), C = n ? b : blend(b, a, .35); SK.uA.value.setRGB(...A, THREE.LinearSRGBColorSpace); SK.uB.value.setRGB(...B, THREE.LinearSRGBColorSpace); SK.uC.value.setRGB(...C, THREE.LinearSRGBColorSpace); SK.uN.value = n ? 1 : 0; U.uFog.value.set(...A, 0); clouds.material.color.setRGB(...(n ? [.2, .16, .42] : blend(A, [1, 1, 1], .55))); clouds.material.emissive.setRGB(...(n ? [.02, .015, .06] : blend(A, [1, 1, 1], .3).map(v => v * v * .32))); }

/* ---------- caméra : vue d'ensemble (titre, arrivée, fin) et regard du joueur, avec un fondu entre les deux ---------- */
const OF = 34; export const cam = { x: 0, z: 0, y: 0, d: 60, yaw: 0, pitch: .98, tx: 0, tz: 0, td: 60, tyaw: 0, tp: .98, sh: 0, kick: 0, k: 9, fp: 0, tfp: 0, sp: 1, roll: 0 };
export const fpFov = () => clamp(2 * Math.atan(1.16 / (view.w / view.h)) * 180 / Math.PI, 56, 84);
export function fitDist(w, d, m = 1.06) { const f = Math.tan(OF * Math.PI / 360), a = view.w / view.h, p = cam.tp; return Math.max(w * m / (2 * f * a) + d * .32, d * m * Math.sin(p) / (2 * f) + d * .3); }
export const shake = v => { cam.sh = Math.min(1.2, Math.max(cam.sh, v)); };
const tmp = new THREE.Vector3(), rc = new THREE.Raycaster(), v2 = new THREE.Vector2(), pB = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
export const eye = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, rz: 0 };
/** Position gauche-droite d'un bruit, vue du joueur. */
export const pan = (x, z) => { const a = x - eye.x, b = z - eye.z, d = Math.hypot(a, b) + 4; return clamp((a * eye.rx + b * eye.rz) / d, -1, 1) * .75; };
export function updCam(dt, S) {
  cam.x = damp(cam.x, cam.tx, cam.k, dt); cam.z = damp(cam.z, cam.tz, cam.k, dt); cam.d = damp(cam.d, cam.td, cam.k * .7, dt); cam.yaw = damp(cam.yaw, cam.tyaw, cam.k, dt); cam.pitch = damp(cam.pitch, cam.tp, cam.k * .6, dt); cam.fp = cam.fp < cam.tfp ? Math.min(cam.tfp, cam.fp + dt * cam.sp) : Math.max(cam.tfp, cam.fp - dt * cam.sp);
  cam.sh = Math.max(0, cam.sh - dt * 2.6); cam.kick = damp(cam.kick, 0, 9, dt); const k = smooth(cam.fp), d = cam.d * (1 - cam.kick * .05), q = cam.sh * cam.sh * S, s = q * d * .018, c = Math.cos(cam.pitch), t = G.t * 60 + performance.now() * .04;
  tmp.set(cam.x + Math.sin(t * .9) * s, cam.y + Math.sin(t * 1.3 + 2) * s, cam.z + Math.sin(t * 1.1 + 4) * s); camera.position.set(tmp.x + Math.sin(cam.yaw) * c * d, tmp.y + Math.sin(cam.pitch) * d, tmp.z + Math.cos(cam.yaw) * c * d); camera.up.set(0, 1, 0); camera.lookAt(tmp);
  if (k > 0) { const b = me.amp * S, ph = me.bob; cam.roll = damp(cam.roll, clamp(-me.ix * .018, -.02, .02) * S, 6, dt); pB.set(me.x + Math.cos(me.yaw) * Math.cos(ph) * .07 * b, me.eye + Math.abs(Math.sin(ph)) * .16 * b, me.z - Math.sin(me.yaw) * Math.cos(ph) * .07 * b); eu.set(clamp(me.pitch + Math.sin(t * 1.3 + 2) * q * .035 - cam.kick * .02 * S, -1.55, 1.55), me.yaw + Math.sin(t * .9) * q * .035, cam.roll + Math.sin(t * 1.1 + 4) * q * .03); qB.setFromEuler(eu); if (k >= 1) { camera.position.copy(pB); camera.quaternion.copy(qB); } else { qA.copy(camera.quaternion); camera.position.lerp(pB, k); camera.quaternion.slerpQuaternions(qA, qB, k); } }
  camera.fov = lerp(OF, fpFov() * (1 + cam.kick * .025 * S), k); camera.near = k >= 1 ? .14 : Math.max(.14, lerp(d * .04, .14, Math.min(1, k * 1.6))); camera.far = 1100; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); U.uFog.value.w = G.mode === 'title' ? 0 : .62 * k; clouds.rotation.y = U.uT.value * .004;
  const e = camera.matrixWorld.elements; eye.x = e[12]; eye.y = e[13]; eye.z = e[14]; eye.fx = -e[8]; eye.fy = -e[9]; eye.fz = -e[10]; const l = Math.hypot(e[0], e[2]) || 1; eye.rx = e[0] / l; eye.rz = e[2] / l;
}
export function rayAt(sx, sy) { v2.set(sx / view.w * 2 - 1, 1 - sy / view.h * 2); rc.setFromCamera(v2, camera); return rc.ray; }
export function toScreen(x, y, z) { tmp.set(x, y, z).project(camera); return { x: (tmp.x + 1) / 2 * view.w, y: (1 - tmp.y) / 2 * view.h, in: tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1, nx: tmp.x, ny: tmp.y }; }
/** Colonne de lumière au-dessus des dernières briques. */
let ray1 = null; export function beam(x, y, z, on) { if (!on) { if (ray1) ray1.visible = false; return; } ray1.visible = true; ray1.position.set(x, y, z); const d = Math.hypot(x - eye.x, z - eye.z); ray1.scale.set(.6 + d * .012, 60, .6 + d * .012); ray1.material.opacity = .32 + Math.sin(U.uT.value * 5) * .1; }

/* ---------- particules : petits tenons, anneaux, halos ---------- */
const PN = 420; let pm, PT = [], rings = [], glowT; const M = new THREE.Matrix4(), qq = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), cc = new THREE.Color(), ax = new THREE.Vector3();
export function chips(x, y, z, n, col, sp = 9, up = 9) { for (let i = 0; i < n && PT.length < PN; i++) { const a = rand(6.283), v = rand(.3, 1) * sp; PT.push({ x, y: y + .6, z, vx: Math.cos(a) * v, vy: rand(.4, 1) * up, vz: Math.sin(a) * v, t: 0, l: rand(.45, .95), s: rand(.5, 1.15), c: col, r: rand(6), w: rand(-14, 14) }); } }
export function ring(x, y, z, r, col = 0xffffff, l = .5, a = .9) { const o = rings.find(o => !o.visible) || rings[0]; o.visible = true; o.position.set(x, y + .55, z); o.userData = { t: 0, l, r, a }; o.material.uniforms.c.value.set(col); }
const glows = []; export function glow(x, y, z, r, col = 0xffffff, l = .25) { const o = glows.find(o => !o.visible) || glows[0]; o.visible = true; o.position.set(x, y, z); o.material.color.set(col); if (cam.fp > .5) r = Math.min(r, Math.hypot(x - eye.x, y - eye.y, z - eye.z) * .75 + 1); o.userData = { t: 0, l, r }; }
function updFX(dt) {
  let n = 0; for (let i = PT.length - 1; i >= 0; i--) { const p = PT[i]; p.t += dt; if (p.t > p.l) { PT[i] = PT[PT.length - 1]; PT.pop(); continue; } p.vy -= 32 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const h = Math.max(0, topAt(p.x, p.z)) * BH + .1; if (p.y < h && p.vy < 0 && p.y > h - 1.5) { p.y = h; p.vy *= -.42; p.vx *= .7; p.vz *= .7; } p.r += p.w * dt; }
  for (const p of PT) { const s = p.s * Math.min(1, (p.l - p.t) * 5); M.compose(pv.set(p.x, p.y, p.z), qq.setFromAxisAngle(ax.set(.6, .3, .74), p.r), sv.set(s, s, s)); pm.setMatrixAt(n, M); pm.setColorAt(n, cc.setRGB(p.c[0], p.c[1], p.c[2])); n++; } pm.count = n; if (n) { pm.instanceMatrix.needsUpdate = true; if (pm.instanceColor) pm.instanceColor.needsUpdate = true; } pm.visible = n > 0;
  for (const o of rings) if (o.visible) { const d = o.userData; d.t += dt; const k = d.t / d.l; if (k >= 1) { o.visible = false; continue; } o.scale.setScalar(d.r * (1 - (1 - k) ** 3)); o.material.uniforms.o.value = d.a * (1 - k); }
  for (const o of glows) if (o.visible) { const d = o.userData; d.t += dt; const k = d.t / d.l; if (k >= 1) { o.visible = false; continue; } o.scale.setScalar(d.r * (.7 + k * .6)); o.material.opacity = (1 - k) ** 1.5; }
}
export const clearFX = () => { PT.length = 0; for (const o of [...rings, ...glows]) o.visible = false; for (const w of U.uW.value) w.set(0, 0, 99, 0); };
export const glowMap = () => glowT;

/* ---------- démarrage, taille, qualité ---------- */
export function initGfx(cv) {
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); renderer.setClearColor(0xffb52e, 1); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(OF, 1, 1, 900);
  const s = new THREE.DirectionalLight(0xfff1d8, 2.6); s.position.copy(SUN).multiplyScalar(50); scene.add(s, new THREE.HemisphereLight(0xe6f0ff, 0xb08f78, 1.9));
  base = TYPES.map(t => brickGeo(t, 9)); low = TYPES.map(t => brickGeo(t, 6)); flat = TYPES.map(t => brickGeo(t, 0)); LO = TYPES.map((t, k) => inst(k, LCAP, base, true)); initSky();
  ray1 = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: .4, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); ray1.visible = false; ray1.frustumCulled = false; ray1.renderOrder = 4; scene.add(ray1); pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(.24, .24, .2, 7), new THREE.MeshLambertMaterial(), PN); pm.frustumCulled = false; pm.count = 0; scene.add(pm);
  const rg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); rings = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color() }, o: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float o; void main(){ float r=length(u); float a=smoothstep(.72,.93,r)*smoothstep(1.,.95,r); gl_FragColor=vec4(c,a*o); }' })); m.visible = false; m.frustumCulled = false; m.renderOrder = 5; scene.add(m); return m; });
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.3, 'rgba(255,255,255,.6)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); glowT = new THREE.CanvasTexture(c); for (let i = 0; i < 6; i++) { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); o.visible = false; o.renderOrder = 6; scene.add(o); glows.push(o); }
  resize();
}
export function resize() { const w = innerWidth, h = innerHeight; view.w = w; view.h = h; view.port = h > w; view.rem = clamp(Math.min(w, h) / 390 * 16, 13, 24); document.documentElement.style.fontSize = view.rem + 'px'; Q.dpr = Math.min(devicePixelRatio || 1, [2, 1.6, 1.3, 1][Q.lvl]); renderer.setPixelRatio(Q.dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
/** Tenons à six pans quand le téléphone peine. */
function lod() { const B = Q.lvl > 1 ? low : base; LO.forEach((o, t) => { const ge = o.m.geometry; for (const k in B[t].attributes) ge.setAttribute(k, B[t].attributes[k]); ge.setIndex(B[t].index); }); }
export function setQuality(l) { l = clamp(l, 0, 3); if (l === Q.lvl) return; Q.lvl = l; lod(); for (const m of mats) if (!m.userData.fix) { m.defines.STEPS = steps(); m.needsUpdate = true; } resize(); }
/** Avance tout ce qui n'est que décor : horloges des shaders, ondes, particules. */
export function anim(dt) { U.uT.value += dt; if (U.uBuild.value < 20) U.uBuild.value += dt; for (const w of U.uW.value) if (w.z < 5) w.z += dt; if (floorU.uAll.value > 0) floorU.uAll.value += dt; updFX(dt); }
export const second = { scene: null, cam: null, on: false }; // les mains, dessinées par-dessus le monde
export function render() {
  if (g.dirty && hTex) { const a = hTex.image.data, t = g.top; for (let i = 0; i < a.length; i++) a[i] = Math.min(255, t[i] * 5); hTex.needsUpdate = true; g.dirty = false; } if (DR) sift(); renderer.render(scene, camera);
  if (second.on) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(second.scene, second.cam); renderer.autoClear = true; }
}
