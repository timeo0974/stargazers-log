import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Sphere, Vector3, Vector4, type Texture } from 'three';
import { GROOMED } from '../course/surface.ts';
import type { Course } from '../course/course.ts';
import { GROUND_UV, weathered } from './atmosphere.ts';
import { reflects } from './mirror.ts';
import { castsShade, RELIEF_LAYER } from './shade.ts';
import { CORDUROY, corduroy, oldTracks, powder } from './textures.ts';
import { smooth } from '../course/maths.ts';

/** Colonnes du maillage, en décalage latéral par rapport à l'axe de la piste. Serrées là où l'on skie. */
export function columns(course: Course): number[] {
  const right: number[] = [];
  if (course.id === 'snowpark') {
    // serrées sur les flancs taillés des kickers, à 4,5 m de part et d'autre de l'axe
    for (let u = 0.2; u < 15; u += (u > 0.5 && u < 3.7) || (u > 6 && u < 9.4) ? 0.25 : 0.5) right.push(u);
    for (let u = right.at(-1)! + 0.7, d = 0.7; u < 330; u += d, d = Math.min(d * 1.14, 40)) right.push(u);
    return [...right.map((u) => -u).reverse(), ...right];
  }
  for (let u = 0.5; u < 9.6; u += 1) right.push(u);
  for (let u = 10.1; u < 26; u += 0.6) right.push(u);
  for (let u = 26.5; u < 42; u += 1.1) right.push(u);
  for (let u = 42, d = 1.8; u < 330; u += d, d *= 1.17) right.push(u);
  return [...right.map((u) => -u).reverse(), ...right];
}

/** Lignes du maillage. Chaque lip a deux rangées au même endroit : l'arête reste vive des deux côtés. */
export function rows({ id, kickers, sMin, sMax }: Course): number[] {
  const out: number[] = [];
  const wall = id === 'snowpark' ? 0.55 : 1.7, lips = [...new Set(kickers.map((k) => k.lip))], fixed = lips.flatMap((l) => [l, l + 1e-3, l + wall]);
  const kick = (s: number) => kickers.some((k) => s > k.lip - k.run - 2 && s < k.lip + 6);
  for (let s = sMin; s <= sMax; s += kick(s) ? 0.5 : 1) out.push(s);
  const near = out.filter((s) => !fixed.some((f) => Math.abs(f - s) < 0.2));
  return [...near, ...fixed].sort((a, b) => a - b);
}

/** Neige tassée par les passages : rampes, lips, réceptions, bords de rails. 0 = damage intact, 1 = granuleux. */
function wornAt(c: Course, u: number, s: number) {
  if (c.id !== 'snowpark') return 0;
  let w = 0;
  const spot = (du: number, ds: number, ru: number, before: number, after: number) => { const a = du / ru, b = ds < 0 ? ds / before : ds / after; w = Math.max(w, 1 - smooth(0.45, 1, Math.hypot(a, b))); };
  for (const k of c.kickers) {
    spot(u - k.u, s - k.lip, k.half + 1.6, k.run + 5, 3.5);
    spot(u - k.u, s - (k.lip + k.knuckle + 7), k.half + 2.2, 8, 15);
  }
  for (const r of c.rails) spot(c.centerX(s) + u - r.over(Math.min(Math.max(s, r.s0), r.s1)).x, s < r.s0 ? s - r.s0 : Math.max(0, s - r.s1), 2.6, 5, 9);
  return w;
}

/** Profondeur des stries, en mètres. */
const GROOVE = 0.03;

/** Neige de fin de journée : dizaines d'anciennes traces croisées, neige tassée et granuleuse autour des modules. */
const WORN = /* glsl */ `
  groomed = packed0;
  float nearby = 1. - smoothstep(26., 95., farness);
  // traces : une carte de hauteur qui se répète tous les 128 m, dont la pente éclaire les bords
  vec3 old = (texture2D(uOld, vec2(u / 32. + .5, s / 128.)).rgb - .502) * step(abs(u), 15.9);
  float t0 = old.b * 2.;
  vec2 tilt = old.rg * 2.;
  // près des modules, elles se superposent jusqu'à tout tasser
  float crowd = .62 + .38 * vWorn;
  carveN = vec2(-tilt.x, -tilt.y) * 1.55 * crowd * mix(.45, 1., nearby);
  snow *= 1. + clamp(t0, -1., 1.) * mix(.05, .1, nearby) * crowd;
  // grains : boulettes et sucre, éclairés un par un
  vec4 g0 = texture2D(uPowder, vec2(u, s) / .62 + wide.xy * .3), g1 = fine;
  float crumbs = smoothstep(.5, .78, g0.b * .6 + g1.b * .4) * (vWorn * .9 + .4 * beaten) * (1. - smoothstep(10., 42., farness));
  carveN += (g0.xy * 2. - 1.) * (vWorn * 1.15 + .62 * beaten) * (1. - smoothstep(9., 38., farness)) + (g1.xy * 2. - 1.) * (.2 + .35 * vWorn) * nearby;
  snow *= 1. + crumbs * .07 - vWorn * .035;
  // blanc cassé tirant sur le mauve
  snow *= vec3(.955, .915, .95);
`;

