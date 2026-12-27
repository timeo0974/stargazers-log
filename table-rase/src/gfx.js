// Rendu : briques instanciées triées selon la distance, ombres calculées sur la carte des hauteurs, ciel, sol, caméra, particules.
import * as THREE from 'three';
import { G, clamp, damp, lerp, rand, smooth, on } from './state.js';
import { g, TYPES, BH, cx, cy, cz, topAt } from './grid.js';
import { paint } from './drawings.js';
import { me } from './player.js';
import { DESSINS, dessinOf, PAL, PW, PD, NPX, NPZ, wrap } from './worlds.js';
import { M, NX, NZ } from './monde.js';
import { initLoin, siftFar } from './loin.js';

export let renderer, scene, camera; export const view = { w: 1, h: 1, port: false, rem: 16 };
export const Q = { lvl: 0, dpr: 1, auto: true };
export const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const SUN = new THREE.Vector3(.42, .8, .34).normalize();
export const U = { uT: { value: 0 }, uSun: { value: SUN }, uH: { value: null }, uHS: { value: new THREE.Vector2(1, 1) }, uHM: { value: 1 }, uW: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 99, 0)) }, uBuild: { value: 99 }, uHi: { value: 0 }, uSky: { value: new THREE.Color('#dfeeff') }, uGnd: { value: new THREE.Color('#b9a18f') }, uSunC: { value: new THREE.Color('#fff3dc') }, uF: { value: new THREE.Vector4(0, 0, 1, 0) }, uFog: { value: new THREE.Vector4(1, 1, 1, 0) }, uShd: { value: 1 }, uHiR: { value: new THREE.Vector4(0, 0, 0, 0) } };

