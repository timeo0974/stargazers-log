import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Sphere, Vector3, Vector4 } from 'three';
import { centerX, halfWidth, height, KICKERS, normalAt, S_MAX, S_MIN } from '../course/course.ts';
import { GROUND_UV, weathered } from './atmosphere.ts';
import { castsShade } from './shade.ts';
import { CORDUROY, corduroy, powder } from './textures.ts';

/** Colonnes du maillage, en décalage latéral par rapport à l'axe de la piste. Serrées là où l'on skie. */
export function columns(): number[] {
  const right: number[] = [];
  for (let u = 0.5; u < 9.6; u += 1) right.push(u);
  for (let u = 10.1; u < 26; u += 0.6) right.push(u);
  for (let u = 26.5; u < 42; u += 1.1) right.push(u);
  for (let u = 42, d = 1.8; u < 330; u += d, d *= 1.17) right.push(u);
  return [...right.map((u) => -u).reverse(), ...right];
}

/** Lignes du maillage. Chaque lip a deux rangées au même endroit : l'arête reste vive des deux côtés. */
export function rows(): number[] {
  const out: number[] = [];
  const fixed = KICKERS.flatMap((k) => [k.lip, k.lip + 1e-3, k.lip + 1.7]);
  const kick = (s: number) => KICKERS.some((k) => s > k.lip - k.run - 2 && s < k.lip + 6);
  for (let s = S_MIN; s <= S_MAX; s += kick(s) ? 0.5 : 1) out.push(s);
  const near = out.filter((s) => !fixed.some((f) => Math.abs(f - s) < 0.2));
  return [...near, ...fixed].sort((a, b) => a - b);
}

const COLOR = /* glsl */ `
  float u = vSnow.x, hw = vSnow.y, s = -vWPos.z, au = abs(u);
  float farness = length(vWPos - cameraPosition);
  vec2 cuv = vec2(u / ${CORDUROY.width.toFixed(1)}, s / ${CORDUROY.length.toFixed(1)});
  vec4 cord = texture2D(uCord, cuv);
  vec4 wide = texture2D(uPowder, vec2(u, s) / 9.);
  vec4 fine = texture2D(uPowder, vec2(u, s) / 2.3 + wide.xy * .2);
  // bord de piste irrégulier
  groomed = 1. - smoothstep(-.35, .7, au - hw + (wide.b - .5) * 2.4);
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
  // lignes bleues, comme la teinture des pistes de slopestyle
  float dye = 0.;
  float broken = .72 + .5 * fine.b;
  dye = max(dye, stripe(au - (hw - 1.1), .16));
  for (int i = 0; i < 3; i++) {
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
  diffuseColor.rgb = snow;
`;

const NORMAL = /* glsl */ `
  {
    vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz);
    vec3 tx = normalize(vec3(1., 0., 0.) - wn * wn.x), ts = cross(wn, tx);
    vec2 c = (cord.xy * 2. - 1.) * groomed * .8;
    vec2 p = (fine.xy * 2. - 1.) * mix(.5, .1, groomed) + (wide.xy * 2. - 1.) * mix(.55, .1, groomed);
    p *= mix(1., .3, smoothstep(50., 240., farness)); // de loin, le motif se répéterait
    c.y -= seam * .25;
    c.y += chatter * .5 * groomed;
    wn = normalize(wn + tx * (c.x + p.x) + ts * (c.y + p.y));
    normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
  }
`;

export function snowMaterial(aniso: number) {
  const m = new MeshStandardMaterial({ color: new Color(1, 1, 1), roughness: 0.78, metalness: 0 });
  return weathered(m, {
    vertPars: 'attribute vec2 aSnow; varying vec2 vSnow;',
    vertMain: 'vSnow = aSnow;',
    fragPars: /* glsl */ `
      varying vec2 vSnow;
      uniform sampler2D uCord, uPowder, uGround;
      ${GROUND_UV}
      uniform vec4 uKick[3];
      uniform float uFinish;
      float groomed = 0.;
      float stripe(float d, float w) {
        float aa = max(fwidth(d), 1e-4) * .8;
        return (1. - smoothstep(w - aa, w + aa, abs(d))) * min(1., w / aa * 1.2);
      }`,
    color: COLOR,
    normal: NORMAL,
    uniforms: {
      uCord: { value: corduroy(aniso) },
      uPowder: { value: powder(aniso) },
      uKick: { value: KICKERS.map((k) => new Vector4(k.lip, k.run, k.half, k.knuckle)) },
      uFinish: { value: 1100 },
    },
    lit: 'texture2D(uGround, groundUv(vSnow.x, -vWPos.z)).r',
  });
}

/** Maillage de la montagne : chaque sommet est posé sur `height()`, la même fonction que la physique. */
export function buildTerrain(aniso: number) {
  const group = new Group(), cols = columns(), all = rows(), mat = snowMaterial(aniso);
  const CHUNK = 56, n = new Vector3(), nc = cols.length;
  const lips = KICKERS.map((k) => k.lip);
  for (let a = 0; a < all.length - 1; a += CHUNK) {
    const rs = all.slice(a, a + CHUNK + 1);
    const pos = new Float32Array(rs.length * nc * 3), nor = new Float32Array(rs.length * nc * 3), snow = new Float32Array(rs.length * nc * 2);
    let p = 0, q = 0;
    for (const s of rs) {
      const c = centerX(s), hw = halfWidth(s);
      const lip = lips.includes(s);
      for (const u of cols) {
        const x = c + u, y = height(x, -s);
        normalAt(x, lip ? -(s - 0.01) : -s, n);
        pos[p] = x; pos[p + 1] = y; pos[p + 2] = -s;
        nor[p] = n.x; nor[p + 1] = n.y; nor[p + 2] = n.z;
        snow[q] = u; snow[q + 1] = hw;
        p += 3; q += 2;
      }
    }
    const idx = new Uint16Array((rs.length - 1) * (nc - 1) * 6);
    let k = 0;
    for (let i = 0; i < rs.length - 1; i++)
      for (let j = 0; j < nc - 1; j++) {
        const o = i * nc + j;
        idx[k++] = o; idx[k++] = o + 1; idx[k++] = o + nc;
        idx[k++] = o + 1; idx[k++] = o + nc + 1; idx[k++] = o + nc;
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('aSnow', new BufferAttribute(snow, 2));
    g.setIndex(new BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.boundingSphere ??= new Sphere();
    const m = new Mesh(g, mat);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    group.add(castsShade(m));
  }
  return group;
}