const COLOR = /* glsl */ `
  float u = vSnow.x, hw = vSnow.y, s = -vWPos.z, au = abs(u);
  float farness = length(vWPos - cameraPosition);
  #ifdef PARK
  const vec2 TILE = vec2(1., 2.4); // stries plus fines, vues de plus près
  #else
  const vec2 TILE = vec2(${CORDUROY.width.toFixed(1)}, ${CORDUROY.length.toFixed(1)});
  #endif
  vec2 cuv = vec2(u, s) / TILE;
  vec4 wide = texture2D(uPowder, vec2(u, s) / 9.);
  vec4 fine = texture2D(uPowder, vec2(u, s) / 2.3 + wide.xy * .2);
  // bord de piste irrégulier
  groomed = 1. - smoothstep(-.35, .7, au - hw + (wide.b - .5) * 2.4);
  #ifdef PARK
  // stries interrompues : le damage du matin ne survit que par endroits, et jamais sur les flancs taillés
  vec4 patch0 = texture2D(uPowder, vec2(u / 13. + .37, s / 31.)), patch1 = fine;
  float beaten = clamp(vWorn * 1.25 + smoothstep(.3, .6, patch0.b * .62 + patch1.b * .38), 0., 1.);
  float lines = groomed * .8 * (1. - beaten * .95) * smoothstep(.78, .93, normalize((vec4(normalize(vNormal), 0.) * viewMatrix).xyz).y);
  float packed0 = groomed;
  groomed = lines;
  #endif
  snowN = normalize((vec4(normalize(vNormal), 0.) * viewMatrix).xyz);
  float carved = groomed * (1. - smoothstep(9., 17., farness));
  vec4 cord;
  if (uPom > 0. && carved > .01) {
    // relief en parallaxe : le regard descend dans les sillons au lieu de glisser sur une image plate
    vec3 tx = normalize(vec3(1., 0., 0.) - snowN * snowN.x), ts = cross(snowN, tx), v = normalize(cameraPosition - vWPos);
    vec2 dx = dFdx(cuv), dy = dFdy(cuv);
    #ifdef PARK
    carved *= .5;
    #endif
    float deep = ${GROOVE.toFixed(3)} * carved, up = max(dot(v, snowN), .1);
    vec2 slide = -vec2(dot(v, tx), dot(v, ts)) / up * deep / TILE;
    // le relief se lit sans filtrage fin : seule la couleur finale en a besoin
    float lod = max(0., .5 * log2(length(dx) * length(dy) * 262144.) - .5);
    float dt = 1. / uPom, d = 0., was = 0., h = 0.;
    vec2 q = cuv;
    for (int i = 0; i < 32; i++) {
      h = 1. - textureLod(uCord, q, lod).b;
      if (d >= h || float(i) >= uPom) break;
      was = h - d; d += dt; q = cuv + slide * d;
    }
    float over = d - h;
    d -= dt * clamp(over / max(over + was, 1e-4), 0., 1.);
    q = cuv + slide * d;
    cord = textureGrad(uCord, q, dx, dy);
    // le soleil rase la piste : chaque crête met son sillon à l'ombre
    vec3 l = vec3(dot(uLight, tx), dot(uLight, ts), dot(uLight, snowN));
    if (l.z > .02) {
      vec2 run = l.xy / l.z * deep / TILE;
      float block = 0.;
      for (int i = 1; i <= 6; i++) {
        float t = float(i) / 6. * d;
        block = max(block, (textureLod(uCord, q + run * t, lod).b - (1. - d + t)) * (1.15 - float(i) / 6. * .7));
      }
      snowSelf = mix(1., .42, smoothstep(.02, .3, block) * smoothstep(0., .25, carved));
    }
    cuv = q;
  } else cord = texture2D(uCord, cuv);
  // passages de dameuse : une couture tous les 5,2 m, teinte légèrement différente d'une bande à l'autre
  float lane = u / 5.2 + .5, li = floor(lane), lf = abs(fract(lane) - .5);
  float seam = smoothstep(.485, .497, lf) * groomed;
  float tone = fract(sin(li * 41.3) * 917.7);
  vec3 snow = vec3(.86, .885, .93);
  snow *= mix(1., mix(.84, 1.06, cord.b), groomed * mix(1., .35, smoothstep(12., 90., farness)));
  snow *= 1. + (wide.b - .5) * .12 + (tone - .5) * .05 * groomed - seam * .12;
  // marques de la fraise en travers de la piste : ce sont elles qui défilent sous les skis et donnent la vitesse
  float chatter = texture2D(uPowder, vec2(u / 21. + li * .37, s / 4.3)).b - .5, fleck = texture2D(uPowder, vec2(u / 3.1, s / 1.15)).b - .5;
  snow *= 1. + (chatter * .3 + fleck * .16) * groomed * (1. - smoothstep(18., 85., farness));
  #ifdef PARK
  ${WORN}
  #else
  // lignes bleues, comme la teinture des pistes de slopestyle
  float dye = 0.;
  float broken = .72 + .5 * fine.b;
  dye = max(dye, stripe(au - (hw - 1.1), .16));
  for (int i = 0; i < KICKS; i++) {
    vec4 k = uKick[i];                       // lip, course d'élan, demi-largeur, cassure
    float w = s - k.x;
    if (w > -k.y - 1. && w < 0.) {
      float inside = 1. - step(k.z, au);
      dye = max(dye, stripe(au - (k.z - .35), .13) * step(-k.y + 6., w));
      dye = max(dye, stripe(w + .42, .17) * inside);
      dye = max(dye, max(stripe(w + 7., .07), stripe(w + 14., .07)) * inside);
    }
    if (w > 0. && w < k.w + 96.) {
      float hk = k.z + 5. * smoothstep(20., k.w + 20., w);
      float inside = 1. - step(hk, au);
      dye = max(dye, stripe(w - k.w, .22) * inside);
      float r = mod(w - k.w, 12.) - 6.;
      dye = max(dye, stripe(r, .09) * inside * step(k.w + 3., w) * step(.45, fract(u / 4.)) * .8);
      dye = max(dye, stripe(au - (hk - .5), .11) * step(k.w, w));
    }
  }
  dye = max(dye, stripe(s - uFinish, .5) * (1. - step(hw - 1., au)));
  snow = mix(snow, vec3(.045, .16, .66), clamp(dye * broken, 0., .86));
  #endif
  // plaque de glace : lisse, bleutée, veinée de blanc. Elle se voit d'assez loin pour l'éviter
  ice = smoothstep(.25, .7, vIce + (fine.b - .5) * .35);
  #ifdef PARK
  const vec3 GLAZE = vec3(.42, .6, .74);
  #else
  const vec3 GLAZE = vec3(.16, .4, .62); // la lumière de l'aube est rose : il faut plus de bleu pour que la glace se lise
  #endif
  snow = mix(snow, GLAZE * (.82 + .5 * smoothstep(.45, .8, wide.b * .6 + fine.b * .4)), ice * .84);
  groomed *= 1. - ice * .9;
  diffuseColor.rgb = snow;
`;

