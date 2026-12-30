import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, RGBAFormat, Vector3 } from 'three';
import { rng } from '../course/maths.ts';
import { weathered } from './atmosphere.ts';

/**
 * Arbres givrés du Snowpark. Chaque rameau est une petite bande de feuillage découpée dans une image peinte ici même :
 * branches fines et irrégulières, silhouette ajourée, au lieu des étages à facettes de Big Air.
 */
const CELL = 512, CELLS = 3;

/** Planche de 3 rameaux : conifère dense, conifère clairsemé, ramille nue givrée. Rouge = blancheur, alpha = découpe. */
const GREYS = Array.from({ length: 256 }, (_, k) => `rgb(${k},${k},${k})`);
function boughs(aniso: number) {
  const W = CELL * CELLS, H = CELL, c = document.createElement('canvas'), r = rng(4);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.lineCap = 'round';
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, v: number) => {
    g.strokeStyle = GREYS[Math.round(255 * Math.min(1, Math.max(0, v)))]; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  for (let cell = 0; cell < 2; cell++) {
    const ox = CELL * cell + CELL / 2, thin = cell === 1;
    g.save(); g.beginPath(); g.rect(CELL * cell + 3, 0, CELL - 6, H); g.clip();
    // chaque rameau : une tige qui part vers l'avant, couverte d'aiguilles, puis de givre
    const twigs: Array<{ x: number; y: number; a: number; l: number }> = [];
    for (let i = 0, n = thin ? 21 : 27; i < n; i++) for (const side of [-1, 1]) {
      const t = (i + r() * 0.9) / n;
      if (thin && r() < 0.14) continue;
      const wide = Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.95)) ** 0.7 * (1 - t * 0.35);
      twigs.push({ x: ox + side * 4, y: H - 6 - t * (H - 52), a: -Math.PI / 2 + side * (1.12 - 0.5 * t + (r() - 0.5) * 0.3), l: (thin ? 190 : 212) * wide * (0.62 + 0.5 * r()) });
    }
    twigs.push({ x: ox, y: 60, a: -Math.PI / 2, l: 52 });
    line(ox, H, ox, 34, 9, 0.12);
    for (const pass of [0, 1, 2]) for (const w of twigs) {
      const dx = Math.cos(w.a), dy = Math.sin(w.a), n = Math.ceil(w.l / (pass === 2 ? 4.2 : 3));
      if (pass === 0) line(w.x, w.y, w.x + dx * w.l * 0.9, w.y + dy * w.l * 0.9, 4, 0.14);
      for (let i = 0; i < n; i++) {
        const d = (i / n) * w.l, tip = i / n, px = w.x + dx * d, py = w.y + dy * d + tip * tip * 7;
        const a = w.a + (r() - 0.5) * 2.5, len = (pass === 0 ? 17 : pass === 1 ? 13 : 8) * (1 - tip * 0.45) * (0.6 + 0.8 * r());
        // dessous sombre et bleu, dessus chargé de givre
        const v = pass === 0 ? 0.1 + 0.22 * r() : pass === 1 ? 0.42 + 0.3 * r() : 0.8 + 0.2 * r();
        if (pass === 2 && r() < 0.16) continue;
        line(px, py, px + Math.cos(a) * len, py + Math.sin(a) * len, pass === 2 ? 5 : 3.1, v);
      }
    }
    g.restore();
  }
  {
    // ramille d'arbre nu : bois fin, givre au-dessus
    const ox = CELL * 2 + CELL / 2;
    g.save(); g.beginPath(); g.rect(CELL * 2 + 3, 0, CELL - 6, H); g.clip();
    const grow = (x: number, y: number, a: number, l: number, w: number) => {
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        const nx = x + Math.cos(a) * (l / steps), ny = y + Math.sin(a) * (l / steps);
        line(x, y, nx, ny, w + 2, 0.55 + 0.4 * r()); line(x + 1, y + 1.2, nx + 1, ny + 1.2, w * 0.8, 0.08);
        x = nx; y = ny; a += (r() - 0.5) * 0.32;
        if (l > 34 && r() < 0.86) grow(x, y, a + (r() < 0.5 ? -1 : 1) * (0.5 + 0.5 * r()), l * (0.38 + 0.26 * r()), Math.max(1.2, w * 0.6));
      }
    };
    for (const a of [-0.55, -0.06, 0.5]) grow(ox, H, -Math.PI / 2 + a, a > -0.1 && a < 0.1 ? 440 : 330, 4.6);
    g.restore();
  }
  const src = g.getImageData(0, 0, W, H).data, mips: Array<{ data: Uint8Array; width: number; height: number }> = [];
  // Réductions faites à la main : la couleur ne bave pas dans les trous, et la densité du feuillage reste la même de loin
  let w = W, h = H, v = new Float32Array(W * H), a = new Float32Array(W * H);
  for (let i = 0; i < v.length; i++) { a[i] = src[i * 4 + 3] / 255; v[i] = src[i * 4] / 255; }
  /** combien de pixels d'une case pour chaque opacité */
  const STEPS = 1024, tally = new Uint32Array(STEPS + 1);
  const count = (m: Float32Array, cw: number, ch: number, cell: number) => {
    tally.fill(0); const x0 = Math.floor((cell * cw) / CELLS), x1 = Math.floor(((cell + 1) * cw) / CELLS);
    for (let y = 0; y < ch; y++) for (let x = x0; x < x1; x++) tally[(m[y * cw + x] * STEPS) | 0]++;
    return Math.max(1, (x1 - x0) * ch);
  };
  const want = [0, 1, 2].map((k) => { const all = count(a, W, H, k); let n = 0; for (let i = STEPS / 2 + 1; i <= STEPS; i++) n += tally[i]; return n / all; });
  for (;;) {
    const data = new Uint8Array(w * h * 4), gain = want.map((c, k) => {
      if (w === W) return 1;
      const all = count(a, w, h, k);
      let n = 0, i = STEPS;
      while (i > STEPS / 12 && n + tally[i] < c * all) n += tally[i--];
      return Math.min(6, Math.max(0.5, (0.5 * STEPS) / i));
    });
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      // les trous portent la couleur du feuillage : jamais de liseré noir
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = Math.round(255 * (a[i] > 0.02 ? v[i] : 0.6)); data[i * 4 + 3] = Math.round(255 * Math.min(1, a[i] * gain[Math.floor((x * CELLS) / w)]));
    }
    mips.push({ data, width: w, height: h });
    if (w === 1 && h === 1) break;
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), nv = new Float32Array(nw * nh), na = new Float32Array(nw * nh), across = Math.max(1, Math.round(w / nw));
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let sa = 0, sv = 0, n = 0;
      for (let j = 0; j < (h > 1 ? 2 : 1); j++) for (let i = 0; i < across; i++) { const q = (y * (h > 1 ? 2 : 1) + j) * w + Math.min(w - 1, x * (w > 1 ? 2 : 1) + i); sa += a[q]; sv += v[q] * a[q]; n++; }
      na[y * nw + x] = sa / n; nv[y * nw + x] = sa > 0 ? sv / sa : 0.6;
    }
    v = nv; a = na; w = nw; h = nh;
  }
  const t = new DataTexture(mips[0].data, W, H, RGBAFormat);
  t.mipmaps = mips; t.generateMipmaps = false; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = Math.min(4, aniso); t.flipY = false; t.needsUpdate = true;
  return t;
}

