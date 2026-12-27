// Rendu : briques instanciées, ombres calculées sur la carte des hauteurs, sol, caméra, particules.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G, clamp, damp, lerp, rand, smooth } from './state.js';
import { g, TYPES, BH, K, cx, cy, cz, topAt } from './grid.js';
import { paint } from './drawings.js';

export let renderer, scene, camera; export const view = { w: 1, h: 1, port: false, rem: 16 };
export const Q = { lvl: 0, dpr: 1, auto: true };
const lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const SUN = new THREE.Vector3(.42, .8, .34).normalize();
export const U = { uT: { value: 0 }, uSun: { value: SUN }, uH: { value: null }, uHS: { value: new THREE.Vector2(1, 1) }, uHM: { value: 1 }, uW: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 99, 0)) }, uBuild: { value: 99 }, uHi: { value: 0 }, uSky: { value: new THREE.Color('#dfeeff') }, uGnd: { value: new THREE.Color('#b9a18f') }, uSunC: { value: new THREE.Color('#fff3dc') }, uF: { value: new THREE.Vector4(0, 0, 1, 0) } };

/* ---------- morceaux de shader communs ---------- */
const LIGHT = `
uniform float uT; uniform vec3 uSun, uSky, uGnd, uSunC; uniform sampler2D uH; uniform vec2 uHS; uniform float uHM;
float hAt(vec2 p, float l){ vec2 u=(p+uHS*.5)/uHS; if(l<.5&&(u.x<0.||u.y<0.||u.x>1.||u.y>1.)) return 0.; return textureLod(uH,u,l).r*uHM; }
float sunAt(vec3 p){ float s=1.;
#if STEPS > 0
  float t=.55; for(int i=0;i<STEPS;i++){ vec3 q=p+uSun*t; float h=hAt(q.xz,0.); s=min(s,1.-smoothstep(.05,.55+t*.12,h-q.y)); t*=1.75; }
#endif
  return s; }
float aoAt(vec3 p){ float a=max(0.,hAt(p.xz,1.8)-p.y)*.22+max(0.,hAt(p.xz,3.4)-p.y)*.1; return 1.-min(.62,a); }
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
    float m=min(min(t.x>.5?d.x:9.,t.y>.5?d.y:9.),t.z>.5?d.z:9.), w=fwidth(m)+.012; line=smoothstep(0.,w*1.3,m-.008);
    if(n0.y>.5){ vec2 c=fract(vL.xz+uE.xz)-.5; float r=length(c), r2=length(c+rot(qi,uSun).xz*.24); ao*=mix(.74,1.,smoothstep(.27,.43,r)); stSh=mix(.42,1.,smoothstep(.27,.34,r2)); }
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
  gl_FragColor=vec4(outc(c),1.);
}`;

