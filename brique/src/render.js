// Rendu : renderer, lumière, matériau "bloc" (une seule passe pour tous les matériaux), ciel, établi, qualité adaptative.
import * as THREE from 'three';
import { G, clamp, damp, rng } from './state.js';

export const Q_LEVELS = [
  { name: 'Éco',    dpr: .85, shadow: 0,    debris: 50,  shards: 260, dust: 110, chunkHit: false },
  { name: 'Basse',  dpr: 1.1, shadow: 1024, debris: 80,  shards: 380, dust: 160, chunkHit: false },
  { name: 'Moyenne', dpr: 1.5, shadow: 1024, debris: 120, shards: 560, dust: 230, chunkHit: false },
  { name: 'Haute',  dpr: 2,   shadow: 2048, debris: 170, shards: 800, dust: 320, chunkHit: true },
];
export const Q = { level: 2, ...Q_LEVELS[2] };

export let renderer, scene, camera, sun, hemi;
export const U = {
  uDetail: { value: null }, uPico: { value: new THREE.Vector3() }, uHole: { value: 1 },
  uFlash: { value: new THREE.Vector4(0, -99, 0, 1) }, uFlashCol: { value: new THREE.Color(0) }, uTime: { value: 0 },
};
let sky, bokeh, envTex, desk;
const root = () => document.getElementById('app');

/* ---------- texture de détail : R taches, G fil du bois, B champ de fissures, A grain ---------- */
function detailTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), r = rng(7);
  const lat = n => Array.from({ length: n * n }, r);
  const g1 = lat(8), g2 = lat(32), g3 = lat(16), cells = 7, cx = lat(cells), cy = lat(cells);
  const noise = (g, n, u, v) => {
    const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = (i, j) => g[((j % n + n) % n) * n + ((i % n + n) % n)];
    return (a(xi, yi) * (1 - fx) + a(xi + 1, yi) * fx) * (1 - fy) + (a(xi, yi + 1) * (1 - fx) + a(xi + 1, yi + 1) * fx) * fy;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = (y * N + x) * 4;
    const n1 = noise(g1, 8, u, v), n2 = noise(g2, 32, u, v), n3 = noise(g3, 16, u, v);
    d[i] = 255 * clamp(n1 * .5 + n3 * .3 + n2 * .2, 0, 1);
    const gr = Math.sin((v * 14 + n1 * 1.1 + noise(g3, 16, u * .5, v) * .5) * Math.PI * 2) * .5 + .5;
    d[i + 1] = 255 * clamp(gr * .65 + noise(g2, 32, u * .5, v) * .35, 0, 1);
    // fissures : F2-F1 d'un Voronoï déformé
    const wu = u * cells + (n3 - .5) * .55, wv = v * cells + (n2 - .5) * .4; let f1 = 9, f2 = 9;
    const ci = Math.floor(wu), cj = Math.floor(wv);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const I = ((ci + a) % cells + cells) % cells, J = ((cj + b) % cells + cells) % cells, k = J * cells + I;
      const dd = Math.hypot(ci + a + cx[k] - wu, cj + b + cy[k] - wv);
      if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
    }
    d[i + 2] = 255 * clamp((f2 - f1) * 1.4, 0, 1);
    d[i + 3] = 255 * r();
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}