class Shape {
  private readonly p: number[] = []; private readonly n: number[] = []; private readonly t: number[] = []; private readonly c: number[] = [];
  /** @param bark 1 = bois, 0 = feuillage */
  tri(v: Vector3[], uv: Array<[number, number]>, n: Vector3[], light: number[], bark = 0) {
    for (let i = 0; i < 3; i++) { this.p.push(v[i].x, v[i].y, v[i].z); this.n.push(n[i].x, n[i].y, n[i].z); this.t.push(...uv[i]); this.c.push(light[i], bark); }
  }
  /** Tronçon de bois. `rime` : 1 = écorce nue, 0 = entièrement givré. */
  limb(a: Vector3, b: Vector3, ra: number, rb: number, sides = 4, rime = 1) {
    const d = b.clone().sub(a).normalize(), x = new Vector3(d.y, -d.x, 0.3 * d.x).cross(d).normalize(), z = x.clone().cross(d);
    for (let i = 0; i < sides; i++) {
      const at = (k: number) => { const q = (k / sides) * Math.PI * 2; return x.clone().multiplyScalar(Math.cos(q)).addScaledVector(z, Math.sin(q)); };
      const u = at(i), w = at(i + 1), A = a.clone().addScaledVector(u, ra), B = a.clone().addScaledVector(w, ra), C = b.clone().addScaledVector(u, rb), D = b.clone().addScaledVector(w, rb), o: [number, number] = [0.5 / 3, 0.02];
      this.tri([A, B, C], [o, o, o], [u, w, u], [rime, rime, rime], 1); this.tri([B, D, C], [o, o, o], [w, w, u], [rime, rime, rime], 1);
    }
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.t), 2)); g.setAttribute('aLeaf', new BufferAttribute(new Float32Array(this.c), 2));
    return g;
  }
}