/* ---------- géométrie d'une brique ---------- */
let SEG = 9, low = null;
function brickGeo([w, d]) {
  const P = [], N = [], S = [], I = [], hx = w / 2 - .012, hz = d / 2 - .012; const quad = (a, b, c, e, n) => { const o = P.length / 3; for (const v of [a, b, c, e]) { P.push(...v); N.push(...n); S.push(0, 0, 0); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  quad([-hx, 1.19, hz], [hx, 1.19, hz], [hx, 1.19, -hz], [-hx, 1.19, -hz], [0, 1, 0]); quad([-hx, 0, hz], [hx, 0, hz], [hx, 1.19, hz], [-hx, 1.19, hz], [0, 0, 1]); quad([hx, 0, -hz], [-hx, 0, -hz], [-hx, 1.19, -hz], [hx, 1.19, -hz], [0, 0, -1]); quad([hx, 0, hz], [hx, 0, -hz], [hx, 1.19, -hz], [hx, 1.19, hz], [1, 0, 0]); quad([-hx, 0, -hz], [-hx, 0, hz], [-hx, 1.19, hz], [-hx, 1.19, -hz], [-1, 0, 0]); quad([-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz], [0, -1, 0]);
  const R = .305, T = 1.4; for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) { const X = a + .5 - w / 2, Z = b + .5 - d / 2, o = P.length / 3; for (let i = 0; i <= SEG; i++) { const q = i / SEG * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); P.push(X + c * R, 1.19, Z + s * R, X + c * R, T, Z + s * R); N.push(c, 0, s, c, 0, s); S.push(c, s, 1, c, s, 1); } for (let i = 0; i < SEG; i++) { const k = o + i * 2; I.push(k, k + 1, k + 3, k, k + 3, k + 2); } const m = P.length / 3; for (let i = 0; i < SEG; i++) { const q = i / SEG * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); P.push(X + c * R, T, Z + s * R); N.push(0, 1, 0); S.push(c, s, 1); } for (let i = 1; i < SEG - 1; i++) I.push(m, m + i + 1, m + i); }
  const G0 = new THREE.BufferGeometry(); G0.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G0.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G0.setAttribute('aS', new THREE.Float32BufferAttribute(S, 3)); G0.setIndex(I); return G0;
}
let base = null, mats = []; const steps = () => [5, 4, 3, 0][Q.lvl];
function mat(t, loose) { const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...U, uE: { value: new THREE.Vector3(TYPES[t][0] / 2, BH, TYPES[t][1] / 2) } }, defines: { STEPS: steps(), ...(loose ? { LOOSE: 1 } : {}) } }); mats.push(m); return m; }
const inst = (t, cap, loose) => { const ge = new THREE.InstancedBufferGeometry(); for (const k in base[t].attributes) ge.setAttribute(k, base[t].attributes[k]); ge.setIndex(base[t].index); const mk = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); ge.setAttribute(n, a); return a; }; const o = { P: mk('aP'), C: mk('aC'), Q: loose ? mk('aQ') : null, n: 0, cap, lo: 1e9, hi: -1, ids: loose ? null : new Int32Array(cap) }; const m = new THREE.Mesh(ge, mat(t, loose)); m.frustumCulled = false; o.m = m; ge.instanceCount = 0; scene.add(m); return o; };

