import {
  BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, NoBlending, OrthographicCamera, Scene, ShaderMaterial, Vector3, WebGLRenderTarget, type BufferGeometry, type IUniform, type WebGLRenderer,
} from 'three';
import { weathered } from './atmosphere.ts';

/** vues autour d'un arbre, et hauteurs du regard : d'en haut quand la forêt est en contrebas, d'en bas quand elle borde la piste (on voit alors le dessous des branches) */
export const VIEWS = 8;
const TILTS = [22, -9].map((d) => (d * Math.PI) / 180);
/** cadre d'une vue, pour un arbre de hauteur 1 : centre, puis bas et haut le long du plan de l'image */
const MID = 0.47, LOW = -0.6, HIGH = 0.56;
/** marge autour de l'arbre dans sa case, pour que deux voisins ne bavent pas l'un sur l'autre */
const ROOM = 0.94;

export interface CardSource {
  kinds: BufferGeometry[];
  /** GLSL : `vertPars`, `vertMain`, `fragPars`, puis `color`, qui écrit `diffuseColor` */
  vertPars: string; vertMain: string; fragPars: string; color: string;
  /** juste avant l'écriture de la couleur : la translucidité du feuillage */
  after: string;
  uniforms: Record<string, IUniform>;
}

/**
 * Arbres lointains en images plates. Chaque sorte d'arbre est photographiée sous huit angles et deux hauteurs au chargement : couleur, découpe, relief et épaisseur.
 * L'image est ensuite éclairée comme l'arbre entier, avec le même soleil, les mêmes ombres et la même brume. Deux triangles par arbre.
 */
export class Cards {
  /** la forêt vue par la caméra, et celle des reflets */
  readonly main: Mesh; readonly mirror: Mesh;
  private readonly atlas: WebGLRenderTarget[] = [];
  private readonly reach: Array<{ value: number }> = [];