/** Rameau : une bande pliée en toit le long de sa tige, qui retombe sous le poids du givre. */
function bough(s: Shape, root: Vector3, yaw: number, len: number, wide: number, rise: number, sag: number, cell: number, steps: number, lit: number, fold = 0.6) {
  const f = new Vector3(Math.cos(yaw), 0, Math.sin(yaw)), side = new Vector3(-f.z, 0, f.x), pts: Vector3[] = [];
  for (let i = 0; i <= steps; i++) { const t = i / steps; pts.push(root.clone().addScaledVector(f, len * t).setY(root.y + len * (rise * t - sag * t * t))); }
  const at = (i: number, k: number) => pts[i].clone().addScaledVector(side, k * wide).add(new Vector3(0, -Math.abs(k) * wide * fold, 0));
  const nor = (i: number, k: number) => f.clone().multiplyScalar(0.25 + 0.55 * (i / steps)).addScaledVector(side, k * 0.62).add(new Vector3(0, 0.62, 0)).normalize();
  const uv = (i: number, k: number): [number, number] => [(cell + 0.5 + k * 0.49) / CELLS, 1 - i / steps];
  const lum = (i: number, k: number) => lit * (0.5 + 0.5 * (i / steps)) * (1 - 0.12 * Math.abs(k));
  for (let i = 0; i < steps; i++) for (const k of [-1, 1]) {
    s.tri([at(i, 0), at(i, k), at(i + 1, 0)], [uv(i, 0), uv(i, k), uv(i + 1, 0)], [nor(i, 0), nor(i, k), nor(i + 1, 0)], [lum(i, 0), lum(i, k), lum(i + 1, 0)]);
    s.tri([at(i, k), at(i + 1, k), at(i + 1, 0)], [uv(i, k), uv(i + 1, k), uv(i + 1, 0)], [nor(i, k), nor(i + 1, k), nor(i + 1, 0)], [lum(i, k), lum(i + 1, k), lum(i + 1, 0)]);
  }
}

/** Sapin givré de hauteur 1. `far` : la même silhouette en trois fois moins de triangles. */
function spruce(seed: number, slim: number, far = false, tiers = far ? 10 : 13) {
  const r = rng(seed), s = new Shape(), bare = 0.09 + 0.04 * r();
  s.limb(new Vector3(0, -0.06, 0), new Vector3(0, 0.24, 0), 0.016, 0.011, far ? 3 : 5);
  s.limb(new Vector3(0, 0.24, 0), new Vector3(0, 0.98, 0), far ? 0.011 : 0.009, far ? 0.003 : 0.0015, 3, 0.12);
  for (let i = 0; i < tiers; i++) {
    const f = (i + 0.2) / tiers, y = bare + (0.985 - bare) * Math.pow(f, 0.93), n = tiers === 7 ? 4 : far ? (f > 0.75 ? 4 : 5) : f > 0.75 ? 5 : f > 0.45 ? 6 : 7, turn = r() * 6.28;
    // le bas est souvent plus court : la neige du sol l'étouffe
    const reach = (0.2 * Math.pow(1 - f, 0.66) * (0.82 + 0.18 * Math.min(1, f * 6)) + 0.014) * slim;
    for (let j = 0; j < n; j++) {
      if (!far && f < 0.6 && r() < 0.07) continue;
      const len = reach * (0.74 + 0.5 * r()) * (far ? 1.08 : 1), wide = len * (far ? 0.72 : 0.52 + 0.2 * f) + 0.014;
      bough(s, new Vector3(0, y + (r() - 0.5) * 0.035, 0), turn + ((j + (r() - 0.5) * 0.5) / n) * 6.283, len, wide, 0.12 + 0.5 * f, 0.62 + 0.3 * r() - 0.3 * f, r() < 0.62 ? 0 : 1, far || f > 0.4 ? 1 : 2, 0.8 + 0.24 * f + 0.1 * r(), far ? 0.75 : 0.62);
    }
  }
  // flèche
  for (const a of [0, 1.57]) bough(s, new Vector3(0, 0.88, 0), a, 0.006, 0.03, 20, 0, 1, 1, 1, 0.3);
  return s.build();
}