/* ---------- matériau bloc ---------- */
export function blockMaterial({ glass = false, round = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7, metalness: 0, transparent: glass, opacity: 1, depthWrite: !glass, envMapIntensity: .75 });
  m.defines = { ...(m.defines || {}), ...(glass ? { GLASSY: 1 } : {}), ...(round ? { ROUNDY: 1 } : {}) };
  m.customProgramCacheKey = () => 'bloc' + glass + round;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aInfo; varying vec3 vLp; varying vec3 vSz; varying vec3 vNl; varying vec4 vInfo; varying vec3 vWp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vLp = position * vSz; vNl = normal; vInfo = aInfo; vWp = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLp; varying vec3 vSz; varying vec3 vNl; varying vec4 vInfo; varying vec3 vWp;
      uniform sampler2D uDetail; uniform vec3 uPico; uniform float uHole; uniform vec4 uFlash; uniform vec3 uFlashCol; uniform float uTime;
      float bH; float bRough; float bMetal; vec3 bGlow; float bAlpha;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float mid = floor(vInfo.x + .5), dmg = vInfo.y, seed = fract(vInfo.z), flg = floor(vInfo.z + .001);
      bool terrain = mid > 11.5;
      if (uHole > .5 && !terrain) {
        vec3 ca = uPico - cameraPosition; float L = length(ca); vec3 cd = ca / L; vec3 wp = vWp - cameraPosition; float s = dot(wp, cd);
        if (s < L - .7 && vWp.y > uPico.y - .75) {
          float rr = length(wp - cd * s), RR = mix(.5, 1.45, clamp(s / L, 0., 1.));
          float a = smoothstep(RR * .55, RR, rr);
          float dz = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
          if (a < dz) discard;
        }
      }
      vec3 an = abs(vNl); vec2 fp, hs;
      if (an.x > .6) { fp = vLp.zy; hs = vSz.zy * .5; } else if (an.y > .6) { fp = vLp.xz; hs = vSz.xz * .5; } else { fp = vLp.xy; hs = vSz.xy * .5; }
      vec2 e2 = hs - abs(fp); float edge = min(e2.x, e2.y);
      #ifdef ROUNDY
        edge = an.y > .6 ? vSz.x * .5 - length(vLp.xz) : hs.y - abs(vLp.y);
        if (an.y <= .6) fp = vec2(atan(vLp.z, vLp.x) * vSz.x * .5, vLp.y);
      #endif
      float fw = fwidth(edge) + 1e-4, bev = 1. - smoothstep(.015, .06, fw);
      vec2 tuv = terrain ? (an.y > .6 ? vWp.xz : an.x > .6 ? vWp.zy : vWp.xy) * .13 : fp * .23 + seed * vec2(7.3, 3.1);
      vec4 tx = texture2D(uDetail, tuv);
      vec3 col = diffuseColor.rgb; bRough = .72; bMetal = 0.; bGlow = vec3(0.); bAlpha = 1.; bH = 0.;
      float seam = smoothstep(0., .03 + fw, edge);
      float hl = (1. - smoothstep(.03, .09, edge)) * seam * bev;
      if (mid < .5 || mid == 8. || mid == 14.) {            // bois, tnt, socle
        vec2 al = terrain ? tuv * vec2(.4, 2.2) : (hs.x >= hs.y ? fp : fp.yx) * vec2(.1, .42) + seed * 5.;
        float g = texture2D(uDetail, al).g; col *= .74 + .42 * g; bRough = .62; bH += g * .006;
        if (mid == 8.) { float band = step(abs(vLp.y), vSz.y * .2); col = mix(col, vec3(.95, .9, .78), band); float st = step(.5, fract((fp.x + fp.y) * 2.)); col = mix(col, vec3(.07), band * st * step(.14, abs(abs(vLp.y) / vSz.y - .2) * 8.) * 0.); }
      } else if (mid == 1.) { col *= .82 + .36 * tx.r; col *= .93 + .12 * tx.a; bRough = .85; bH += tx.r * .012; }
      else if (mid == 3. || mid == 15. || mid == 6.) {      // métaux
        col *= .86 + .24 * tx.r; bMetal = mid == 3. ? .55 : .95; bRough = mid == 3. ? .42 : .26 + .1 * tx.r;
        if (mid == 3. && min(hs.x, hs.y) > .3) { float rv = length(e2 - .14); float r1 = 1. - smoothstep(.04, .055, rv); bH += r1 * .02; col = mix(col, col * 1.35, r1 * bev);
          float rib = min(hs.x, hs.y) > .9 ? smoothstep(.35, .5, abs(fract(fp.x * 1.5) - .5) * 2.) : 0.; bH += rib * .03; col *= 1. - rib * .14 * bev; }
      } else if (mid == 4.) { col *= .8 + .34 * tx.r; col *= .95 + .08 * tx.a; bRough = .92; }
      else if (mid == 5.) { col *= .9 + .2 * step(.5, fract((fp.x + fp.y) * 1.5)); bRough = .5; }
      else if (mid == 7.) { col *= .7 + .55 * tx.r; bRough = .9; bH += tx.r * .03; }
      else if (mid == 9.) { col *= .7 + .6 * tx.r; bRough = .8; bH += tx.r * .08; }
      else if (mid == 10.) { col *= .65 + .6 * tx.r; bRough = 1.; bH += tx.r * .05; if (an.y > .6 && vNl.y > 0.) col = mix(col, vec3(.33, .5, .16), .0); }
      else if (mid == 11.) { float w = step(.5, fract((an.y > .6 ? vLp.x : fp.x) * .5 + .25)); col = mix(col, vec3(.98, .95, .88), w); bRough = .9; }
      else if (mid == 12.) {                                 // pavés
        if (an.y > .6) { vec2 g = vWp.xz * .5; g.x += .5 * mod(floor(g.y), 2.); vec2 c = floor(g), f = abs(fract(g) - .5); float jo = smoothstep(.5, .46, max(f.x, f.y));
          float h = fract(sin(dot(c, vec2(12.98, 78.2))) * 43758.5); float fa = 1. - smoothstep(.15, .5, fwidth(g.y)); col *= mix(1., (.88 + .2 * h) * mix(.7, 1., jo), fa); bH += jo * .02 * fa; }
        col *= .86 + .26 * tx.r; bRough = .88; }
      else if (mid == 13.) { col *= .72 + .5 * tx.r; col *= .92 + .14 * tx.a; bRough = 1.; }
      if (!terrain && dmg > .02) {
        float c = texture2D(uDetail, fp * .31 + seed * 2.7).b; float w = .03 + dmg * .22; float cr = 1. - smoothstep(w * .5, w, c); cr *= smoothstep(0., .15, dmg);
        #ifdef GLASSY
          col = mix(col, vec3(1.), cr); bAlpha += cr * 2.;
        #else
          col *= 1. - .78 * cr; bH -= cr * .03;
        #endif
      }
      bH += smoothstep(0., .08, edge) * .045 * bev;
      col *= mix(1., mix(.62, 1., seam), terrain ? .3 : bev * .9 + .1); col += col * hl * .38;
      if (!terrain) col *= mix(.74, 1., smoothstep(-.1, 1.5, vWp.y));
      if (flg > .5) { float gl = (1. - smoothstep(.05, .11, edge)); col = mix(col, vec3(1., .75, .15), gl * .85); bRough = mix(bRough, .15, gl); }
      float gt = floor(vInfo.w), gi = fract(vInfo.w) * 1.02;
      if (gi > .005) {
        float pu = .75 + .25 * sin(uTime * 9.);
        if (gt < .5) bGlow = vec3(2.6, .75, .12) * gi * gi * (1. - smoothstep(.0, .5, edge) * .55);
        else if (gt < 1.5) { float rim = 1. - smoothstep(.05, .13 + fw, edge); bGlow = vec3(1., .82, .3) * gi * (rim * 1.2 + .1) * pu; }
        else if (gt < 2.5) { float rim = 1. - smoothstep(.0, .35, edge); bGlow = vec3(.62, .3, 1.5) * gi * (rim + .25); }
        else { float sp = smoothstep(.72, .95, tx.r + .3 * sin(uTime * 1.7 + seed * 20.)); bGlow = vec3(.3, 1.1, 1.) * gi * (sp * 1.1 + (1. - smoothstep(.02, .1, edge)) * .8 * pu); }
      }
      #ifdef GLASSY
        bRough = .06; bMetal = 0.; bAlpha = clamp(.24 * bAlpha + (1. - smoothstep(.02, .09, edge)) * .55, 0., .95);
      #endif
      diffuseColor.rgb = col; diffuseColor.a = bAlpha;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
        vec3 gr = sign(det) * (dFdx(bH) * r1 + dFdy(bH) * r2); normal = normalize(abs(det) * normal - gr); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float fd = max(0., 1. - distance(vWp, uFlash.xyz) / uFlash.w); totalEmissiveRadiance += diffuseColor.rgb * uFlashCol * fd * fd + bGlow; }`)
      .replace('#include <opaque_fragment>', `
      #ifdef GLASSY
        { float fr = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.); diffuseColor.a = clamp(diffuseColor.a + fr * .5 + dot(outgoingLight, vec3(.05)), 0., 1.); }
      #endif
      #include <opaque_fragment>`);
  };
  return m;
}

