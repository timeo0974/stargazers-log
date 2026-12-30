import { Box3, BufferAttribute, BufferGeometry, Color, Frustum, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, Vector4, type PerspectiveCamera, type Texture } from 'three';
import type { Course } from '../course/course.ts';
import { GROUND_UV, weathered } from './atmosphere.ts';
import { MIRROR_LAYER } from './mirror.ts';
import { buildRelief, DETAIL, MIRRORED, type Relief } from './relief.ts';
import { castsShade, RELIEF_LAYER } from './shade.ts';
import { CORDUROY, corduroy, oldTracks, powder } from './textures.ts';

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
  float carved = groomed * (1. - smoothstep(9., 17., farness)) * uDeep;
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
      uniform float uPom, uDeep;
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

/** La neige de la piste : un maillage par niveau de détail, tous sur les mêmes sommets. */
export class Terrain {
  readonly group = new Group();
  readonly relief: Relief;
  private readonly levels: Mesh<BufferGeometry, MeshStandardMaterial>[];
  private readonly boxes: Box3[];
  private readonly frustum = new Frustum();
  private readonly vp = new Matrix4();

  constructor(course: Course, mat: MeshStandardMaterial) {
    const r = (this.relief = buildRelief(course));
    const position = new BufferAttribute(r.position, 3), normal = new BufferAttribute(r.normal, 4, true), snow = new BufferAttribute(r.snow, 4), index = new BufferAttribute(r.index, 1);
    this.levels = r.ranges.map((_, level) => {
      const g = new BufferGeometry();
      g.setAttribute('position', position); g.setAttribute('normal', normal); g.setAttribute('aSnow', snow); g.setIndex(index);
      const m = new Mesh(g, mat);
      m.frustumCulled = false;
      if (level === MIRRORED) {
        m.layers.set(MIRROR_LAYER);
        // simplifiée, elle pourrait passer au-dessus de l'œil du skieur : un peu plus bas, elle reste sous lui
        m.position.y = -0.45;
      }
      this.group.add(m);
      return m;
    });
    // le calcul des ombres fixes part du relief exact
    castsShade(this.levels[0]).layers.enable(RELIEF_LAYER);
    this.boxes = r.chunks.map((c) => new Box3(new Vector3(c.left, c.low, -c.to), new Vector3(c.right, c.high, -c.from)));
    this.whole();
  }

  private show(level: number, a: number, b: number) {
    const s = this.relief.ranges[level], m = this.levels[level];
    m.visible = b > a;
    if (b > a) m.geometry.setDrawRange(s[a], s[b] - s[a]);
  }
  /** Toute la piste au détail le plus fin, pour les calculs faits une seule fois. */
  whole() { const n = this.boxes.length; for (let l = 0; l < this.levels.length; l++) this.show(l, 0, l === 0 || l === MIRRORED ? n : 0); }
  /** Les morceaux du niveau le plus fin, un par un. */
  pieces() { const s = this.relief.ranges[0]; return { geometry: this.levels[0].geometry, ranges: s.slice(1).map((e, i) => [s[i], e - s[i]] as const) }; }

  /**
   * Ne garde que les morceaux que la caméra voit, chacun au détail qu'elle peut distinguer : quatre appels au plus.
   * Derrière la caméra, tout ce qui reste visible est tout près : il prend le détail le plus fin.
   * @param close part des distances de détail à garder
   */
  aim(cam: PerspectiveCamera, skier: number, close: number) {
    const { boxes, frustum } = this, { chunks } = this.relief, n = boxes.length, s = -cam.position.z;
    frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let a = 0, b = n;
    while (a < n && !frustum.intersectsBox(boxes[a])) a++;
    while (b > a && !frustum.intersectsBox(boxes[b - 1])) b--;
    // vers l'amont, les morceaux les plus lointains viennent en premier : le détail décroît dans l'autre sens
    const up = cam.matrixWorld.elements[10] < 0, far = (c: number) => (up ? s - chunks[c].to : chunks[c].from - s);
    let from = a, to = b;
    for (let l = 0; l < MIRRORED; l++) {
      const reach = l + 1 < MIRRORED ? DETAIL[l + 1].from * close : Infinity;
      if (up) { let c = to; while (c > a && far(c - 1) < reach) c--; this.show(l, c, to); to = c; }
      else { let c = from; while (c < b && far(c) < reach) c++; this.show(l, from, c); from = c; }
    }
    // reflets : 200 m autour du skieur
    let i = 0, j = n;
    while (i < n - 1 && chunks[i].to < skier - 90) i++;
    while (j > i + 1 && chunks[j - 1].from > skier + 200) j--;
    this.show(MIRRORED, i, j);
  }
}
