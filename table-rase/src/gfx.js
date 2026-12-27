// Rendu : blocs instanciées triées selon la distance, ombres calculées sur la carte des hauteurs, ciel, sol, caméra, particules.
import * as THREE from 'three';
import { G, clamp, damp, lerp, rand, smooth, on, rng } from './state.js';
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
export const U = { uT: { value: 0 }, uSun: { value: SUN }, uH: { value: null }, uHS: { value: new THREE.Vector2(1, 1) }, uHM: { value: 1 }, uW: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 99, 0)) }, uBuild: { value: 99 }, uHi: { value: 0 }, uSky: { value: new THREE.Color('#dfeeff') }, uGnd: { value: new THREE.Color('#b9a18f') }, uSunC: { value: new THREE.Color('#fff3dc') }, uF: { value: new THREE.Vector4(0, 0, 1, 0) }, uFog: { value: new THREE.Vector4(1, 1, 1, 0) }, uHor: { value: new THREE.Color('#ffe9b0') }, uZen: { value: new THREE.Color('#ffb040') }, uShd: { value: 1 }, uHiR: { value: new THREE.Vector4(0, 0, 0, 0) } };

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
attribute vec4 aP; attribute vec4 aC; attribute vec4 aS;
#ifdef LOOSE
attribute vec4 aQ;
#else
uniform float uBuild; uniform vec4 uW[4]; uniform vec4 uF;
#endif
varying vec3 vP, vN, vL; varying vec4 vC; varying float vR; varying vec3 vB;
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){
  vec3 p=position; vL=p; vC=aC; vR=fract(aP.w); vB=vec3(aS.w,0.,0.);
#ifdef LOOSE
  float e=min(1.,fract(aC.w)*1.7); e=1.-(1.-e)*(1.-e); float r=fract(sin(dot(aS.xyz,vec3(12.9,78.2,37.7)))*43758.5), r2=fract(r*57.3); vB.y=r; // la botte s'ouvre : chaque brin s'écarte et tournoie
  vec3 ax=normalize(aS.xyz+vec3(r-.5,r2-.5,.31)); float an=e*(2.+r*7.)*(.35+.3*aS.w); vec4 q=vec4(ax*sin(an),cos(an)); vec3 c=aS.xyz-vec3(0.,.6,0.);
  p=rot(q,position-aS.xyz)*mix(1.-smoothstep(0.,.62,e),1.,aS.w)+c*(1.+e*(.8+(r2*2.2+.6)*aS.w))+ax*e*r*(.3+aS.w*.9); p=rot(aQ,p*aP.w)+aP.xyz; vN=rot(aQ,rot(q,normal));
#else
  float y=0.; if(uBuild<20.){ float d=length(aP.xz)*.022+fract(aP.w*7.3)*.35+aP.y*.035; float k=uBuild-d; y= k<.5 ? 34.*(1.-pow(max(k,0.)/.5,2.)) : 1.1*abs(sin((k-.5)*15.))*exp(-(k-.5)*9.); if(k<0.) y=400.; }
  for(int i=0;i<4;i++){ float d=distance(aP.xz,uW[i].xy), f=d-uW[i].z*30.; y+=uW[i].w*exp(-f*f*.09)*exp(-d*.045); }
  float fd=distance(aP.xz,uF.xy); y+=uF.w*exp(-fd*fd/(uF.z*uF.z));
  p+=aP.xyz; p.y+=y; vN=normal;
#endif
  vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
/* Paille : des brins couchés dans le sens de la botte, coupés net aux deux bouts, serrés par deux ficelles. */
export const PAILLE = `
uniform vec3 uHor, uZen; const vec3 OR=vec3(1.,.7,.27);
float hh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
/* Une couche de brins. p : le long, en travers. Rend : relief en travers (-1 à 1), teinte (0 à 1), plein (0 : creux entre deux brins). */
vec3 brins(vec2 p, float s){ float v=p.y+sin(p.x*1.7+s*9.)*.28, id=floor(v), f=fract(v)-.5, r=hh(vec2(id,s)), u=p.x*(.55+r*.5)+r*19., g=floor(u), k=fract(u); return vec3(f*2., hh(vec2(id+g*37.,s+3.)), smoothstep(.5,.3,abs(f))*smoothstep(0.,.03,k)*smoothstep(1.,.97,k)); }
/* Tas de brins : une couche de fond, deux couches éparses en biais par-dessus. Rend le relief (x : le long, y : en travers), la teinte et l'ombre du creux. */
vec4 tas(vec2 p, float s){ vec3 a=brins(p*vec2(1.2,17.),s), b=brins(mat2(.94,.34,-.34,.94)*p*vec2(1.2,13.)+3.,s+.37), c=brins(mat2(.9,-.44,.44,.9)*p*vec2(1.2,12.)+7.,s+.71); vec4 o=vec4(0.,a.x,a.y,a.z); float m=c.z*step(.62,c.y); o=mix(o,vec4(-.3*c.x,c.x,fract(c.y*7.3),1.),m); m=b.z*step(.58,b.y); return mix(o,vec4(.35*b.x,b.x,.35+.65*fract(b.y*5.7),1.),m); }
/* Bout de botte : les brins coupés, de petits tubes. */
vec4 coupe(vec2 p, float s){ p*=11.; float r=floor(p.y); p.x+=mod(r,2.)*.5+hh(vec2(r,s))*.3; vec2 i=floor(p), f=fract(p)-.5; float h=hh(i+s*7.), l=length(f+(vec2(h,fract(h*17.))-.5)*.22)/(.36+.13*h); return vec4(f*1.6*step(l,1.),h,smoothstep(1.15,.9,l)*mix(.35,1.,smoothstep(.38,.6,l))); }
/* Couleur d'un brin : la teinture ne prend jamais partout pareil, quelques brins restent blonds. */
vec3 brin(vec3 a, float t){ float l=dot(a,vec3(.35,.5,.15)); vec3 c=a*(.62+.62*t); return mix(c,OR*(.35+l*.9),smoothstep(.84,.9,fract(t*13.7))*.5); }
/* Lumière : douce, un peu à travers, et un lustre le long des brins. */
vec3 eclaire(vec3 a, vec3 N, vec3 T, vec3 V, float A, float sh, float g){ float nl=max((dot(N,uSun)+.18)/1.18,0.); vec3 H=normalize(V+uSun); float th=dot(T,H), s=pow(max(1.-th*th,0.),26.)*max(dot(N,H),0.); return a*(mix(uGnd,uSky,N.y*.35+.6)*.74*A+uSunC*(nl*1.02+.1)*sh)+(a*.6+OR*.25)*uSunC*s*.34*sh*g; }
`;
const FRAG = `
${LIGHT} ${PAILLE}
uniform vec3 uE; uniform float uHi; uniform vec4 uHiR, uF;
varying vec3 vP, vN, vL; varying vec4 vC; varying float vR; varying vec3 vB;
vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.); }
void main(){
  float k=floor(vC.w+.01), sw=step(.5,vB.x), sh=1., A=1., cr=1., dent=0., fil=0., fer=0., net=1.; vec3 N=normalize(vN), V=normalize(cameraPosition-vP), a=vC.rgb, l=vec3(vL.x,vL.y-.6,vL.z), G0=N, an=abs(N); if(dot(N,V)<0.&&sw>.5){ N=-N; G0=N; }
  bool X=uE.x>uE.z+.1||(uE.x>uE.z-.1&&vR>.5); vec3 T=X?vec3(1.,0.,0.):vec3(0.,0.,1.); float al=dot(l,T), L=X?uE.x:uE.z, W=X?uE.z:uE.x, ac=X?l.z:l.x; bool bout=(X?an.x:an.z)>max(an.y,X?an.z:an.x), haut=!bout&&an.y>.6; vec3 Bt=haut?(X?vec3(0.,0.,1.):vec3(1.,0.,0.)):vec3(0.,1.,0.);
  if(k>.5&&k<1.5) a=vec3(1.,.6,.06); else if(k>1.5&&k<2.5) a=vec3(.085,.05,.035); else if(k>2.5&&k<3.5) a=hue(l.x*.16+l.z*.13+l.y*.25+vP.x*.05+vP.z*.04-uT*.22)*.9+.06; else if(k>3.5&&k<4.5) a*=.72; else if(k>4.5) a=vec3(1.,.72,.3); a*=.93+.14*vR;
#ifdef LOOSE
  float t=vB.y; if(sw<.5){ vec4 q=tas(vec2(al,haut?ac:l.y+ac),vB.y*9.); t=q.z; cr=q.w; N=normalize(N+Bt*q.y*.5); }
#else
  vec2 p=bout?vec2(X?l.z:l.x,l.y):vec2(al,haut?ac:l.y); float s=floor(vR*97.)+(haut?0.:bout?5.:9.)+(dot(N,vec3(1.))>0.?0.:2.), px=max(fwidth(p.x),fwidth(p.y)), t; net=1.-smoothstep(.035,.13,px); vec4 q=vec4(0.,0.,.5,.86);
  if(net>.01&&sw<.5){ vec4 z=bout?coupe(p,s):tas(p,s); q=mix(q,z,net); } t=q.z; cr=q.w; if(sw>.5) t=vB.x-1.;
  if(!bout&&sw<.5){ float c=L>.9?abs(abs(al)-L*.56):abs(al), g=1.-smoothstep(.03,.05+px,c); dent=exp(-c*7.)*(1.-smoothstep(.1,.3,px)); fil=g*(1.-smoothstep(.12,.3,px)); q.x+=dent*.9*sign(L>.9?(abs(al)-L*.56)*sign(al):al); }
  if(k>3.5&&k<4.5&&sw<.5){ float c=min(L>.9?abs(abs(al)-L*.5):abs(al),bout?9.:abs(haut?ac:l.y)), w=bout?min(abs(l.y),abs(ac)):c; fer=1.-smoothstep(.13,.14+px,w); fil=0.; }
  N=normalize(N+(bout?Bt*q.y+(X?vec3(0.,0.,1.):vec3(1.,0.,0.))*q.x:Bt*q.y+T*q.x)*.62*(1.-fer)*(.35+.65*net));
  vec3 B=vec3(uE.x,.6,uE.z), d=B-abs(l); vec3 tt=1.-step(.75,an); float m=min(min(tt.x>.5?d.x:9.,tt.y>.5?d.y:9.),tt.z>.5?d.z:9.); if(sw<.5) cr*=mix(.5,1.,smoothstep(-.02,.17+px,m+.02)); // le creux entre deux bottes
  sh=sunAt(vP+G0*.12); A=aoAt(vP+G0*.35);
#endif
  vec3 c0=brin(a,t); c0=mix(c0,vec3(.86,.72,.48)*(.75+.35*step(.5,fract((haut?ac:l.y)*9.+al*16.))),fil*.85*step(k,1.5)); c0*=1.-.3*dent;
  vec3 c=eclaire(c0*mix(.3,1.,cr),N,T,V,A,sh,(1.-fer)*(k>.5&&k<1.5?2.6:1.));
  if(fer>.01){ vec3 R=reflect(-V,G0); vec3 m=mix(uHor*.5,uZen,smoothstep(-.2,.8,R.y)); m=mix(vec3(dot(m,vec3(.3,.6,.1))),m,.35)*(.22+.2*hh(floor(vP.xy*3.+vP.z*2.)))+uSunC*(pow(max(dot(R,uSun),0.),30.)*1.6*sh+.12*max(dot(G0,uSun),0.)*sh); c=mix(c,m*vec3(.82,.88,1.)*mix(.6,1.,A),fer); }
  if(k>.5&&k<1.5) c+=vec3(1.,.72,.25)*(.25+.75*pow(.5+.5*sin(t*40.+uT*3.),8.))*.5*A*cr;
  if(k>1.5&&k<2.5){ float e=.55+.45*sin(uT*5.+vR*9.+al*2.); c+=(vec3(2.4,.62,.06)*pow(1.-cr,1.4)+vec3(1.5,.3,.03)*smoothstep(.82,.95,t))*e*(.55+.6*exp(-dot(l,l))); } // braises entre les brins
  if(k>4.5){ float e=.8+.2*sin(uT*2.6); c=mix(c,vec3(1.,.74,.32)*1.35,.5)+vec3(1.6,1.05,.4)*(.35+.65*(1.-cr))*e; }
#ifndef LOOSE
  { float fd=distance(vP.xz,uF.xy)/max(uF.z,.01); c+=vec3(1.,.72,.3)*(1.-cr)*exp(-fd*fd*1.6)*min(1.,uF.w*2.2)*.9; } // le coup laisse passer un peu de lumière entre les brins
  c+=(vec3(1.)-c)*uHi*step(abs(vP.x-uHiR.x),uHiR.z)*step(abs(vP.z-uHiR.y),uHiR.w)*(.5+.5*sin(uT*8.))*.5;
#endif
  gl_FragColor=vec4(haze(outc(c),vP),1.);
}`;

/* ---------- géométrie : une botte aux arêtes rondes, des brins qui dépassent, et la même éventrée ---------- */
const HY = .595; function assemble(tris, S) { const P = [], N = [], Q = []; for (const [a, b, c, s] of tris) { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, m = n.map(v => v / l), o = s || [0, HY, 0], out = m[0] * (a[0] + b[0] + c[0] - 3 * o[0]) + m[1] * (a[1] + b[1] + c[1] - 3 * o[1]) + m[2] * (a[2] + b[2] + c[2] - 3 * o[2]) >= 0; for (const v of out ? [a, b, c] : [a, c, b]) { P.push(...v); N.push(...(out ? m : m.map(v => -v))); Q.push(...(s || [0, 0, 0]), 0); } }
  const G0 = new THREE.BufferGeometry(); G0.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G0.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G0.setAttribute('aS', new THREE.Float32BufferAttribute(Q, 4)); G0.setIndex([...Array(P.length / 3).keys()]); return G0; }
/** b : largeur de la taille des arêtes (0 : un simple pavé, l'arête est peinte). */
function blockGeo([w, d], b = .13) {
  const h = [w / 2 - .012, HY, d / 2 - .012], T = [], at = (s, k) => s.map((v, i) => v * (i === k ? h[i] : h[i] - b) + (i === 1 ? HY : 0)), S = [-1, 1], quad = (a, b, c, e) => T.push([a, b, c], [a, c, e]);
  for (let k = 0; k < 3; k++) { const u = (k + 1) % 3, v = (k + 2) % 3; for (const s of S) { const c = (x, y) => { const q = []; q[k] = s; q[u] = x; q[v] = y; return at(q, k); }; quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)); } if (b) for (const s of S) for (const t of S) { const c = (x, f) => { const q = []; q[k] = x; q[u] = s; q[v] = t; return at(q, f); }; quad(c(-1, u), c(1, u), c(1, v), c(-1, v)); } }
  if (b) for (const x of S) for (const y of S) for (const z of S) T.push([at([x, y, z], 0), at([x, y, z], 1), at([x, y, z], 2)]); return assemble(T);
}
/** Casse le bloc en n morceaux par des coupes planes au hasard : des mottes qui se recollent exactement. */
function shardGeo([w, d], n) {
  const R = rng(w * 31 + d * 7 + n), h = [w / 2 - .012, HY, d / 2 - .012], box = []; for (let k = 0; k < 3; k++) for (const s of [-1, 1]) box.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const q = []; q[k] = s * h[k]; q[(k + 1) % 3] = x * h[(k + 1) % 3]; q[(k + 2) % 3] = y * h[(k + 2) % 3]; q[1] += HY; return q; }));
  const mid = F => { const c = [0, 0, 0]; let m = 0; for (const f of F) for (const p of f) { for (let i = 0; i < 3; i++) c[i] += p[i]; m++; } return c.map(v => v / m); }, size = F => { const a = [9, 9, 9], b = [-9, -9, -9]; for (const f of F) for (const p of f) for (let i = 0; i < 3; i++) { a[i] = Math.min(a[i], p[i]); b[i] = Math.max(b[i], p[i]); } return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); };
  const cut = (F, n, o) => { const out = [], cap = [], D = p => (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1] + (p[2] - o[2]) * n[2]; for (const f of F) { const r = []; f.forEach((p, i) => { const q = f[(i + 1) % f.length], a = D(p), b = D(q); if (a <= 0) r.push(p); if (a < 0 !== b < 0 && a !== b) { const t = a / (a - b), m = p.map((v, k) => v + (q[k] - v) * t); r.push(m); cap.push(m); } }); if (r.length > 2) out.push(r); } if (cap.length > 2) { const c = mid([cap]), u = cap[0].map((v, i) => v - c[i]), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], A = p => Math.atan2((p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1] + (p[2] - c[2]) * v[2], (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] + (p[2] - c[2]) * u[2]); out.push(cap.sort((a, b) => A(a) - A(b))); } return out; };
  const L = [box]; while (L.length < n) { L.sort((a, b) => size(b) - size(a)); const F = L.shift(), a = [R() - .5, (R() - .5) * .7, R() - .5], l = Math.hypot(...a) || 1, m = a.map(v => v / l), o = mid(F).map(v => v + (R() - .5) * .25); L.push(cut(F, m, o), cut(F, m.map(v => -v), o)); }
  const T = []; for (const F of L) { const c = mid(F); for (const f of F) for (let i = 1; i < f.length - 1; i++) T.push([f[0], f[i], f[i + 1], c]); } return assemble(T);
}
/** Ajoute n brins libres. Botte posée : ils sortent des faces. Botte éventrée (vol) : ils sont tout le bloc, chacun tourne autour de son milieu. */
function pousse(G0, [w, d], n, vol) {
  const R = rng(w * 53 + d * 17 + n), P = [...G0.attributes.position.array], N = [...G0.attributes.normal.array], Q = [...G0.attributes.aS.array], X = w > d || (w === d && !vol), nrm = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let i = 0; i < n; i++) {
    let o, dir, len, no, wd = .022 + R() * .014; if (vol) { o = [(R() - .5) * (w - .3), .1 + R() * 1, (R() - .5) * (d - .3)]; dir = nrm([(X ? 1 : .35) * (R() - .5), (R() - .5) * .5, (X ? .35 : 1) * (R() - .5)]); len = .7 + R() * .9; no = nrm([R() - .5, 1, R() - .5]); wd *= 1.15; }
    else { const f = i % 6; no = f < 2 ? [0, 1, 0] : f === 2 ? [1, 0, 0] : f === 3 ? [-1, 0, 0] : f === 4 ? [0, 0, 1] : [0, 0, -1]; const a = R() * 2 - 1, b = R() * 2 - 1; o = f < 2 ? [a * w / 2, 1.16, b * d / 2] : f < 4 ? [no[0] * (w / 2 - .03), .15 + (b * .5 + .5) * .95, a * d / 2] : [a * w / 2, .15 + (b * .5 + .5) * .95, no[2] * (d / 2 - .03)]; dir = nrm([no[0] * .55 + (R() - .5) * 1.5, no[1] * .5 + (R() - .5) * (f < 2 ? .1 : 1.2), no[2] * .55 + (R() - .5) * 1.5]); len = .28 + R() * .42; }
    const sd = nrm(crs(dir, no)).map(v => v * wd), a = o.map((v, k) => v - (vol ? dir[k] * len / 2 : 0)), e = a.map((v, k) => v + dir[k] * len), t = 1 + R() * .999, pts = [a.map((v, k) => v - sd[k]), a.map((v, k) => v + sd[k]), e.map((v, k) => v + sd[k] * .6), e.map((v, k) => v - sd[k] * .6)], nn = nrm(crs(sd, dir)); if (nn[1] < 0) for (let k = 0; k < 3; k++) nn[k] *= -1;
    for (const T of [[0, 1, 2], [0, 2, 3], [2, 1, 0], [3, 2, 0]]) for (const k of T) { P.push(...pts[k]); N.push(...nn); Q.push(...(vol ? [...o, 1] : [0, 0, 0, t])); }
  }
  const G1 = new THREE.BufferGeometry(); G1.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G1.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G1.setAttribute('aS', new THREE.Float32BufferAttribute(Q, 4)); G1.setIndex([...Array(P.length / 3).keys()]); return G1;
}
let base = null, low = null, flat = null, bris = null, bris2 = null, mats = []; const steps = () => [5, 4, 3, 0][Q.lvl];
function mat(t, loose, far) { const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...U, uE: { value: new THREE.Vector3(TYPES[t][0] / 2, BH, TYPES[t][1] / 2) } }, defines: { STEPS: steps(), ...(loose ? { LOOSE: 1 } : {}), ...(far ? { FAR: 1 } : {}) }, side: THREE.FrontSide }); mats.push(m); return m; }
const inst = (t, cap, geo, loose, far) => { const ge = new THREE.InstancedBufferGeometry(); for (const k in geo[t].attributes) ge.setAttribute(k, geo[t].attributes[k]); ge.setIndex(geo[t].index); const mk = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); ge.setAttribute(n, a); return a; }; const o = { P: mk('aP'), C: mk('aC'), Q: loose ? mk('aQ') : null, n: 0, cap }; o.grow = () => { cap = o.cap = Math.ceil(o.cap * 1.7); for (const [k, n] of [['P', 'aP'], ['C', 'aC']]) { const old = o[k].array; o[k] = mk(n); o[k].array.set(old); } }; const m = new THREE.Mesh(ge, mat(t, loose, far)); m.frustumCulled = false; o.m = m; ge.instanceCount = 0; scene.add(m); return o; };