/* ---------- ciel de l'atelier, bokeh, établi ---------- */
function buildBackdrop() {
  sky = new THREE.Mesh(new THREE.SphereGeometry(190, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 p; uniform vec3 a,b,c; void main(){ float h=p.y; vec3 k=mix(b,a,smoothstep(0.,.65,h)); k=mix(k,c,smoothstep(.05,-.25,h)); k+= b*.35*pow(max(0.,1.-abs(h)*3.),2.);
      gl_FragColor=vec4(k,1.);
#include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  // Bokeh : les lampes de l'atelier, hors mise au point
  const n = 46, pos = new Float32Array(n * 3), sz = new Float32Array(n), r = rng(21);
  for (let i = 0; i < n; i++) { const a = r() * 6.283, h = 4 + r() * 62; pos.set([Math.cos(a) * 165, h, Math.sin(a) * 165], i * 3); sz[i] = 9 + r() * 20; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('sz', new THREE.BufferAttribute(sz, 1));
  bokeh = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { col: { value: new THREE.Color() }, k: { value: 1 } },
    vertexShader: 'attribute float sz; uniform float k; varying float v; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); v=fract(sz*7.7); gl_PointSize=sz*k; gl_Position=projectionMatrix*m; }',
    fragmentShader: 'uniform vec3 col; varying float v; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.86,d)*(.55+.45*smoothstep(.4,.95,d)); gl_FragColor=vec4(col*(.5+v),a*.2); }',
  }));
  bokeh.frustumCulled = false; bokeh.renderOrder = -9; scene.add(bokeh);
}

function envMap() {
  const s = new THREE.Scene(); const add = (c, i, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); s.add(m); };
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: 0x6d6257, side: THREE.BackSide })); s.add(room);
  add(0xfff0d0, 9, 0, 5.8, 0, 6, .2, 4); add(0xbfe0ff, 4, -9.8, 1.5, 0, .2, 5, 8); add(0xffc98a, 3, 9.8, 0, 3, .2, 3, 4); add(0x3a2a20, 1, 0, -5.9, 0, 19, .2, 19);
  const p = new THREE.PMREMGenerator(renderer); const t = p.fromScene(s, .05).texture; p.dispose(); return t;
}