const NORMAL = /* glsl */ `
  {
    vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz);
    vec3 tx = normalize(vec3(1., 0., 0.) - wn * wn.x), ts = cross(wn, tx);
    vec2 c = (cord.xy * 2. - 1.) * groomed * .8;
    vec2 p = ((fine.xy * 2. - 1.) * mix(.5, .1, groomed) + (wide.xy * 2. - 1.) * mix(.55, .1, groomed)) * (1. - ice * .8);
    roughnessFactor = mix(roughnessFactor, .2, ice);
    p *= mix(1., .3, smoothstep(50., 240., farness)); // de loin, le motif se répéterait
    c.y -= seam * .25;
    c.y += chatter * .5 * groomed;
    #ifdef PARK
    p += carveN;
    #endif
    wn = normalize(wn + tx * (c.x + p.x) + ts * (c.y + p.y));
    normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
  }
`;

const CORD = { value: null as Texture | null };
/** Partagée avec l'eau de la mare. */
export const POWDER = { value: null as Texture | null };

export const OLD = { value: null as Texture | null };

export function snowMaterial(course: Course, aniso: number) {
  const park = course.id === 'snowpark';
  // le filtrage fin ne sert qu'aux motifs nets vus en biais : stries, puis traces. Les bosses molles s'en passent.
  if (park) OLD.value ??= oldTracks(Math.max(2, aniso / 4));
  POWDER.value ??= powder(Math.max(1, aniso / 8));
  CORD.value ??= corduroy(aniso);
  const m = new MeshStandardMaterial({ color: new Color(1, 1, 1), roughness: 0.78, metalness: 0 });
  return weathered(m, {
    vertPars: 'attribute vec4 aSnow; varying vec2 vSnow; varying float vWorn; varying float vIce;',
    vertMain: 'vSnow = aSnow.xy; vWorn = aSnow.z; vIce = aSnow.w;',
    fragPars: /* glsl */ `
      #define KICKS ${course.kickers.length}
      ${park ? '#define PARK\nuniform sampler2D uOld; vec2 carveN = vec2(0.);' : ''}
      varying vec2 vSnow; varying float vWorn; varying float vIce; float ice = 0.;
      uniform sampler2D uCord, uPowder, uGround;
      uniform vec3 uLight;
      uniform float uPom;
      vec3 snowN = vec3(0., 1., 0.);
      float snowSelf = 1.;
      ${GROUND_UV}
      float groundLight(vec2 snow, vec3 wpos) {
        // de près : cascades + ombre du relief ; au loin : lumière précalculée
        vec2 g = texture2D(uGround, groundUv(snow.x, -wpos.z)).rg, c = cascadeLight(wpos, snowN);
        return mix(g.r, min(g.g, c.x), c.y) * snowSelf;
      }
      uniform vec4 uKick[KICKS];
      uniform float uFinish;
      float groomed = 0.;
      float stripe(float d, float w) {
        float aa = max(fwidth(d), 1e-4) * .8;
        return (1. - smoothstep(w - aa, w + aa, abs(d))) * min(1., w / aa * 1.2);
      }`,
    color: COLOR,
    normal: NORMAL,
    uniforms: {
      uCord: CORD,
      uPowder: POWDER,
      uKick: { value: course.kickers.map((k) => new Vector4(k.lip, k.run, k.half, k.knuckle)) },
      uFinish: { value: course.finish },
      ...(park ? { uOld: OLD } : {}),
    },
    lit: 'groundLight(vSnow, vWPos)',
  });
}