/* ---------- briques posées ---------- */
let ST = null, slot = null, LO = null; export const LCAP = 520;
const colors = []; export const colorOf = i => colors[g.col[i]];
function write(o, s, i) { const p = o.P.array, c = o.C.array, k = s * 4, C = colors[g.col[i]]; p[k] = cx(i); p[k + 1] = cy(i); p[k + 2] = cz(i); p[k + 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1; c[k] = C[0]; c[k + 1] = C[1]; c[k + 2] = C[2]; c[k + 3] = g.kind[i]; if (s < o.lo) o.lo = s; if (s > o.hi) o.hi = s; }
g.onShow = i => { const o = ST[g.ty[i]]; slot[i] = o.n; o.ids[o.n] = i; write(o, o.n, i); o.n++; };
g.onHide = i => { const o = ST[g.ty[i]], s = slot[i], l = --o.n; if (s !== l) { const j = o.ids[l]; o.ids[s] = j; slot[j] = s; const p = o.P.array, c = o.C.array; for (let k = 0; k < 4; k++) { p[s * 4 + k] = p[l * 4 + k]; c[s * 4 + k] = c[l * 4 + k]; } if (s < o.lo) o.lo = s; if (s > o.hi) o.hi = s; } };
const flush = o => { if (o.hi >= 0) { for (const a of [o.P, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(o.lo * 4, (Math.min(o.hi, o.cap - 1) - o.lo + 1) * 4); a.needsUpdate = true; } o.lo = 1e9; o.hi = -1; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; };

/* ---------- briques libres : remplies par loose.js ---------- */
export const loose = { begin() { for (const o of LO) o.n = 0; }, put(t, x, y, z, s, qx, qy, qz, qw, col, k) { const o = LO[t]; if (o.n >= LCAP) return; const i = o.n++ * 4, p = o.P.array, q = o.Q.array, c = o.C.array; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; q[i] = qx; q[i + 1] = qy; q[i + 2] = qz; q[i + 3] = qw; c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; c[i + 3] = k; }, end() { for (const o of LO) { if (o.n) for (const a of [o.P, o.Q, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; } } };

/* ---------- sol et plateau ---------- */
const FV = `varying vec2 vU; varying vec3 vP, vN; void main(){ vU=uv; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*p; }`;
const FLOOR = `${LIGHT} uniform sampler2D uPic, uZ; uniform vec2 uZN; uniform float uAll; varying vec2 vU; varying vec3 vP, vN;
void main(){ vec3 pc=texture2D(uPic,vU).rgb; pc=pow(pc,vec3(2.2)); vec2 u=vec2(vU.x,1.-vU.y); float tz=textureLod(uZ,u,0.).r, on=tz>0.?clamp((uT-tz)*2.2,0.,1.):0.; on=max(on,uAll>0.?smoothstep(0.,.5,uAll*2.4-distance(vP.xz,vec2(0.))/max(uHS.x,uHS.y)*2.):0.);
  float g0=dot(pc,vec3(.3,.6,.1)); vec3 a=mix(mix(vec3(g0),pc,.55)*.5+.05,pc,on);
  vec3 p=vP; float sh=sunAt(p+vec3(0.,.05,0.)), A=aoAt(p+vec3(0.,.2,0.)); vec3 V=normalize(cameraPosition-p), H=normalize(V+uSun);
  vec3 c=a*(uSky*.6*A+uSunC*uSun.y*sh*.98); c+=uSunC*pow(max(H.y,0.),180.)*sh*(.1+.35*on)+uSky*pow(1.-V.y,3.)*.12*A*on;
  vec2 cell=fract(u*uZN); float band=(cell.x+cell.y)*.5, q=(uT-tz)*1.7-.25; if(tz>0.&&q<1.4) c+=vec3(1.)*exp(-pow((band-q)*7.,2.))*.75;
  if(uAll>0.){ float d=distance(vP.xz,vec2(0.))/max(uHS.x,uHS.y)*2.; c+=vec3(1.)*exp(-pow((d-uAll*2.4)*5.,2.))*.6; }
  gl_FragColor=vec4(outc(c),1.); }`;
const RIM = `${LIGHT} uniform vec3 uC; varying vec2 vU; varying vec3 vP, vN; void main(){ vec3 V=normalize(cameraPosition-vP), H=normalize(V+uSun); float sh=sunAt(vP+vN*.2); vec3 c=uC*(mix(uGnd,uSky,vN.y*.5+.5)*.62+uSunC*max(dot(vN,uSun),0.)*sh)+uSunC*pow(max(dot(vN,H),0.),50.)*.4*sh; gl_FragColor=vec4(outc(c),1.); }`;
let world = null, hTex, zTex; export const zones = { n: 0, nx: 0, nz: 0, s: 1, left: null };
export const floorU = { uPic: { value: null }, uZ: { value: null }, uZN: { value: new THREE.Vector2(1, 1) }, uAll: { value: 0 } };
export function buildScene(d) {
  if (world) { scene.remove(world); world.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); } for (const o of ST || []) { scene.remove(o.m); o.m.geometry.dispose(); } mats = mats.filter(m => m.defines.LOOSE); hTex?.dispose(); zTex?.dispose(); floorU.uPic.value?.dispose();
  colors.length = 0; for (const p of g.pal) colors.push(lin(p.c)); const cnt = new Int32Array(TYPES.length); for (let i = 0; i < g.n; i++) if (g.st[i] !== 2) cnt[g.ty[i]]++; slot = new Int32Array(g.n); ST = TYPES.map((t, k) => inst(k, Math.max(1, cnt[k]), false)); for (let i = 0; i < g.n; i++) if (g.st[i] === 1) g.onShow(i); if (Q.lvl > 1) lod();
  hTex = new THREE.DataTexture(new Uint8Array(g.W * g.D), g.W, g.D, THREE.RedFormat); hTex.magFilter = THREE.LinearFilter; hTex.minFilter = THREE.LinearMipmapLinearFilter; hTex.generateMipmaps = true; hTex.unpackAlignment = 1; U.uH.value = hTex; U.uHS.value.set(g.W, g.D); U.uHM.value = 255 / 5 * BH; g.dirty = true;
  zones.s = Math.max(8, Math.round(g.W / 9)); zones.nx = Math.ceil(g.W / zones.s); zones.nz = Math.ceil(g.D / zones.s); zones.n = zones.nx * zones.nz; zones.left = new Int32Array(zones.n); for (let z = 0; z < g.D; z++) for (let x = 0; x < g.W; x++) if (g.top[x + g.W * z]) zones.left[zoneOf(x, z)]++;
  zTex = new THREE.DataTexture(new Float32Array(zones.n), zones.nx, zones.nz, THREE.RedFormat, THREE.FloatType); zones.left.forEach((v, i) => { zTex.image.data[i] = v ? 0 : .001; }); zTex.needsUpdate = true; floorU.uZ.value = zTex; floorU.uZN.value.set(g.W / zones.s, g.D / zones.s); floorU.uAll.value = 0;
  const pic = new THREE.CanvasTexture(paint(d, 1280)); pic.anisotropy = 4; floorU.uPic.value = pic; world = new THREE.Group(); const f = new THREE.Mesh(new THREE.PlaneGeometry(g.W, g.D).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: FV, fragmentShader: FLOOR.replaceAll('uZ,u', 'uZ,u*uZN/vec2(' + zones.nx + '.,' + zones.nz + '.)'), uniforms: { ...U, ...floorU }, defines: { STEPS: steps() } })); mats.push(f.material); world.add(f);
  const B = (w, h, dd, x, y, z) => new THREE.BoxGeometry(w, h, dd).translate(x, y, z), W2 = g.W / 2, D2 = g.D / 2, r = 1.3, rm = new THREE.ShaderMaterial({ vertexShader: FV, fragmentShader: RIM, uniforms: { ...U, uC: { value: new THREE.Color(d.rim) } }, defines: { STEPS: 0 } }); mats.push(rm); rm.userData.fix = true;
  world.add(new THREE.Mesh(mergeGeometries([B(g.W + r * 2, 3.4, r, 0, -1, -D2 - r / 2 - .02), B(g.W + r * 2, 3.4, r, 0, -1, D2 + r / 2 + .02), B(r, 3.4, g.D + .04, -W2 - r / 2 - .02, -1, 0), B(r, 3.4, g.D + .04, W2 + r / 2 + .02, -1, 0)]), rm));
  const sc = document.createElement('canvas'); sc.width = sc.height = 128; const x = sc.getContext('2d'), gr = x.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, 'rgba(20,8,40,.5)'); gr.addColorStop(.6, 'rgba(20,8,40,.28)'); gr.addColorStop(1, 'rgba(20,8,40,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const s = new THREE.Mesh(new THREE.PlaneGeometry(g.W * 1.5, g.D * 1.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })); s.position.set(-5, -9, 0); world.add(s); scene.add(world);
  document.getElementById('app').style.background = `radial-gradient(120% 90% at 50% 35%, ${d.bg[0]}, ${d.bg[1]})`; U.uSky.value.set(d.nuit ? '#c9c4ff' : '#e6f0ff'); U.uGnd.value.set(d.nuit ? '#6a5fb0' : '#c4a48f'); U.uSunC.value.set(d.nuit ? '#ffffff' : '#fff1d8');
}
export const zoneOf = (x, z) => (x / zones.s | 0) + zones.nx * (z / zones.s | 0);
export function zoneClean(k) { zTex.image.data[k] = Math.max(.01, U.uT.value); zTex.needsUpdate = true; }
export const zoneMid = k => [((k % zones.nx) + .5) * zones.s - g.W / 2, ((k / zones.nx | 0) + .5) * zones.s - g.D / 2];

/* ---------- ondes de choc dans les briques ---------- */
let wi = 0; export function wave(x, z, a) { const w = U.uW.value[wi++ & 3]; w.set(x, z, 0, a); }

/* ---------- caméra ---------- */
export const cam = { x: 0, z: 0, y: 0, d: 60, yaw: 0, pitch: .98, tx: 0, tz: 0, td: 60, tyaw: 0, tp: .98, sh: 0, kick: 0, fit: 60, k: 9 };
export function fitDist(w, d, m = 1.06) { const f = Math.tan(camera.fov * Math.PI / 360), a = view.w / view.h, p = cam.tp; return Math.max(w * m / (2 * f * a) + d * .32, d * m * Math.sin(p) / (2 * f) + d * .3); }
/** Distance de jeu : une brique garde une taille confortable sous le doigt. */
export const playDist = px => view.h / (2 * Math.tan(camera.fov * Math.PI / 360) * px);
export const shake = v => { cam.sh = Math.min(1.2, Math.max(cam.sh, v)); };
const tmp = new THREE.Vector3(), rc = new THREE.Raycaster(), v2 = new THREE.Vector2();
export function updCam(dt, S) {
  const mx = g.W / 2, mz = g.D / 2; cam.tx = clamp(cam.tx, -mx, mx); cam.tz = clamp(cam.tz, -mz, mz); cam.x = damp(cam.x, cam.tx, cam.k, dt); cam.z = damp(cam.z, cam.tz, cam.k, dt); cam.d = damp(cam.d, cam.td, cam.k * .7, dt); cam.yaw = damp(cam.yaw, cam.tyaw, cam.k, dt); cam.pitch = damp(cam.pitch, cam.tp, cam.k * .6, dt); cam.y = damp(cam.y, Math.max(0, topAt(cam.x, cam.z)) * BH * .35, 3, dt);
  cam.sh = Math.max(0, cam.sh - dt * 2.6); cam.kick = damp(cam.kick, 0, 9, dt); const d = cam.d * (1 - cam.kick * .05), s = cam.sh * cam.sh * S * d * .018, c = Math.cos(cam.pitch), t = G.t * 60 + performance.now() * .04;
  tmp.set(cam.x + Math.sin(t * .9) * s, cam.y + Math.sin(t * 1.3 + 2) * s, cam.z + Math.sin(t * 1.1 + 4) * s); camera.position.set(tmp.x + Math.sin(cam.yaw) * c * d, tmp.y + Math.sin(cam.pitch) * d, tmp.z + Math.cos(cam.yaw) * c * d); camera.lookAt(tmp); camera.near = Math.max(.5, d * .04); camera.far = d * 5 + 200; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
export function rayAt(sx, sy) { v2.set(sx / view.w * 2 - 1, 1 - sy / view.h * 2); rc.setFromCamera(v2, camera); return rc.ray; }
export function toScreen(x, y, z) { tmp.set(x, y, z).project(camera); return { x: (tmp.x + 1) / 2 * view.w, y: (1 - tmp.y) / 2 * view.h, in: tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1, nx: tmp.x, ny: tmp.y }; }
export function hudPoint(sx, sy, k = .3, out = {}) { const r = rayAt(sx, sy), d = cam.d * k; out.x = r.origin.x + r.direction.x * d; out.y = r.origin.y + r.direction.y * d; out.z = r.origin.z + r.direction.z * d; return out; }

/* ---------- particules : petits tenons, anneaux, halos ---------- */
const PN = 420; let pm, PT = [], rings = [], glowT; const M = new THREE.Matrix4(), qq = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), cc = new THREE.Color(), ax = new THREE.Vector3();
export function chips(x, y, z, n, col, sp = 9, up = 9) { for (let i = 0; i < n && PT.length < PN; i++) { const a = rand(6.283), v = rand(.3, 1) * sp; PT.push({ x, y: y + .6, z, vx: Math.cos(a) * v, vy: rand(.4, 1) * up, vz: Math.sin(a) * v, t: 0, l: rand(.45, .95), s: rand(.5, 1.15), c: col, r: rand(6), w: rand(-14, 14) }); } }
export function ring(x, y, z, r, col = 0xffffff, l = .5, a = .9) { const o = rings.find(o => !o.visible) || rings[0]; o.visible = true; o.position.set(x, y + .15, z); o.userData = { t: 0, l, r, a }; o.material.uniforms.c.value.set(col); }
const glows = []; export function glow(x, y, z, r, col = 0xffffff, l = .25) { const o = glows.find(o => !o.visible) || glows[0]; o.visible = true; o.position.set(x, y, z); o.material.color.set(col); o.userData = { t: 0, l, r }; }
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
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' }); renderer.setClearColor(0, 0); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(30, 1, 1, 600);
  const s = new THREE.DirectionalLight(0xfff1d8, 2.6); s.position.copy(SUN).multiplyScalar(50); scene.add(s, new THREE.HemisphereLight(0xe6f0ff, 0xb08f78, 1.9));
  base = TYPES.map(brickGeo); LO = TYPES.map((t, k) => inst(k, LCAP, true)); pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(.24, .24, .2, 7), new THREE.MeshLambertMaterial(), PN); pm.frustumCulled = false; pm.count = 0; scene.add(pm);
  const rg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); rings = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { c: { value: new THREE.Color() }, o: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float o; void main(){ float r=length(u); float a=smoothstep(.72,.93,r)*smoothstep(1.,.95,r); gl_FragColor=vec4(c,a*o); }' })); m.visible = false; m.frustumCulled = false; m.renderOrder = 5; scene.add(m); return m; });
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.3, 'rgba(255,255,255,.6)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); glowT = new THREE.CanvasTexture(c); for (let i = 0; i < 6; i++) { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); o.visible = false; o.renderOrder = 6; scene.add(o); glows.push(o); }
  resize();
}
export function resize() { const w = innerWidth, h = innerHeight; view.w = w; view.h = h; view.port = h > w; view.rem = clamp(Math.min(w, h) / 390 * 16, 13, 24); document.documentElement.style.fontSize = view.rem + 'px'; Q.dpr = Math.min(devicePixelRatio || 1, [2, 1.6, 1.3, 1][Q.lvl]); renderer.setPixelRatio(Q.dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
/** Tenons à six pans quand le téléphone peine. */
function lod() { if (Q.lvl > 1 && !low) { SEG = 6; low = TYPES.map(brickGeo); SEG = 9; } const B = Q.lvl > 1 ? low : base; for (const S of [ST, LO]) S?.forEach((o, t) => { const ge = o.m.geometry; for (const k in B[t].attributes) ge.setAttribute(k, B[t].attributes[k]); ge.setIndex(B[t].index); }); }
export function setQuality(l) { l = clamp(l, 0, 3); if (l === Q.lvl) return; Q.lvl = l; lod(); for (const m of mats) if (!m.userData.fix) { m.defines.STEPS = steps(); m.needsUpdate = true; } resize(); }
/** Avance tout ce qui n'est que décor : horloges des shaders, ondes, particules. */
export function anim(dt) { U.uT.value += dt; if (U.uBuild.value < 20) U.uBuild.value += dt; for (const w of U.uW.value) if (w.z < 5) w.z += dt; if (floorU.uAll.value > 0) floorU.uAll.value += dt; updFX(dt); }
export function render() {
  if (g.dirty && hTex) { const a = hTex.image.data, t = g.top; for (let i = 0; i < a.length; i++) a[i] = Math.min(255, t[i] * 5); hTex.needsUpdate = true; g.dirty = false; } for (const o of ST || []) flush(o); renderer.render(scene, camera);
}