/** Arbre nu, bois sombre et ramilles givrées. */
function bareTree(seed: number, far = false) {
  const r = rng(seed), s = new Shape(), p = [new Vector3(0, -0.05, 0)];
  for (let i = 1; i <= 4; i++) p.push(new Vector3((r() - 0.5) * 0.06 * i, i * 0.2, (r() - 0.5) * 0.06 * i));
  for (let i = 0; i < 4; i++) s.limb(p[i], p[i + 1], 0.02 - i * 0.0042, 0.0158 - i * 0.0042, far ? 3 : 4);
  const n = far ? 6 : 11;
  for (let i = 0; i < n; i++) {
    const t = 0.28 + (0.66 * i) / n, k = Math.min(3, Math.floor(t * 5)), root = p[k].clone().lerp(p[k + 1], t * 5 - k), yaw = i * 2.4 + r(), len = (0.36 - 0.2 * t) * (0.8 + 0.4 * r());
    const tip = root.clone().add(new Vector3(Math.cos(yaw) * len * 0.45, len * 0.42, Math.sin(yaw) * len * 0.45));
    if (!far) s.limb(root, tip, 0.0075, 0.004, 3);
    // deux bandes croisées, pour que la ramille ne disparaisse jamais de profil
    for (const twist of far ? [0] : [0, 1.5]) bough(s, tip.clone().lerp(root, 0.35), yaw + twist * 0.35, len * 0.75, len * 0.42, 0.95, 0.25, 2, 1, 1, twist ? -0.9 : 0.35);
  }
  bough(s, p[4].clone().setY(0.72), 1, 0.05, 0.12, 5.2, 0, 2, 1, 1, 0.2); bough(s, p[4].clone().setY(0.72), 2.6, 0.05, 0.12, 5.2, 0, 2, 1, 1, 0.2);
  return s.build();
}

/** Couleur du givre et de l'écorce. Écrit `diffuseColor` ; la fiche plate des arbres lointains se sert du même calcul. */
export const FROST_COLOR = /* glsl */ `
  {
    vec4 b = texture2D(uBough, vBough);
    float frost = smoothstep(.08, .95, b.r) * vLeaf.x;
    vec3 leaf = mix(vec3(.13, .2, .3), vec3(.8, .87, .97), clamp(frost * (.92 + .16 * vTint), 0., 1.));
    // écorce : sombre, plaquée de neige du côté du vent
    float h = fract(sin(dot(floor(vWPos * vec3(9., 5., 9.)), vec3(12.9, 78.2, 37.7))) * 43758.5);
    vec3 wood = mix(vec3(.075, .065, .07), vec3(.62, .7, .82), max(step(.8, h), 1. - vLeaf.x));
    diffuseColor = vec4(mix(leaf, wood, vLeaf.y), max(b.a, vLeaf.y));
  }`;
/** lumière du soleil à travers le givre, à contre-jour. `bark` : part de bois */
export const FROST_GLOW = (bark: string) => /* glsl */ `
  {
    vec3 l = normalize((viewMatrix * vec4(uLight, 0.)).xyz);
    float through = pow(clamp(dot(geometryViewDir, -normalize(l + normal * .4)), 0., 1.), 3.);
    outgoingLight += uLightCol * through * mix(.3, 1., sunLit) * (1. - ${bark}) * vec3(.05, .056, .066);
  }`;

export function frostedKinds(aniso: number) {
  const map = boughs(aniso);
  const mat = weathered(new MeshStandardMaterial({ roughness: 0.95, side: DoubleSide, alphaTest: 0.5, alphaToCoverage: true }), {
    shade: 0.3, taps: 2, uniforms: { uBough: { value: map } },
    vertPars: 'attribute vec2 aLeaf; varying vec2 vLeaf; varying vec2 vBough; varying float vTint;',
    vertMain: 'vLeaf = aLeaf; vBough = uv; vTint = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);',
    fragPars: 'uniform sampler2D uBough; uniform vec3 uLight, uLightCol; varying vec2 vLeaf; varying vec2 vBough; varying float vTint;',
    color: FROST_COLOR,
    // les deux faces d'un rameau gardent la même normale : le givre se lit comme un volume
    normal: 'normal = normalize(vNormal);',
    after: FROST_GLOW('vLeaf.y'),
  });
  // les ombres suivent la découpe des rameaux
  const shade = new MeshDepthMaterial({ map, alphaTest: 0.42, side: DoubleSide, depthPacking: RGBADepthPacking });
  shade.allowOverride = false;
  return { near: [spruce(11, 1), spruce(23, 0.8), spruce(37, 1.12), bareTree(5)], cast: [spruce(11, 1.05, true, 6), bareTree(5, true)], mat, shade, map };
}