/**
 * Niveaux de détail de la neige. `error` = écart de hauteur toléré, en mètres, choisi pour rester sous un pixel à partir de `from`.
 * `bend` = écart toléré sur la normale, `step` = plus longue maille le long de la piste.
 */
export const DETAIL = [{ from: 0, error: 0, bend: 0, step: 0 }, { from: 42, error: 0.03, bend: 0.03, step: 7 }, { from: 140, error: 0.11, bend: 0.08, step: 18 }, { from: 320, error: 0.32, bend: 0.16, step: 40 }] as const;

/** Garde le moins de rangs possible : entre deux rangs gardés, tous les autres restent à moins de la tolérance de la ligne droite. */
export function thin(n: number, at: (i: number) => number, far: (a: number, b: number, k: number, t: number) => boolean, step: number) {
  const keep = [0];
  for (let a = 0; a < n - 1; ) {
    let b = a + 1;
    while (b + 1 < n && at(b + 1) - at(a) <= step) {
      let ok = true;
      for (let k = a + 1; k <= b && ok; k++) ok = !far(a, b + 1, k, (at(k) - at(a)) / (at(b + 1) - at(a)));
      if (!ok) break;
      b++;
    }
    keep.push(b); a = b;
  }
  return keep;
}

/** Maillage de la montagne : chaque sommet est posé sur `height()`, la même fonction que la physique. */
export function buildTerrain(course: Course, aniso: number) {
  const { centerX, halfWidth, height, normalAt } = course;
  const group = new Group(), cols = columns(course), all = rows(course), mat = snowMaterial(course, aniso);
  const CHUNK = 56, under = { ...GROOMED }, n = new Vector3(), nc = cols.length;
  const lips = course.kickers.map((k) => k.lip);
  for (let a = 0; a < all.length - 1; a += CHUNK) {
    const rs = all.slice(a, a + CHUNK + 1);
    const pos = new Float32Array(rs.length * nc * 3), nor = new Float32Array(rs.length * nc * 3), snow = new Float32Array(rs.length * nc * 4);
    let p = 0, q = 0;
    for (const s of rs) {
      const c = centerX(s), hw = halfWidth(s);
      const lip = lips.includes(s);
      for (const u of cols) {
        const x = c + u, y = height(x, -s);
        normalAt(x, lip ? -(s - 0.01) : -s, n);
        pos[p] = x; pos[p + 1] = y; pos[p + 2] = -s;
        nor[p] = n.x; nor[p + 1] = n.y; nor[p + 2] = n.z;
        snow[q] = u; snow[q + 1] = hw; snow[q + 2] = wornAt(course, u, s); snow[q + 3] = course.surface(x, -s, under).ice;
        p += 3; q += 4;
      }
    }
    const idx: number[] = [], ranges: Array<[number, number]> = [], nr = rs.length;
    const quad = (r0: number, r1: number, c0: number, c1: number) => idx.push(r0 * nc + c0, r0 * nc + c1, r1 * nc + c0, r0 * nc + c1, r1 * nc + c1, r1 * nc + c0);
    for (const { error, bend, step } of DETAIL) {
      const start = idx.length;
      if (!error) for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc - 1; j++) quad(i, i + 1, j, j + 1);
      else {
        const off = (a: number, b: number, k: number, t: number, m: (i: number) => number) => {
          const A = m(a), B = m(b), K = m(k), mix = (v: Float32Array, c: number, n = 3) => Math.abs(v[A * n + c] + (v[B * n + c] - v[A * n + c]) * t - v[K * n + c]);
          // hors piste, derrière la lisière, l'œil est bien moins exigeant
          const away = Math.abs(snow[K * 4]), slack = away > 36 ? 5 : away > 17 ? 2 : 1;
          return mix(pos, 1) > error * slack || mix(nor, 0) > bend * slack || mix(nor, 2) > bend * slack || mix(snow, 2, 4) > bend * 3 || mix(snow, 3, 4) > bend * 4;
        };
        const R = thin(nr, (i) => rs[i], (a, b, k, t) => { for (let j = 0; j < nc; j++) if (off(a, b, k, t, (i) => i * nc + j)) return true; return false; }, step);
        const C = thin(nc, (j) => cols[j], (a, b, k, t) => { for (const i of R) if (off(a, b, k, t, (j) => i * nc + j)) return true; return false; }, step * 3);
        for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < C.length - 1; j++) {
          const r0 = R[i], r1 = R[i + 1], c0 = C[j], c1 = C[j + 1], top = i === 0, low = i === R.length - 2;
          // aux deux bouts du morceau, toutes les colonnes restent : il se raccorde sans fente à un voisin plus détaillé
          if (!top && !low) { quad(r0, r1, c0, c1); continue; }
          if (top) { for (let c = c0; c < c1; c++) idx.push(r0 * nc + c, r0 * nc + c + 1, r1 * nc + c0); } else idx.push(r0 * nc + c0, r0 * nc + c1, r1 * nc + c0);
          if (low) { for (let c = c0; c < c1; c++) idx.push(r1 * nc + c + 1, r1 * nc + c, r0 * nc + c1); } else idx.push(r0 * nc + c1, r1 * nc + c1, r1 * nc + c0);
        }
      }
      ranges.push([start, idx.length - start]);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('aSnow', new BufferAttribute(snow, 4));
    g.setIndex(new BufferAttribute(new Uint16Array(idx), 1));
    g.setDrawRange(...ranges[0]);
    g.computeBoundingSphere();
    g.boundingSphere ??= new Sphere();
    const m = new Mesh(g, mat);
    m.matrixAutoUpdate = false;
    m.layers.enable(RELIEF_LAYER);
    m.userData = { from: rs[0], to: rs[nr - 1], ranges };
    group.add(reflects(castsShade(m)));
  }
  return group;
}

/** Choisit le détail de chaque morceau de neige selon sa distance. @param s position de la caméra le long de la piste */
export function detailTerrain(terrain: Group, s: number) {
  for (const m of terrain.children as Mesh[]) {
    const { from, to, ranges } = m.userData as { from: number; to: number; ranges: Array<[number, number]> }, d = Math.max(from - s, s - to, 0);
    let k = DETAIL.length - 1;
    while (k > 0 && d < DETAIL[k].from) k--;
    m.geometry.setDrawRange(...ranges[k]);
  }
}