export function initRender(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x000000, 40, 130);
  camera = new THREE.PerspectiveCamera(56, 16 / 9, .15, 400);
  U.uDetail.value = detailTexture();
  hemi = new THREE.HemisphereLight(0xffffff, 0x886644, 1.1); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.castShadow = true; sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; scene.add(sun, sun.target);
  buildBackdrop(); envTex = envMap(); scene.environment = envTex; scene.environmentIntensity = .55;
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); resize();
}

/* Le jeu est toujours en paysage : si l'écran est en portrait, tout le conteneur pivote (utile avec le verrouillage de rotation). */
export const view = { w: 0, h: 0, rot: false };
export function resize() {
  const W = innerWidth, H = innerHeight, rot = H > W; view.rot = rot; view.w = rot ? H : W; view.h = rot ? W : H;
  const a = root(); a.style.width = view.w + 'px'; a.style.height = view.h + 'px';
  a.style.transform = rot ? `translate(${W}px,0) rotate(90deg)` : 'none'; a.classList.toggle('rot', rot);
  document.documentElement.style.fontSize = clamp(Math.min(view.h / 390, view.w / 760) * 16, 12, 26) + 'px';
  if (renderer) { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr)); renderer.setSize(view.w, view.h, false); camera.aspect = view.w / view.h; camera.updateProjectionMatrix(); if (bokeh) bokeh.material.uniforms.k.value = view.h / 390 * renderer.getPixelRatio(); }
}
export const toLocal = (x, y) => view.rot ? [y, innerWidth - x] : [x, y];