/* ---------- blocs posées : une liste par parcelle, puis tri par distance et par champ de vision ---------- */
let VIS = [], DR = null, slot = null, LO = null, BI = null, stale = true; export const LCAP = 520;
const colors = PAL.map(p => lin(p.c)); export const colorOf = i => colors[g.col[i]], colorAt = c => colors[c];
g.onShow = i => { const v = VIS[i / g.CAP | 0]; slot[i] = v.n; v.ids[v.n++] = i; stale = true; };
g.onHide = i => { const v = VIS[i / g.CAP | 0], s = slot[i], l = --v.n; if (s !== l) { const j = v.ids[l]; v.ids[s] = j; slot[j] = s; } stale = true; };
/** Prépare l'affichage d'une parcelle qui vient d'arriver. */
function fill(s) { const v = VIS[s.s]; v.n = 0; for (let i = s.s * g.CAP, e = i + s.n; i < e; i++) { const w = i * 8, C = colors[g.col[i]]; BI[w] = cx(i); BI[w + 1] = cy(i); BI[w + 2] = cz(i); BI[w + 3] = (Math.sin((i % g.CAP) * 12.9898) * 43758.5453 % 1 + 1) % 1; BI[w + 4] = C[0]; BI[w + 5] = C[1]; BI[w + 6] = C[2]; BI[w + 7] = g.kind[i]; if (g.st[i] === 1) g.onShow(i); } stale = true; }
const lc = { x: 1e9, y: 0, z: 0, a: 0, b: 0, c: 0, f: 0, q: -1 }; export const drawn = { n: 0, near: 0, mid: 0 };
/** Range chaque bloc visible dans l'un des trois niveaux : arêtes taillées, arêtes vives, simple boîte. Ce qui est hors champ n'est pas envoyé. */
function sift() {
  const e = camera.matrixWorld.elements, px = e[12], py = e[13], pz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], mv = (px - lc.x) ** 2 + (py - lc.y) ** 2 + (pz - lc.z) ** 2, all = U.uBuild.value < 20;
  if (!stale && !all && mv < .5 && fx * lc.a + fy * lc.b + fz * lc.c > .9988 && Math.abs(lc.f - camera.fov) < 1 && lc.q === Q.lvl) return; stale = false; Object.assign(lc, { x: px, y: py, z: pz, a: fx, b: fy, c: fz, f: camera.fov, q: Q.lvl });
  const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect, rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6], k = view.h / 2 / tv, d0 = (k / [9, 12, 20, 30][Q.lvl]) ** 2, d1 = (k / [8, 9.5, 13, 18][Q.lvl]) ** 2, kh = Math.hypot(1, th), kv = Math.hypot(1, tv), H = th * 1.03 + .06 * kh, V = tv * 1.03 + .06 * kv, { ty, CAP } = g; drawn.n = 0; for (const l of DR) for (const o of l) o.n = 0;
  for (const v of VIS) { if (!v.n) continue; let full = all; if (!all) { // toute la parcelle hors champ, ou toute dedans ?
      const s = g.S[v.s], hh = s.hi * BH / 2 + 4, r = Math.hypot(g.pw / 2, g.pd / 2, hh), x = (s.ix + .5) * g.pw - g.W / 2 - px, y = hh - py, z = (s.iz + .5) * g.pd - g.D / 2 - pz, f = x * fx + y * fy + z * fz, a = Math.abs(x * rx + y * ry + z * rz), b = Math.abs(x * ux + y * uy + z * uz); if (f < -r || a > f * th + r * kh || b > f * tv + r * kv) continue; full = f > r && a < f * th - r * kh && b < f * tv - r * kv; }
    const { ids, n } = v; for (let s = 0; s < n; s++) { const i = ids[s], w = i * 8, x = BI[w] - px, y = BI[w + 1] + .6 - py, z = BI[w + 2] - pz; if (!full) { const f = x * fx + y * fy + z * fz; if (f < -4) continue; const a = x * rx + y * ry + z * rz; if (a > f * H + 4.6 || -a > f * H + 4.6) continue; const b = x * ux + y * uy + z * uz; if (b > f * V + 4.6 || -b > f * V + 4.6) continue; }
      const d = x * x + y * y + z * z, o = DR[d < d0 ? 0 : d < d1 ? 1 : 2][ty[i]]; if (o.n >= o.cap) o.grow(); const q = o.n++ * 4, P = o.P.array, K = o.C.array; P[q] = BI[w]; P[q + 1] = BI[w + 1]; P[q + 2] = BI[w + 2]; P[q + 3] = BI[w + 3]; K[q] = BI[w + 4]; K[q + 1] = BI[w + 5]; K[q + 2] = BI[w + 6]; K[q + 3] = BI[w + 7]; } }
  DR.forEach((l, q) => { let c = 0; for (const o of l) { if (o.n) for (const a of [o.P, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; c += o.n; } drawn.n += c; if (q === 0) drawn.near = c; if (q === 1) drawn.mid = c; });
}

/* ---------- blocs libres : remplies par loose.js ---------- */
export const loose = { begin() { for (const o of LO) o.n = 0; }, put(t, x, y, z, s, qx, qy, qz, qw, col, k) { const o = LO[t]; if (o.n >= LCAP) return; const i = o.n++ * 4, p = o.P.array, q = o.Q.array, c = o.C.array; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = s; q[i] = qx; q[i + 1] = qy; q[i + 2] = qz; q[i + 3] = qw; c[i] = col[0]; c[i + 1] = col[1]; c[i + 2] = col[2]; c[i + 3] = k; }, end() { for (const o of LO) { if (o.n) for (const a of [o.P, o.Q, o.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } o.m.geometry.instanceCount = o.n; o.m.visible = o.n > 0; } } };

/* ---------- sol et plateau ---------- */
const FV = `varying vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`, FN = 11; // le sol déborde de la fenêtre : on y voit les parcelles déjà vidées
const FLOOR = `${LIGHT} uniform highp sampler2DArray uPic; uniform sampler2D uZ, uMap; uniform vec2 uZN, uPS; uniform vec4 uWin; uniform float uOff; varying vec3 vP;
void main(){ float cd=distance(vP,cameraPosition), mo=1.-smoothstep(16.,44.,cd), fp=step(.01,uFog.a); vec2 u=(vP.xz+uHS*.5), q=u/uPS, f=fract(q); float ly=texelFetch(uMap,ivec2(floor(q)+uOff+.5),0).r*255.; vec3 pc=vec3(1.);
  if(ly<200.) pc=textureGrad(uPic,vec3(f,ly),dFdx(q),dFdy(q)).rgb; pc=pow(pc,vec3(2.2)); vec2 gp=u*7.; float gr=fract(sin(dot(floor(gp),vec2(12.9,78.2)))*43758.5), gn=mo*fp, wax=sin(u.x*9.+u.y*13.+sin(u.y*3.)*2.)*.5+.5; pc=mix(pc,vec3(.95,.9,.8),(gr*.2+wax*.1)*gn+.05*fp); vec2 bd=min(f,1.-f)*uPS; float gro=mix(1.,mix(.8,1.,smoothstep(.0,.12,min(bd.x,bd.y))),fp); if(ly<200.) pc=mix(vec3(.95,.9,.8),pc,smoothstep(.5,.62,min(bd.x,bd.y)+(gr-.5)*.12*gn)); // papier, craie grasse et marge blanche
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

/* ---------- ondes de choc dans les blocs ---------- */
let wi = 0; export function wave(x, z, a) { const w = U.uW.value[wi++ & 3]; w.set(x, z, 0, a); }

/* ---------- ciel : dégradé, soleil ou étoiles, nuages de coton ---------- */
let sky = null, clouds = null; const SK = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() }, uN: { value: 0 }, uE: { value: 0 }, uSun: U.uSun, uT: U.uT };
function initSky() {
  sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: SK, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ vec4 v=inverse(projectionMatrix)*vec4(position.xy,1.,1.); d=mat3(inverse(viewMatrix))*(v.xyz/v.w); gl_Position=vec4(position.xy,.99999,1.); }', fragmentShader: `varying vec3 d; uniform vec3 uA,uB,uC,uSun; uniform float uN,uT,uE; float h3(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
void main(){ vec3 n=normalize(d); vec3 c=n.y>0.?mix(uA,uB,smoothstep(0.,.75,n.y)):mix(uA,uC,smoothstep(0.,.55,-n.y)); float s=dot(n,uSun); c+=vec3(1.,.93,.75)*(smoothstep(.9965,.9975,s)*.8+pow(max(s,0.),24.)*.22)*max(0.,1.-uN*1.6);
 if(uN>.02) { vec3 c0=c; vec3 q=n*46., b=floor(q), f=fract(q)-.5; float r=h3(b); if(r>.86) c+=vec3(1.,.95,1.)*smoothstep(.16,.02,length(f-(vec3(h3(b+1.),h3(b+2.),h3(b+3.))-.5)*.6))*(.55+.45*sin(uT*2.+r*90.))*(uE*1.25+step(.975,r)*.3); { float tt=uT*.13, id=floor(tt), ft=fract(tt)*7.; if(ft<1.){ vec3 a=normalize(vec3(h3(vec3(id))-.5,.3+.35*h3(vec3(id+1.)),h3(vec3(id+2.))-.5)), b=normalize(cross(a,vec3(.25,1.,.1))); float al=dot(n,b), hh=-.3+ft*.6; if(dot(n,a)>.75) c+=vec3(1.,.97,.85)*smoothstep(.005,.001,abs(dot(n,cross(a,b))))*smoothstep(hh-.2,hh,al)*step(al,hh)*sin(ft*3.14)*uE*1.6; } } vec3 u=normalize(vec3(-.55,.42,-.72)); float e=dot(n,u); if(e>.95){ vec3 t=normalize(cross(vec3(0.,1.,0.),u)); vec2 p=vec2(dot(n,t),dot(n,cross(u,t)))/.312; float rr=length(p); vec3 g=mix(vec3(.12,.42,.85),vec3(.22,.68,.32),smoothstep(.05,.12,sin(p.x*5.+1.3)*sin(p.y*6.+p.x*2.)+sin(p.x*11.+p.y*7.)*.25)); g=mix(g,vec3(1.),smoothstep(.55,.75,sin(p.y*13.+sin(p.x*5.)*1.6)*.5+.5)*.55); g*=.35+.75*smoothstep(-.6,.7,dot(p,normalize(vec2(.6,.6)))); c=mix(c,g,smoothstep(1.,.985,rr)); c+=vec3(.35,.6,1.)*smoothstep(1.16,1.,rr)*smoothstep(.96,1.,rr)*.6; } c=mix(c0,c,smoothstep(.3,1.,uN)); } gl_FragColor=vec4(c,1.); }` })); sky.frustumCulled = false; sky.renderOrder = 4; scene.add(sky);
  const R = i => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v); }, L = []; let k = 1; for (let c = 0; c < 17; c++) { const a = c / 17 * 6.283 + R(k++) * .3, r = 300 + R(k++) * 260, y = 95 + R(k++) * 150, n = 5 + (R(k++) * 5 | 0), sc = 7 + R(k++) * 6; for (let q = 0; q < n; q++) { const u = (q - n / 2) * 2.2 + R(k++), lv = q > 1 && q < n - 2 ? R(k++) * 2.2 | 0 : 0; for (let v = 0; v <= lv; v++) L.push([a, r, y + v * 1.2 * sc, u * sc, (R(k++) - .5) * 2.4 * sc, sc]); } }
  clouds = new THREE.InstancedMesh(flatStud(), new THREE.MeshLambertMaterial(), L.length); clouds.frustumCulled = false; const M = new THREE.Matrix4(), S = new THREE.Matrix4(); L.forEach(([a, r, y, u, v, sc], i) => { M.makeRotationY(-a).setPosition(Math.cos(a) * r, y, Math.sin(a) * r); S.makeRotationY(Math.PI / 2).scale(new THREE.Vector3(sc, sc, sc)).setPosition(v, 0, u); clouds.setMatrixAt(i, M.multiply(S)); }); scene.add(clouds);
}
const flatStud = () => { const q = blockGeo([4, 2], .34); q.deleteAttribute('aS'); return q; };
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); }, blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
/** Couleurs du ciel et de la lumière d'un décor. */
function tones(d) { const a = hex(d.ciel[0]), b = hex(d.ciel[1]), n = !!d.nuit, A = n ? blend(a, [.55, .45, .95], .25) : blend(a, [1, 1, 1], .42); return [A, n ? b : blend(b, a, .12), n ? b : blend(b, a, .35), n ? [.2, .16, .42] : blend(A, [1, 1, 1], .55), n ? [.02, .015, .06] : blend(A, [1, 1, 1], .3).map(v => v * v * .32), lin(n ? '#c9c4ff' : '#e6f0ff'), lin(n ? '#6a5fb0' : '#c4a48f'), lin(n ? '#ffffff' : '#fff1d8'), [n ? 1 : 0]]; }
let cur = null; const TN = new Map(), biomeSky = () => M.ciel, toneOf = d => { let t = TN.get(d); if (!t) TN.set(d, t = tones(d)); return t; };
/** Le ciel glisse vers celui du décor d (k = 1 : tout de suite). */
export function sky2(d, k) { const t = toneOf(d); if (!cur) cur = t.map(v => v.slice()); let mv = 0; cur.forEach((v, i) => v.forEach((x, q) => { const e = t[i][q] - x; mv += Math.abs(e); v[q] = x + e * k; })); if (mv < .002 && k < 1) return; const [A, B, C, N, E, s, gd, su, n] = cur, S = THREE.LinearSRGBColorSpace; SK.uA.value.setRGB(...A, S); SK.uB.value.setRGB(...B, S); SK.uC.value.setRGB(...C, S); SK.uN.value = n[0]; const w = U.uFog.value.w; U.uFog.value.set(...A, w); U.uHor.value.setRGB(...A.map(v => v ** 2.2), S); U.uZen.value.setRGB(...B.map(v => v ** 2.2), S); clouds.material.color.setRGB(...N.map(v => .5 + v * .5)); clouds.material.emissive.setRGB(...E.map(v => .3 + v * .5)); U.uSky.value.setRGB(...s, S); U.uGnd.value.setRGB(...gd, S); U.uSunC.value.setRGB(...su, S); if (k >= 1) bande(true); }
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
  camera.fov = lerp(cam.of, fpFov() * (1 + cam.kick * .025 * S), k); camera.near = k >= 1 ? .14 : Math.max(.14, lerp(d * .04, .14, Math.min(1, k * 1.6))); camera.far = 1400; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); U.uFog.value.w = G.mode === 'title' ? 0 : cam.net = damp(cam.net ?? 1, G.mode === 'win' && k < 1 ? .3 : 1, 3, dt); if (M.on) sky2(M.ciel, 1 - Math.exp(-dt * 1.1)); bande(); clouds.position.set(camera.position.x, 0, camera.position.z); SK.uE.value = damp(SK.uE.value, ciel.etoiles ? 1 : .12, .8, dt); ciel.v = damp(ciel.v || 0, ciel.vent ? .014 : 0, .7, dt); ciel.a += ciel.v * dt; clouds.rotation.y = ciel.a;
  const e = camera.matrixWorld.elements; eye.x = e[12]; eye.y = e[13]; eye.z = e[14]; eye.fx = -e[8]; eye.fy = -e[9]; eye.fz = -e[10]; const l = Math.hypot(e[0], e[2]) || 1; eye.rx = e[0] / l; eye.rz = e[2] / l;
}
export function rayAt(sx, sy) { v2.set(sx / view.w * 2 - 1, 1 - sy / view.h * 2); rc.setFromCamera(v2, camera); return rc.ray; }
export function toScreen(x, y, z) { tmp.set(x, y, z).project(camera); return { x: (tmp.x + 1) / 2 * view.w, y: (1 - tmp.y) / 2 * view.h, in: tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1, nx: tmp.x, ny: tmp.y }; }
/** Colonne de lumière au-dessus des derniers blocs. */
let ray1 = null; export function beam(x, y, z, on) { if (!on) { if (ray1) ray1.visible = false; return; } ray1.visible = true; ray1.position.set(x, y, z); const d = Math.hypot(x - eye.x, z - eye.z); ray1.scale.set(.6 + d * .012, 60, .6 + d * .012); ray1.material.opacity = .32 + Math.sin(U.uT.value * 5) * .1; }

/** Éclair : un trait brisé, deux battements, puis plus rien. */
let bz = null, bT = 9; export function bolt(x, y, z) { bT = 0; const p = bz.geometry.attributes.position, n = p.count / 2; let a = 0, b = 0; for (let i = 0; i < n; i++) { const w = .28 + i * .035; p.setXYZ(i * 2, a - w, i * 5, b); p.setXYZ(i * 2 + 1, a + w, i * 5, b); a += rand(-2.6, 2.6); b += rand(-1, 1); } p.needsUpdate = true; bz.position.set(x, y, z); bz.rotation.y = Math.atan2(eye.x - x, eye.z - z); bz.visible = true; glow(x, y + 2, z, 16, 0xbfe4ff, .2); }

/* ---------- particules : brins, anneaux, halos ---------- */
const PN = 640; let pm, PT = [], rings = [], glowT; const MT = new THREE.Matrix4(), qq = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), cc = new THREE.Color(), ax = new THREE.Vector3();
export function chips(x, y, z, n, col, sp = 9, up = 9) { for (let i = 0, m = n < 4 ? n * 2 : n * 1.5; i < m && PT.length < PN; i++) { const a = rand(6.283), v = rand(.3, 1) * sp; PT.push({ x, y: y + .6, z, vx: Math.cos(a) * v, vy: rand(.4, 1) * up, vz: Math.sin(a) * v, t: 0, l: rand(.8, 1.9), s: rand(.6, 1.35), c: col, r: rand(6), w: rand(-9, 9), a: rand(6.283), b: rand(-1, 1) }); } }
export function ring(x, y, z, r, col = 0xffffff, l = .5, a = .9) { const o = rings.find(o => !o.visible) || rings[0]; o.visible = true; o.position.set(x, y + .55, z); o.userData = { t: 0, l, r, a }; o.material.uniforms.c.value.set(col); }
const glows = []; export function glow(x, y, z, r, col = 0xffffff, l = .25) { const o = glows.find(o => !o.visible) || glows[0]; o.visible = true; o.position.set(x, y, z); o.material.color.set(col); if (cam.fp > .5) r = Math.min(r, Math.hypot(x - eye.x, y - eye.y, z - eye.z) * .75 + 1); o.userData = { t: 0, l, r }; }
function updFX(dt) {
  let n = 0; for (let i = PT.length - 1; i >= 0; i--) { const p = PT[i]; p.t += dt; if (p.t > p.l) { PT[i] = PT[PT.length - 1]; PT.pop(); continue; } { const q = Math.exp(-2.6 * dt); p.vx *= q; p.vz *= q; p.vy = p.vy * Math.exp(-1.5 * dt) - 19 * dt; } p.x += (p.vx + Math.sin(p.t * 7 + p.a) * 1.6) * dt; p.y += p.vy * dt; p.z += (p.vz + Math.cos(p.t * 6 + p.a) * 1.6) * dt; const h = Math.max(0, topAt(p.x, p.z)) * BH + .1; if (p.y < h && p.vy < 0 && p.y > h - 1.5) { p.y = h; p.vy = 0; p.w = 0; p.vx *= .5; p.vz *= .5; } p.r += p.w * dt; }
  for (const p of PT) { const s = p.s * Math.min(1, (p.l - p.t) * 5); MT.compose(pv.set(p.x, p.y, p.z), qq.setFromAxisAngle(ax.set(Math.cos(p.a), p.b, Math.sin(p.a)).normalize(), p.r), sv.set(s, s, s)); pm.setMatrixAt(n, MT); pm.setColorAt(n, cc.setRGB(p.c[0], p.c[1], p.c[2])); n++; } pm.count = n; if (n) { pm.instanceMatrix.needsUpdate = true; if (pm.instanceColor) pm.instanceColor.needsUpdate = true; } pm.visible = n > 0;
  for (const o of rings) if (o.visible) { const d = o.userData; d.t += dt; const k = d.t / d.l; if (k >= 1) { o.visible = false; continue; } o.scale.setScalar(d.r * (1 - (1 - k) ** 3)); o.material.uniforms.o.value = d.a * (1 - k); }
  if (bz.visible) { bT += dt; bz.material.opacity = bT < .06 || (bT > .1 && bT < .2) ? 1 : .15; if (bT > .24) bz.visible = false; }
  for (const o of glows) if (o.visible) { const d = o.userData; d.t += dt; const k = d.t / d.l; if (k >= 1) { o.visible = false; continue; } o.scale.setScalar(d.r * (.7 + k * .6)); o.material.opacity = (1 - k) ** 1.5; }
}
export const clearFX = () => { PT.length = 0; bz.visible = false; for (const o of [...rings, ...glows]) o.visible = false; for (const w of U.uW.value) w.set(0, 0, 99, 0); };
export const glowMap = () => glowT;

/* ---------- démarrage, taille, qualité ---------- */
/** Ce que l'histoire rend au ciel : le vent (les nuages avancent), les étoiles. */
export const ciel = { vent: 0, etoiles: 0, a: 0 };
export function initGfx(cv) {
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); renderer.setClearColor(0xffb52e, 1); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(34, 1, 1, 900);
  const s = new THREE.DirectionalLight(0xfff1d8, 2.6); s.position.copy(SUN).multiplyScalar(50); scene.add(s, new THREE.HemisphereLight(0xe6f0ff, 0xb08f78, 1.9));
  low = TYPES.map(t => blockGeo(t)); base = TYPES.map((t, i) => pousse(low[i], t, 6 + 2 * Math.min(6, t[0] * t[1]))); flat = TYPES.map(t => blockGeo(t, 0)); bris = TYPES.map(t => pousse(shardGeo(t, 4), t, 20 + 3 * Math.min(6, t[0] * t[1]), true)); bris2 = TYPES.map(t => pousse(shardGeo(t, 2), t, 12, true)); LO = TYPES.map((t, k) => inst(k, LCAP, bris, true)); initSky(); initLoin();
  ray1 = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: .4, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); { const q = new THREE.PlaneGeometry(1, 1, 1, 13); bz = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); bz.visible = false; bz.frustumCulled = false; bz.renderOrder = 5; scene.add(bz); } ray1.visible = false; ray1.frustumCulled = false; ray1.renderOrder = 4; scene.add(ray1); pm = new THREE.InstancedMesh(new THREE.BoxGeometry(.62, .028, .075), new THREE.MeshLambertMaterial({ emissive: 0x30240e }), PN); pm.frustumCulled = false; pm.count = 0; scene.add(pm);
  const rg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); rings = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color() }, o: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float o; void main(){ float r=length(u); float a=smoothstep(.72,.93,r)*smoothstep(1.,.95,r); gl_FragColor=vec4(c,a*o); }' })); m.visible = false; m.frustumCulled = false; m.renderOrder = 5; scene.add(m); return m; });
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.3, 'rgba(255,255,255,.6)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); glowT = new THREE.CanvasTexture(c); for (let i = 0; i < 6; i++) { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); o.visible = false; o.renderOrder = 6; scene.add(o); glows.push(o); }
  resize();
}
/** Taille réelle de la page. `bas` : téléphone couché, où les textes ne doivent pas rétrécir avec la hauteur. */
export function resize() { const n = renderer.domElement.parentElement, w = n?.clientWidth || innerWidth, h = n?.clientHeight || innerHeight, m = Math.min(w, h) / 390 * 16; view.w = w; view.h = h; view.port = h > w; view.bas = w > h && h <= 480; view.rem = clamp(view.bas ? Math.max(m, Math.min(16, h / 21)) : m, 13, 24); document.documentElement.style.fontSize = view.rem + 'px'; Q.dpr = Math.min(devicePixelRatio || 1, [2, 1.6, 1.3, 1][Q.lvl]); renderer.setPixelRatio(Q.dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
/** Arêtes vives quand le téléphone peine. */
function lod() { const B = Q.lvl > 1 ? bris2 : bris; LO.forEach((o, t) => { const ge = o.m.geometry; for (const k in B[t].attributes) ge.setAttribute(k, B[t].attributes[k]); ge.setIndex(B[t].index); }); }
export function setQuality(l) { l = clamp(l, 0, 3); if (l === Q.lvl) return; Q.lvl = l; lod(); for (const m of mats) if (!m.userData.fix) { m.defines.STEPS = steps(); m.needsUpdate = true; } resize(); }
/** Avance tout ce qui n'est que décor : horloges des shaders, ondes, particules. */
export function anim(dt) { U.uT.value += dt; if (U.uBuild.value < 20) U.uBuild.value += dt; for (const w of U.uW.value) if (w.z < 5) w.z += dt; if (floorU.uWin.value.w > 0) floorU.uWin.value.w += dt; updFX(dt); }
export const second = { scene: null, cam: null, on: false }; // les mains, dessinées par-dessus le monde
export function render() {
  if (g.dirty && hTex) { const a = hTex.image.data, t = g.top; for (let i = 0; i < a.length; i++) a[i] = Math.min(255, t[i] * 5); hTex.needsUpdate = true; g.dirty = false; } if (DR) { sift(); siftFar(camera); } renderer.render(scene, camera);
  if (second.on) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(second.scene, second.cam); renderer.autoClear = true; }
}