/* ---------- morceaux de shader communs ---------- */
export const LIGHT = `
uniform float uT; uniform vec3 uSun, uSky, uGnd, uSunC; uniform sampler2D uH; uniform vec2 uHS; uniform float uHM; uniform vec4 uFog; uniform float uShd;
vec3 haze(vec3 c, vec3 p){ float d=distance(p,cameraPosition)*uFog.a; return mix(c,uFog.rgb,max(1.-exp(-pow(d*.0031,1.55)),smoothstep(.55,1.,d*.00136))); }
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
uniform vec3 uE; uniform float uHi; uniform vec4 uHiR;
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
  c+=(vec3(1.)-c)*uHi*step(abs(vP.x-uHiR.x),uHiR.z)*step(abs(vP.z-uHiR.y),uHiR.w)*(.5+.5*sin(uT*8.))*.55;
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
const inst = (t, cap, geo, loose, far) => { const ge = new THREE.InstancedBufferGeometry(); for (const k in geo[t].attributes) ge.setAttribute(k, geo[t].attributes[k]); ge.setIndex(geo[t].index); const mk = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); ge.setAttribute(n, a); return a; }; const o = { P: mk('aP'), C: mk('aC'), Q: loose ? mk('aQ') : null, n: 0, cap }; o.grow = () => { cap = o.cap = Math.ceil(o.cap * 1.7); for (const [k, n] of [['P', 'aP'], ['C', 'aC']]) { const old = o[k].array; o[k] = mk(n); o[k].array.set(old); } }; const m = new THREE.Mesh(ge, mat(t, loose, far)); m.frustumCulled = false; o.m = m; ge.instanceCount = 0; scene.add(m); return o; };

/* ---------- briques posées : une liste par parcelle, puis tri par distance et par champ de vision ---------- */
let VIS = [], DR = null, slot = null, LO = null, BI = null, stale = true; export const LCAP = 520;
const colors = PAL.map(p => lin(p.c)); export const colorOf = i => colors[g.col[i]], colorAt = c => colors[c];
g.onShow = i => { const v = VIS[i / g.CAP | 0]; slot[i] = v.n; v.ids[v.n++] = i; stale = true; };
g.onHide = i => { const v = VIS[i / g.CAP | 0], s = slot[i], l = --v.n; if (s !== l) { const j = v.ids[l]; v.ids[s] = j; slot[j] = s; } stale = true; };
/** Prépare l'affichage d'une parcelle qui vient d'arriver. */
function fill(s) { const v = VIS[s.s]; v.n = 0; for (let i = s.s * g.CAP, e = i + s.n; i < e; i++) { const w = i * 8, C = colors[g.col[i]]; BI[w] = cx(i); BI[w + 1] = cy(i); BI[w + 2] = cz(i); BI[w + 3] = (Math.sin((i % g.CAP) * 12.9898) * 43758.5453 % 1 + 1) % 1; BI[w + 4] = C[0]; BI[w + 5] = C[1]; BI[w + 6] = C[2]; BI[w + 7] = g.kind[i]; if (g.st[i] === 1) g.onShow(i); } stale = true; }
const lc = { x: 1e9, y: 0, z: 0, a: 0, b: 0, c: 0, f: 0, q: -1 }; export const drawn = { n: 0, near: 0, mid: 0 };
/** Range chaque brique visible dans l'un des trois niveaux : tenons ronds, tenons à six pans, tenons peints. Ce qui est hors champ n'est pas envoyé. */
function sift() {
  const e = camera.matrixWorld.elements, px = e[12], py = e[13], pz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], mv = (px - lc.x) ** 2 + (py - lc.y) ** 2 + (pz - lc.z) ** 2, all = U.uBuild.value < 20;
  if (!stale && !all && mv < .5 && fx * lc.a + fy * lc.b + fz * lc.c > .9988 && Math.abs(lc.f - camera.fov) < 1 && lc.q === Q.lvl) return; stale = false; Object.assign(lc, { x: px, y: py, z: pz, a: fx, b: fy, c: fz, f: camera.fov, q: Q.lvl });
  const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect, rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6], k = view.h / 2 / tv, d0 = Q.lvl > 1 ? 0 : (k / [22, 27][Q.lvl]) ** 2, d1 = (k / [8, 9.5, 13, 18][Q.lvl]) ** 2, kh = Math.hypot(1, th), kv = Math.hypot(1, tv), H = th * 1.03 + .06 * kh, V = tv * 1.03 + .06 * kv, { ty, CAP } = g; drawn.n = 0; for (const l of DR) for (const o of l) o.n = 0;
  for (const v of VIS) { if (!v.n) continue; let full = all; if (!all) { // toute la parcelle hors champ, ou toute dedans ?
      const s = g.S[v.s], hh = s.hi * BH / 2 + 4, r = Math.hypot(g.pw / 2, g.pd / 2, hh), x = (s.ix + .5) * g.pw - g.W / 2 - px, y = hh - py, z = (s.iz + .5) * g.pd - g.D / 2 - pz, f = x * fx + y * fy + z * fz, a = Math.abs(x * rx + y * ry + z * rz), b = Math.abs(x * ux + y * uy + z * uz); if (f < -r || a > f * th + r * kh || b > f * tv + r * kv) continue; full = f > r && a < f * th - r * kh && b < f * tv - r * kv; }
    const { ids, n } = v; for (let s = 0; s < n; s++) { const i = ids[s], w = i * 8, x = BI[w] - px, y = BI[w + 1] + .6 - py, z = BI[w + 2] - pz; if (!full) { const f = x * fx + y * fy + z * fz; if (f < -4) continue; const a = x * rx + y * ry + z * rz; if (a > f * H + 4.6 || -a > f * H + 4.6) continue; const b = x * ux + y * uy + z * uz; if (b > f * V + 4.6 || -b > f * V + 4.6) continue; }
      const d = x * x + y * y + z * z, o = DR[d < d0 ? 0 : d < d1 ? 1 : 2][ty[i]]; if (o.n >= o.cap) o.grow(); const q = o.n++ * 4, P = o.P.array, K = o.C.array; P[q] = BI[w]; P[q + 1] = BI[w + 1]; P[q + 2] = BI[w + 2]; P[q + 3] = BI[w + 3]; K[q] = BI[w + 4]; K[q + 1] = BI[w + 5]; K[q + 2] = BI[w + 6]; K[q + 3] = BI[w + 7]; } }
  DR.forEach((l, q) => { let c = 0; for (const o of l) { if (o.n) for (const a of [o.P, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; c += o.n; } drawn.n += c; if (q === 0) drawn.near = c; if (q === 1) drawn.mid = c; });
}

/* ---------- briques libres : remplies par loose.js ---------- */
export const loose = { begin() { for (const o of LO) o.n = 0; }, put(t, x, y, z, s, qx, qy, qz, qw, col, k) { const o = LO[t]; if (o.n >= LCAP) return; const i = o.n++ * 4, p = o.P.array, q = o.Q.array, c = o.C.array; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; q[i] = qx; q[i + 1] = qy; q[i + 2] = qz; q[i + 3] = qw; c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; c[i + 3] = k; }, end() { for (const o of LO) { if (o.n) for (const a of [o.P, o.Q, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; } } };

/* ---------- sol et plateau ---------- */
const FV = `varying vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`, FN = 11; // le sol déborde de la fenêtre : on y voit les parcelles déjà vidées
const FLOOR = `${LIGHT} uniform highp sampler2DArray uPic; uniform sampler2D uZ, uMap; uniform vec2 uZN, uPS; uniform vec4 uWin; uniform float uOff; varying vec3 vP;
void main(){ float cd=distance(vP,cameraPosition), mo=1.-smoothstep(16.,44.,cd), fp=step(.01,uFog.a); vec2 u=(vP.xz+uHS*.5), q=u/uPS, f=fract(q); float ly=texelFetch(uMap,ivec2(floor(q)+uOff+.5),0).r*255.; vec3 pc=vec3(1.);
  vec2 tc=u*2., tf=fract(tc), tw=fwidth(tc)+.03, tg=smoothstep(vec2(0.),tw*1.4,min(tf,1.-tf)); if(ly<200.) pc=mix(textureGrad(uPic,vec3(f,ly),dFdx(q),dFdy(q)).rgb,textureLod(uPic,vec3((floor(f*uPS*2.)+.5)/(uPS*2.),ly),1.).rgb,step(.02,mo)*fp); pc=pow(pc,vec3(2.2)); float gro=mix(1.,mix(.72,1.,min(tg.x,tg.y)),mo*fp);
  float tz=.001; vec2 zu=u/uHS*uZN; if(u.x>0.&&u.y>0.&&u.x<uHS.x&&u.y<uHS.y) tz=texelFetch(uZ,ivec2(zu),0).r; float on=tz>0.?clamp((uT-tz)*2.2,0.,1.):0.; if(ly>200.) on=1.;
  float g0=dot(pc,vec3(.3,.6,.1)); vec3 a=mix(mix(vec3(g0),pc,.55)*.5+.05,pc,on); vec3 p=vP; float sh=sunAt(p+vec3(0.,.05,0.)), A=aoAt(p+vec3(0.,.2,0.)); vec3 V=normalize(cameraPosition-p), H=normalize(V+uSun);
  a*=gro; vec3 c=a*(uSky*.6*A+uSunC*uSun.y*sh*.98); c+=uSunC*pow(max(H.y,0.),180.)*sh*(.1+.35*on)+uSky*pow(1.-V.y,3.)*.12*A*on;
  vec2 cell=fract(zu); float band=(cell.x+cell.y)*.5, w=(uT-tz)*1.7-.25; if(tz>.002&&w<1.4) c+=vec3(1.)*exp(-pow((band-w)*7.,2.))*.75;
  if(uWin.w>0.){ vec2 d=abs(vP.xz-uWin.xy); if(d.x<uPS.x*.5&&d.y<uPS.y*.5) c+=vec3(1.)*exp(-pow((length(d)/24.-uWin.w*2.4)*5.,2.))*.6; }
  gl_FragColor=vec4(haze(outc(c),vP),1.); }`;
let floor = null, hTex, zTex, mTex, pics = null; const PX = 480, PY = 320; export const zones = { n: 0, nx: 0, nz: 0, s: 8, left: null };
export const floorU = { uPic: { value: null }, uZ: { value: null }, uMap: { value: null }, uZN: { value: new THREE.Vector2(1, 1) }, uPS: { value: new THREE.Vector2(1, 1) }, uWin: { value: new THREE.Vector4(0, 0, 0, 0) }, uOff: { value: 0 } };
/** Peint les dessins cachés, un par appel, dans les couches d'une seule texture. */
export function* paintAll() { const d = new Uint8Array(PX * PY * 4 * DESSINS.length); for (let i = 0; i < DESSINS.length; i++) { const c = paint({ ...DESSINS[i], W: PW, D: PD }, PX); d.set(c.getContext('2d').getImageData(0, 0, PX, PY).data, i * PX * PY * 4); yield; } pics = new THREE.DataArrayTexture(d, PX, PY, DESSINS.length); pics.minFilter = THREE.LinearMipmapLinearFilter; pics.magFilter = THREE.LinearFilter; pics.generateMipmaps = true; pics.anisotropy = 4; pics.needsUpdate = true; floorU.uPic.value = pics; }
function mapFloor() { const a = mTex.image.data; if (!M.on) a.fill(255); else for (let z = 0; z < FN; z++) for (let x = 0; x < FN; x++) a[x + FN * z] = dessinOf(wrap(M.px + x - (FN >> 1), NPX), wrap(M.pz + z - (FN >> 1), NPZ)); mTex.needsUpdate = true; }
/** Compte les colonnes encore couvertes dans les carreaux d'une parcelle. */
function count(s) { const x0 = s.ix * g.pw, z0 = s.iz * g.pd, { nx, left, s: k } = zones, T = zTex.image.data, seen = new Set(); for (let z = z0; z < z0 + g.pd; z += k) for (let x = x0; x < x0 + g.pw; x += k) { const q = (x / k | 0) + nx * (z / k | 0); left[q] = 0; seen.add(q); } for (let z = z0; z < z0 + g.pd; z++) for (let x = x0; x < x0 + g.pw; x++) if (g.top[x + g.W * z]) left[(x / k | 0) + nx * (z / k | 0)]++; for (const q of seen) T[q] = left[q] ? 0 : .001; }
/** Reconstruit tout ce qui dépend de la taille de la fenêtre. d : couleurs du ciel (titre) ou rien. */
export function buildScene(d) {
  hTex?.dispose(); zTex?.dispose(); slot = new Int32Array(g.n); BI = new Float32Array(g.n * 8); VIS = g.S.map(s => ({ s: s.s, n: 0, ids: new Int32Array(g.CAP) })); DR ||= [base, low, flat].map((q, l) => TYPES.map((t, k) => { const o = inst(k, l === 2 ? 900 : 500, q, false, l === 2); o.m.renderOrder = l; return o; }));
  U.uShd.value = M.on ? 1 : .3; hTex = new THREE.DataTexture(new Uint8Array(g.W * g.D), g.W, g.D, THREE.RedFormat); hTex.magFilter = THREE.LinearFilter; hTex.minFilter = THREE.LinearMipmapLinearFilter; hTex.generateMipmaps = true; hTex.unpackAlignment = 1; U.uH.value = hTex; U.uHS.value.set(g.W, g.D); U.uHM.value = 255 / 5 * BH; g.dirty = true;
  zones.nx = Math.ceil(g.W / 8); zones.nz = Math.ceil(g.D / 8); zones.n = zones.nx * zones.nz; zones.left = new Int32Array(zones.n); zTex = new THREE.DataTexture(new Float32Array(zones.n), zones.nx, zones.nz, THREE.RedFormat, THREE.FloatType); floorU.uZ.value = zTex; floorU.uZN.value.set(g.W / 8, g.D / 8); floorU.uPS.value.set(g.pw, g.pd); floorU.uWin.value.w = 0; floorU.uOff.value = M.on ? FN - NX >> 1 : 0;
  if (!mTex) { mTex = new THREE.DataTexture(new Uint8Array(FN * FN), FN, FN, THREE.RedFormat); mTex.unpackAlignment = 1; floorU.uMap.value = mTex; } mapFloor(); if (!pics) for (const it = paintAll(); !it.next().done;);
  for (const s of g.S) { fill(s); count(s); } zTex.needsUpdate = true; if (floor) { scene.remove(floor); floor.geometry.dispose(); } else { const m = new THREE.ShaderMaterial({ vertexShader: FV, fragmentShader: FLOOR, uniforms: { ...U, ...floorU }, defines: { STEPS: steps() } }); mats.push(m); floor = new THREE.Mesh(undefined, m); floor.renderOrder = 3; floor.frustumCulled = false; }
  floor.geometry = new THREE.PlaneGeometry(...(M.on ? [FN * g.pw, FN * g.pd] : [g.W, g.D])).rotateX(-Math.PI / 2); scene.add(floor); if (d) sky2(d, 1); else if (M.on) sky2(biomeSky(), 1);
}
on('leave', s => { VIS[s.s].n = 0; });
on('shift', d => { // tout ce qui a une position dans la fenêtre recule d'autant
  const { S, CAP } = g; for (const s of S) if (s.p) for (let i = s.s * CAP * 8, e = i + s.n * 8; i < e; i += 8) { BI[i] -= d.x; BI[i + 2] -= d.z; } const off = d.x / 8 + zones.nx * d.z / 8, T = zTex.image.data; for (const a of [zones.left, T]) if (off > 0) a.copyWithin(0, off); else a.copyWithin(-off, 0);
  for (const k of ['x', 'tx']) cam[k] -= d.x; for (const k of ['z', 'tz']) cam[k] -= d.z; eye.x -= d.x; eye.z -= d.z; camera.position.x -= d.x; camera.position.z -= d.z; camera.updateMatrixWorld(); for (const p of PT) { p.x -= d.x; p.z -= d.z; } for (const o of [...rings, ...glows, ray1, bz]) { o.position.x -= d.x; o.position.z -= d.z; } for (const w of [...U.uW.value, U.uF.value, U.uHiR.value, floorU.uWin.value]) { w.x -= d.x; w.y -= d.z; } mapFloor(); stale = true; });
on('fresh', L => { for (const s of L) { fill(s); count(s); } zTex.needsUpdate = true; });
export const zoneOf = (x, z) => (x / zones.s | 0) + zones.nx * (z / zones.s | 0);
export function zoneClean(k) { zTex.image.data[k] = Math.max(.01, U.uT.value); zTex.needsUpdate = true; }
export const zoneMid = k => [((k % zones.nx) + .5) * zones.s - g.W / 2, ((k / zones.nx | 0) + .5) * zones.s - g.D / 2];

/* ---------- ondes de choc dans les briques ---------- */
let wi = 0; export function wave(x, z, a) { const w = U.uW.value[wi++ & 3]; w.set(x, z, 0, a); }

/* ---------- ciel : dégradé, soleil ou étoiles, nuages en briques ---------- */
let sky = null, clouds = null; const SK = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uN: { value: 0 }, uSun: U.uSun, uT: U.uT };
function initSky() {
  sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: SK, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ vec4 v=inverse(projectionMatrix)*vec4(position.xy,1.,1.); d=mat3(inverse(viewMatrix))*(v.xyz/v.w); gl_Position=vec4(position.xy,.99999,1.); }', fragmentShader: `varying vec3 d; uniform vec3 uA,uB,uC,uSun; uniform float uN,uT; float h3(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
void main(){ vec3 n=normalize(d); vec3 c=n.y>0.?mix(uA,uB,smoothstep(0.,.75,n.y)):mix(uA,uC,smoothstep(0.,.55,-n.y)); float s=dot(n,uSun); c+=vec3(1.,.93,.75)*(smoothstep(.9965,.9975,s)*.8+pow(max(s,0.),24.)*.22)*max(0.,1.-uN*1.6);
 if(uN>.02) { vec3 c0=c; vec3 q=n*46., b=floor(q), f=fract(q)-.5; float r=h3(b); if(r>.86) c+=vec3(1.,.95,1.)*smoothstep(.16,.02,length(f-(vec3(h3(b+1.),h3(b+2.),h3(b+3.))-.5)*.6))*(.55+.45*sin(uT*2.+r*90.)); vec3 u=normalize(vec3(-.55,.42,-.72)); float e=dot(n,u); if(e>.95){ vec3 t=normalize(cross(vec3(0.,1.,0.),u)); vec2 p=vec2(dot(n,t),dot(n,cross(u,t)))/.312; float rr=length(p); vec3 g=mix(vec3(.12,.42,.85),vec3(.22,.68,.32),smoothstep(.05,.12,sin(p.x*5.+1.3)*sin(p.y*6.+p.x*2.)+sin(p.x*11.+p.y*7.)*.25)); g=mix(g,vec3(1.),smoothstep(.55,.75,sin(p.y*13.+sin(p.x*5.)*1.6)*.5+.5)*.55); g*=.35+.75*smoothstep(-.6,.7,dot(p,normalize(vec2(.6,.6)))); c=mix(c,g,smoothstep(1.,.985,rr)); c+=vec3(.35,.6,1.)*smoothstep(1.16,1.,rr)*smoothstep(.96,1.,rr)*.6; } c=mix(c0,c,smoothstep(.3,1.,uN)); } gl_FragColor=vec4(c,1.); }` })); sky.frustumCulled = false; sky.renderOrder = 4; scene.add(sky);
  const R = i => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v); }, L = []; let k = 1; for (let c = 0; c < 17; c++) { const a = c / 17 * 6.283 + R(k++) * .3, r = 300 + R(k++) * 260, y = 95 + R(k++) * 150, n = 5 + (R(k++) * 5 | 0), sc = 7 + R(k++) * 6; for (let q = 0; q < n; q++) { const u = (q - n / 2) * 2.2 + R(k++), lv = q > 1 && q < n - 2 ? R(k++) * 2.2 | 0 : 0; for (let v = 0; v <= lv; v++) L.push([a, r, y + v * 1.2 * sc, u * sc, (R(k++) - .5) * 2.4 * sc, sc]); } }
  clouds = new THREE.InstancedMesh(flatStud(), new THREE.MeshLambertMaterial(), L.length); clouds.frustumCulled = false; const M = new THREE.Matrix4(), S = new THREE.Matrix4(); L.forEach(([a, r, y, u, v, sc], i) => { M.makeRotationY(-a).setPosition(Math.cos(a) * r, y, Math.sin(a) * r); S.makeRotationY(Math.PI / 2).scale(new THREE.Vector3(sc, sc, sc)).setPosition(v, 0, u); clouds.setMatrixAt(i, M.multiply(S)); }); scene.add(clouds);
}
const flatStud = () => { const q = brickGeo([4, 2], 8); q.deleteAttribute('aS'); return q; };
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); }, blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
/** Couleurs du ciel et de la lumière d'un décor. */
function tones(d) { const a = hex(d.ciel[0]), b = hex(d.ciel[1]), n = !!d.nuit, A = n ? blend(a, [.55, .45, .95], .25) : blend(a, [1, 1, 1], .42); return [A, n ? b : blend(b, a, .12), n ? b : blend(b, a, .35), n ? [.2, .16, .42] : blend(A, [1, 1, 1], .55), n ? [.02, .015, .06] : blend(A, [1, 1, 1], .3).map(v => v * v * .32), lin(n ? '#c9c4ff' : '#e6f0ff'), lin(n ? '#6a5fb0' : '#c4a48f'), lin(n ? '#ffffff' : '#fff1d8'), [n ? 1 : 0]]; }
let cur = null; const TN = new Map(), biomeSky = () => M.ciel, toneOf = d => { let t = TN.get(d); if (!t) TN.set(d, t = tones(d)); return t; };
/** Le ciel glisse vers celui du décor d (k = 1 : tout de suite). */
export function sky2(d, k) { const t = toneOf(d); if (!cur) cur = t.map(v => v.slice()); let mv = 0; cur.forEach((v, i) => v.forEach((x, q) => { const e = t[i][q] - x; mv += Math.abs(e); v[q] = x + e * k; })); if (mv < .002 && k < 1) return; const [A, B, C, N, E, s, gd, su, n] = cur, S = THREE.LinearSRGBColorSpace; SK.uA.value.setRGB(...A, S); SK.uB.value.setRGB(...B, S); SK.uC.value.setRGB(...C, S); SK.uN.value = n[0]; const w = U.uFog.value.w; U.uFog.value.set(...A, w); clouds.material.color.setRGB(...N); clouds.material.emissive.setRGB(...E); U.uSky.value.setRGB(...s, S); U.uGnd.value.setRGB(...gd, S); U.uSunC.value.setRGB(...su, S); if (k >= 1) bande(true); }
/** Couleur du ciel en haut de l'image, donnée à la page : ce qui entoure le jeu la prend. Un menu ouvert est couleur d'encre. */
let cT = 0, bC = '', menu = false; function bande(net) { const n = performance.now(); if (!cur || !net && (n - cT < 250 || cam.fp < 1)) return; cT = n; const y = Math.sin(clamp((G.mode === 'title' || cam.fp === 1 ? me.pitch : 0) + camera.fov * Math.PI / 360, 0, 1.5)), q = clamp(y / .75, 0, 1), m = Math.round(q * q * (3 - 2 * q) * 16) / 16, [A, B] = cur; bC = '#' + A.map((v, i) => Math.round(clamp(lerp(v, B[i], m), 0, 1) * 255).toString(16).padStart(2, '0')).join(''); peins(); }
function peins() { const c = menu ? '#1c1733' : bC || '#ffb52e', d = document.documentElement; if (d.dataset.ciel === c) return; d.dataset.ciel = c; d.style.setProperty('--ciel', c); document.querySelector('meta[name=theme-color]')?.setAttribute('content', c); }
export function fond(m) { menu = m; peins(); }

/* ---------- caméra : vue d'ensemble (titre, arrivée, fin) et regard du joueur, avec un fondu entre les deux ---------- */
export const cam = { of: 34, x: 0, z: 0, y: 0, d: 60, yaw: 0, pitch: .98, tx: 0, tz: 0, td: 60, tyaw: 0, tp: .98, sh: 0, kick: 0, k: 9, fp: 0, tfp: 0, sp: 1, roll: 0 };
export const fpFov = () => clamp(2 * Math.atan(1.16 / (view.w / view.h)) * 180 / Math.PI, 56, 84);
export function fitDist(w, d, m = 1.06) { const f = Math.tan(cam.of * Math.PI / 360), a = view.w / view.h, p = cam.tp; return Math.max(w * m / (2 * f * a) + d * .32, d * m * Math.sin(p) / (2 * f) + d * .3); }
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
  camera.fov = lerp(cam.of, fpFov() * (1 + cam.kick * .025 * S), k); camera.near = k >= 1 ? .14 : Math.max(.14, lerp(d * .04, .14, Math.min(1, k * 1.6))); camera.far = 1400; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); U.uFog.value.w = G.mode === 'title' ? 0 : cam.net = damp(cam.net ?? 1, G.mode === 'win' && k < 1 ? .3 : 1, 3, dt); if (M.on) sky2(M.ciel, 1 - Math.exp(-dt * 1.1)); bande(); clouds.position.set(camera.position.x, 0, camera.position.z); clouds.rotation.y = U.uT.value * .004;
  const e = camera.matrixWorld.elements; eye.x = e[12]; eye.y = e[13]; eye.z = e[14]; eye.fx = -e[8]; eye.fy = -e[9]; eye.fz = -e[10]; const l = Math.hypot(e[0], e[2]) || 1; eye.rx = e[0] / l; eye.rz = e[2] / l;
}
export function rayAt(sx, sy) { v2.set(sx / view.w * 2 - 1, 1 - sy / view.h * 2); rc.setFromCamera(v2, camera); return rc.ray; }
export function toScreen(x, y, z) { tmp.set(x, y, z).project(camera); return { x: (tmp.x + 1) / 2 * view.w, y: (1 - tmp.y) / 2 * view.h, in: tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1, nx: tmp.x, ny: tmp.y }; }
/** Colonne de lumière au-dessus des dernières briques. */
let ray1 = null; export function beam(x, y, z, on) { if (!on) { if (ray1) ray1.visible = false; return; } ray1.visible = true; ray1.position.set(x, y, z); const d = Math.hypot(x - eye.x, z - eye.z); ray1.scale.set(.6 + d * .012, 60, .6 + d * .012); ray1.material.opacity = .32 + Math.sin(U.uT.value * 5) * .1; }

/** Éclair : un trait brisé, deux battements, puis plus rien. */
let bz = null, bT = 9; export function bolt(x, y, z) { bT = 0; const p = bz.geometry.attributes.position, n = p.count / 2; let a = 0, b = 0; for (let i = 0; i < n; i++) { const w = .28 + i * .035; p.setXYZ(i * 2, a - w, i * 5, b); p.setXYZ(i * 2 + 1, a + w, i * 5, b); a += rand(-2.6, 2.6); b += rand(-1, 1); } p.needsUpdate = true; bz.position.set(x, y, z); bz.rotation.y = Math.atan2(eye.x - x, eye.z - z); bz.visible = true; glow(x, y + 2, z, 16, 0xbfe4ff, .2); }

/* ---------- particules : petits tenons, anneaux, halos ---------- */
const PN = 420; let pm, PT = [], rings = [], glowT; const MT = new THREE.Matrix4(), qq = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), cc = new THREE.Color(), ax = new THREE.Vector3();
export function chips(x, y, z, n, col, sp = 9, up = 9) { for (let i = 0; i < n && PT.length < PN; i++) { const a = rand(6.283), v = rand(.3, 1) * sp; PT.push({ x, y: y + .6, z, vx: Math.cos(a) * v, vy: rand(.4, 1) * up, vz: Math.sin(a) * v, t: 0, l: rand(.45, .95), s: rand(.5, 1.15), c: col, r: rand(6), w: rand(-14, 14) }); } }
export function ring(x, y, z, r, col = 0xffffff, l = .5, a = .9) { const o = rings.find(o => !o.visible) || rings[0]; o.visible = true; o.position.set(x, y + .55, z); o.userData = { t: 0, l, r, a }; o.material.uniforms.c.value.set(col); }
const glows = []; export function glow(x, y, z, r, col = 0xffffff, l = .25) { const o = glows.find(o => !o.visible) || glows[0]; o.visible = true; o.position.set(x, y, z); o.material.color.set(col); if (cam.fp > .5) r = Math.min(r, Math.hypot(x - eye.x, y - eye.y, z - eye.z) * .75 + 1); o.userData = { t: 0, l, r }; }
function updFX(dt) {
  let n = 0; for (let i = PT.length - 1; i >= 0; i--) { const p = PT[i]; p.t += dt; if (p.t > p.l) { PT[i] = PT[PT.length - 1]; PT.pop(); continue; } p.vy -= 32 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const h = Math.max(0, topAt(p.x, p.z)) * BH + .1; if (p.y < h && p.vy < 0 && p.y > h - 1.5) { p.y = h; p.vy *= -.42; p.vx *= .7; p.vz *= .7; } p.r += p.w * dt; }
  for (const p of PT) { const s = p.s * Math.min(1, (p.l - p.t) * 5); MT.compose(pv.set(p.x, p.y, p.z), qq.setFromAxisAngle(ax.set(.6, .3, .74), p.r), sv.set(s, s, s)); pm.setMatrixAt(n, MT); pm.setColorAt(n, cc.setRGB(p.c[0], p.c[1], p.c[2])); n++; } pm.count = n; if (n) { pm.instanceMatrix.needsUpdate = true; if (pm.instanceColor) pm.instanceColor.needsUpdate = true; } pm.visible = n > 0;
  for (const o of rings) if (o.visible) { const d = o.userData; d.t += dt; const k = d.t / d.l; if (k >= 1) { o.visible = false; continue; } o.scale.setScalar(d.r * (1 - (1 - k) ** 3)); o.material.uniforms.o.value = d.a * (1 - k); }
  if (bz.visible) { bT += dt; bz.material.opacity = bT < .06 || (bT > .1 && bT < .2) ? 1 : .15; if (bT > .24) bz.visible = false; }
  for (const o of glows) if (o.visible) { const d = o.userData; d.t += dt; const k = d.t / d.l; if (k >= 1) { o.visible = false; continue; } o.scale.setScalar(d.r * (.7 + k * .6)); o.material.opacity = (1 - k) ** 1.5; }
}
export const clearFX = () => { PT.length = 0; bz.visible = false; for (const o of [...rings, ...glows]) o.visible = false; for (const w of U.uW.value) w.set(0, 0, 99, 0); };
export const glowMap = () => glowT;

/* ---------- démarrage, taille, qualité ---------- */
export function initGfx(cv) {
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); renderer.setClearColor(0xffb52e, 1); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(34, 1, 1, 900);
  const s = new THREE.DirectionalLight(0xfff1d8, 2.6); s.position.copy(SUN).multiplyScalar(50); scene.add(s, new THREE.HemisphereLight(0xe6f0ff, 0xb08f78, 1.9));
  base = TYPES.map(t => brickGeo(t, 9)); low = TYPES.map(t => brickGeo(t, 6)); flat = TYPES.map(t => brickGeo(t, 0)); LO = TYPES.map((t, k) => inst(k, LCAP, base, true)); initSky(); initLoin();
  ray1 = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: .4, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); { const q = new THREE.PlaneGeometry(1, 1, 1, 13); bz = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); bz.visible = false; bz.frustumCulled = false; bz.renderOrder = 5; scene.add(bz); } ray1.visible = false; ray1.frustumCulled = false; ray1.renderOrder = 4; scene.add(ray1); pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(.24, .24, .2, 7), new THREE.MeshLambertMaterial(), PN); pm.frustumCulled = false; pm.count = 0; scene.add(pm);
  const rg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); rings = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color() }, o: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float o; void main(){ float r=length(u); float a=smoothstep(.72,.93,r)*smoothstep(1.,.95,r); gl_FragColor=vec4(c,a*o); }' })); m.visible = false; m.frustumCulled = false; m.renderOrder = 5; scene.add(m); return m; });
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.3, 'rgba(255,255,255,.6)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); glowT = new THREE.CanvasTexture(c); for (let i = 0; i < 6; i++) { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); o.visible = false; o.renderOrder = 6; scene.add(o); glows.push(o); }
  resize();
}
/** Taille réelle de la page. `bas` : téléphone couché, où les textes ne doivent pas rétrécir avec la hauteur. */
export function resize() { const n = renderer.domElement.parentElement, w = n?.clientWidth || innerWidth, h = n?.clientHeight || innerHeight, m = Math.min(w, h) / 390 * 16; view.w = w; view.h = h; view.port = h > w; view.bas = w > h && h <= 480; view.rem = clamp(view.bas ? Math.max(m, Math.min(16, h / 21)) : m, 13, 24); document.documentElement.style.fontSize = view.rem + 'px'; Q.dpr = Math.min(devicePixelRatio || 1, [2, 1.6, 1.3, 1][Q.lvl]); renderer.setPixelRatio(Q.dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
/** Tenons à six pans quand le téléphone peine. */
function lod() { const B = Q.lvl > 1 ? low : base; LO.forEach((o, t) => { const ge = o.m.geometry; for (const k in B[t].attributes) ge.setAttribute(k, B[t].attributes[k]); ge.setIndex(B[t].index); }); }
export function setQuality(l) { l = clamp(l, 0, 3); if (l === Q.lvl) return; Q.lvl = l; lod(); for (const m of mats) if (!m.userData.fix) { m.defines.STEPS = steps(); m.needsUpdate = true; } resize(); }
/** Avance tout ce qui n'est que décor : horloges des shaders, ondes, particules. */
export function anim(dt) { U.uT.value += dt; if (U.uBuild.value < 20) U.uBuild.value += dt; for (const w of U.uW.value) if (w.z < 5) w.z += dt; if (floorU.uWin.value.w > 0) floorU.uWin.value.w += dt; updFX(dt); }
export const second = { scene: null, cam: null, on: false }; // les mains, dessinées par-dessus le monde
export function render() {
  if (g.dirty && hTex) { const a = hTex.image.data, t = g.top; for (let i = 0; i < a.length; i++) a[i] = Math.min(255, t[i] * 5); hTex.needsUpdate = true; g.dirty = false; } if (DR) { sift(); siftFar(camera); } renderer.render(scene, camera);
  if (second.on) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(second.scene, second.cam); renderer.autoClear = true; }
}