export function setQuality(l) {
  l = clamp(l, 0, 3); Object.assign(Q, Q_LEVELS[l]); Q.level = l;
  sun.castShadow = Q.shadow > 0;
  if (Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  resize();
}
// Auto : baisse si les images traînent, remonte si tout est fluide depuis longtemps.
const au = { acc: 0, n: 0, good: 0, max: 3 };
export function autoQuality(rdt, enabled) {
  if (!enabled || rdt > .25 || document.hidden) return;
  au.acc += rdt; au.n++;
  if (au.acc < 2.5) return;
  const ms = au.acc / au.n * 1000; au.acc = au.n = 0;
  if (ms > 21.5 && Q.level > 0) { au.max = Q.level - 1; setQuality(Q.level - 1); au.good = 0; }
  else if (ms < 17.4 && Q.level < au.max) { if (++au.good > 5) { au.good = 0; setQuality(Q.level + 1); } } else au.good = 0;
}

/* ---------- ambiance par quartier ---------- */
const V = new THREE.Vector3();
export let theme = null;
export function setTheme(t) {
  theme = t; const u = sky.material.uniforms; u.a.value.set(t.sky[0]); u.b.value.set(t.sky[1]); u.c.value.set(t.sky[2]);
  scene.fog.color.set(t.fog); scene.fog.near = t.fogN ?? 42; scene.fog.far = t.fogF ?? 135;
  sun.color.set(t.sun); sun.intensity = t.sunI ?? 2.8; hemi.color.set(t.hemi[0]); hemi.groundColor.set(t.hemi[1]); hemi.intensity = t.hemiI ?? 1.15;
  sun.userData.dir = V.set(...t.dir).normalize().clone(); bokeh.material.uniforms.col.value.set(t.bokeh ?? 0xffc27a);
  scene.environmentIntensity = t.env ?? .5; renderer.toneMappingExposure = t.exp ?? 1.12;
}
const R = 21;
export function followSun(p, wide = false) {
  if (!sun.userData.dir) return; const r = wide ? 34 : R, c = sun.shadow.camera;
  if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 110; c.updateProjectionMatrix(); }
  const st = r * 2 / (Q.shadow || 1024) * 4; // pas du texel pour éviter le scintillement
  const x = Math.round(p.x / st) * st, y = Math.round(p.y / st) * st, z = Math.round(p.z / st) * st;
  sun.target.position.set(x, y, z); sun.position.copy(sun.userData.dir).multiplyScalar(55).add(sun.target.position); sun.target.updateMatrixWorld();
}
export function flash(p, r, color, k) { U.uFlash.value.set(p.x, p.y, p.z, r); U.uFlashCol.value.set(color).multiplyScalar(k); }
export function renderFrame(dt) {
  U.uTime.value = G.time; const f = U.uFlashCol.value; const k = Math.exp(-9 * dt); f.r *= k; f.g *= k; f.b *= k;
  sky.position.copy(camera.position); bokeh.position.copy(camera.position); bokeh.rotation.y += dt * .004;
  renderer.render(scene, camera);
}