  constructor(renderer: WebGLRenderer, src: CardSource, trees: { spot: Float32Array; form: Float32Array; count: number }, tall: number) {
    // demi-largeur commune : celle de l'arbre le plus large
    let half = 0;
    for (const g of src.kinds) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) half = Math.max(half, Math.hypot(p.getX(i), p.getZ(i))); }
    half /= ROOM;
    this.photograph(renderer, src, half, tall);
    const g = new InstancedBufferGeometry();
    // un arbre est étroit en haut : le quadrilatère aussi, il couvre un tiers de pixels vides en moins
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.setAttribute('aTree', new InstancedBufferAttribute(trees.spot, 4)); g.setAttribute('aForm', new InstancedBufferAttribute(trees.form, 3));
    g.instanceCount = trees.count;
    this.main = new Mesh(g, this.material(src, half)); this.mirror = new Mesh(g, this.material(src, half));
    for (const m of [this.main, this.mirror]) { m.frustumCulled = false; m.matrixAutoUpdate = false; }
  }

  /** @param near en deçà, c'est l'arbre entier qui est dessiné */
  set near(d: number) { this.reach[0].value = d; }
  set mirrored(d: number) { this.reach[3].value = d; }

  dispose() { for (const t of this.atlas) t.dispose(); }

  /** Toutes les vues en un seul dessin : chaque arbre est tourné devant l'objectif, à sa place dans la planche. */
  private photograph(renderer: WebGLRenderer, src: CardSource, half: number, tall: number) {
    const rows = src.kinds.length * TILTS.length, high = HIGH - LOW, wide = Math.ceil((tall * half * 2) / high / 4) * 4;
    const cam = new OrthographicCamera(0, VIEWS * half * 2, 0, -rows * high, -4, 4), stage = new Scene(), uWhat = { value: 0 };
    const mat = new ShaderMaterial({
      side: DoubleSide, blending: NoBlending, uniforms: { ...src.uniforms, uWhat },
      vertexShader: /* glsl */ `
        ${src.vertPars}
        varying vec3 vN, vWPos; varying float vDeep;
        void main() {
          ${src.vertMain}
          // les paillettes d'écorce se placent en mètres : un arbre moyen en fait douze
          vWPos = position * 12.; vN = normal;
          vec4 v = modelViewMatrix * vec4(position, 1.); vDeep = v.z; gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        ${src.fragPars}
        varying vec3 vN, vWPos; varying float vDeep; uniform float uWhat;
        void main() {
          vec4 diffuseColor = vec4(1.);
          ${src.color}
          if (diffuseColor.a < .5) discard;
          gl_FragColor = uWhat < .5 ? vec4(sqrt(diffuseColor.rgb), 1.) : vec4(normalize(vN) * .5 + .5, clamp(vDeep + .5, 0., 1.));
        }`,
    });
    const right = new Vector3(), up = new Vector3(), to = new Vector3(), move = new Matrix4();
    src.kinds.forEach((g, k) => {
      for (const [e, tilt] of TILTS.entries()) for (let v = 0; v < VIEWS; v++) {
        const a = (v / VIEWS) * Math.PI * 2, m = new Mesh(g, mat);
        right.set(Math.cos(a), 0, -Math.sin(a)); to.set(Math.sin(a) * Math.cos(tilt), Math.sin(tilt), Math.cos(a) * Math.cos(tilt)); up.crossVectors(to, right);
        m.matrixAutoUpdate = false; m.frustumCulled = false;
        // lignes de la matrice : droite, haut et profondeur de l'image
        m.matrix.makeBasis(right, up, to).transpose().multiply(move.makeTranslation(0, -MID, 0)).premultiply(new Matrix4().makeTranslation((v * 2 + 1) * half, -((k * TILTS.length + e) * high + HIGH), 0));
        stage.add(m);
      }
    });
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    renderer.setClearColor(0, 0); renderer.autoClear = true;
    for (let i = 0; i < 2; i++) {
      const rt = new WebGLRenderTarget(wide * VIEWS, tall * rows, { samples: 4, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
      rt.texture.anisotropy = 2;
      uWhat.value = i;
      renderer.setRenderTarget(rt); renderer.render(stage, cam);
      this.atlas.push(rt);
    }
    renderer.setRenderTarget(was); renderer.setClearAlpha(alpha); renderer.autoClear = auto;
    mat.dispose();
  }

  private material(src: CardSource, half: number) {
    const near = { value: 0 }, far = { value: 1e5 }, rows = src.kinds.length * TILTS.length, num = (x: number) => x.toFixed(6);
    this.reach.push(near, far);
    return weathered(new MeshStandardMaterial({ roughness: 0.94, side: DoubleSide, alphaToCoverage: true }), {
      shade: 0.3, taps: 2, lit: 'objectLight(bark, worldNormal(normal), .30)',
      uniforms: { uCard: { value: this.atlas[0].texture }, uShape: { value: this.atlas[1].texture }, uNearest: near, uFarthest: far },
      vertPars: /* glsl */ `
        attribute vec4 aTree; attribute vec3 aForm; uniform float uNearest, uFarthest;
        varying vec2 vCard; varying vec2 vTurn; varying vec3 vToward; varying float vWide; varying vec4 vOther;`,
      begin: /* glsl */ `
        vec3 to = cameraPosition - aTree.xyz - vec3(0., ${MID.toFixed(3)} * aForm.y, 0.);
        float away = length(to.xz), az = atan(to.x, to.z), sector = ${num((Math.PI * 2) / VIEWS)};
        float at = (az - aTree.w) / sector, view = floor(at + .5), sa = sin(az), ca = cos(az);
        // la fiche fait face à la caméra, de haut comme de bas, et garde la vraie hauteur de l'arbre
        vec2 rise = normalize(vec2(away / aForm.x, to.y / aForm.y)); rise = normalize(vec2(max(rise.x, .5), rise.y));
        float SE = rise.y, CE = rise.x, tilt = atan(SE, CE), low = clamp((${num((TILTS[0] + TILTS[1]) / 2)} - tilt) * 24. + .5, 0., 1.), row = step(.5, low);
        float taper = mix(1., .42, position.y), px = position.x * taper * ${half.toFixed(5)}, py = mix(${LOW.toFixed(3)}, ${HIGH.toFixed(3)}, position.y) * CE / mix(${num(Math.cos(TILTS[0]))}, ${num(Math.cos(TILTS[1]))}, row);
        vec3 grow = vec3(aForm.x, aForm.y, aForm.x);
        vec3 transformed = aTree.xyz + grow * vec3(ca * px - sa * SE * py, ${MID.toFixed(3)} + CE * py, -sa * px - ca * SE * py);
        vToward = vec3(sa * CE, SE, ca * CE); vWide = aForm.x;
        // la même rotation remet le relief de l'image dans le monde
        float turn = az - view * sector; vTurn = vec2(cos(turn), sin(turn));
        vCard = vec2((mod(view, ${VIEWS}.) + .5 + position.x * taper * .5) / ${VIEWS}., 1. - (aForm.z * 2. + row + 1. - position.y) / ${rows}.);
        // près de la limite entre deux vues, une part des pixels vient déjà de la suivante : la bascule ne saute pas aux yeux
        float side = at - view, next = side > 0. ? 1. : -1.;
        vOther = vec4((mod(view + next, ${VIEWS}.) - mod(view, ${VIEWS}.)) / ${VIEWS}., smoothstep(.46, .5, abs(side)) * .5, (row > .5 ? 1. : -1.) / ${rows}., row > .5 ? 1. - low : low);`,
      vertMain: 'if (away < uNearest || away > uFarthest) gl_Position = vec4(2., 2., 2., 1.);',
      fragPars: /* glsl */ `
        uniform sampler2D uCard, uShape; uniform vec3 uLight, uLightCol; varying vec2 vCard; varying vec2 vTurn; varying vec3 vToward; varying float vWide; varying vec4 vOther;
        vec3 bark; vec4 carved;`,
      color: /* glsl */ `
        {
          // image un peu plus nette que la moyenne exacte : le givre garde son grain
          vec2 dx = dFdx(vCard) * .65, dy = dFdy(vCard) * .65, at = vCard, size = vec2(textureSize(uCard, 0));
          float dots = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
          at.x += step(dots, vOther.y) * vOther.x; at.y += step(1. - dots, vOther.w) * vOther.z;
          vec4 c = textureGrad(uCard, at, dx, dy); carved = textureGrad(uShape, at, dx, dy);
          float a = max(c.a, .004), wide = max(length(dx * size), length(dy * size));
          // de près le bord est net ; de loin, un pixel couvre rameaux et trous : il reste à moitié transparent, comme le vrai feuillage
          float crisp = clamp((c.a - .5) / max(fwidth(c.a), .001) + .5, 0., 1.);
          diffuseColor = vec4(c.rgb * c.rgb / (a * a), mix(crisp, c.a, smoothstep(.45, 1., wide)) + (dots - .5) * .08);
          if (c.a < .03 || diffuseColor.a < .06) discard;
          carved = vec4(carved.rgb / a, carved.a / a);
          // point réel de l'arbre sous ce pixel : ses propres branches ne lui font pas d'ombre
          bark = vWPos + vToward * (carved.a - .5) * vWide;
        }`,
      normal: /* glsl */ `
        {
          vec3 n = carved.xyz * 2. - 1.;
          n = vec3(vTurn.x * n.x + vTurn.y * n.z, n.y, vTurn.x * n.z - vTurn.y * n.x);
          normal = normalize((viewMatrix * vec4(n, 0.)).xyz);
        }`,
      after: src.after,
    });
  }
}
