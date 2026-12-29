import { Color, MeshPhysicalMaterial, MeshStandardMaterial, type MeshPhysicalMaterialParameters } from 'three';
import { weathered, type PatchOptions } from './atmosphere.ts';

/** Lecture du reflet dynamique. `n` et `v` sont dans le repère caméra. */
const REFLECT = /* glsl */ `
uniform samplerCube uMirror; uniform float uMirrorTop;
vec3 mirrored(vec3 v, vec3 n, float blur) {
  vec3 r = (vec4(reflect(-v, n), 0.) * viewMatrix).xyz;
  return textureLod(uMirror, r, blur * uMirrorTop).rgb;
}
float fresnel(float f0, float nv) { return f0 + (1. - f0) * pow(1. - nv, 5.); }`;

/**
 * Paillettes : chaque cellule de peinture est un minuscule miroir orienté au hasard.
 * La taille des cellules suit la distance, deux tailles se fondant l'une dans l'autre :
 * elles scintillent de près comme à dix mètres, sans bouillie de pixels.
 */
const FLAKES = /* glsl */ `
varying vec3 vObj; uniform float uFlake;
vec3 flakeHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec3 flakeFacet;
vec3 flakes() {
  float lv = log2(max(sqrt(length(dFdx(vObj)) * length(dFdy(vObj))) * 1.5, .0011)), l = floor(lv), f = lv - l;
  vec3 a = flakeHash(floor(vObj / exp2(l)) + 57.), b = flakeHash(floor(vObj / exp2(l + 1.)) + 113.);
  return (f < .5 ? a : b) * 2. - 1.;
}`;

const OBJ = { vertPars: 'varying vec3 vObj;', vertMain: 'vObj = position;' };

/** Peinture métallisée pailletée sous un vernis brillant : casque et skis. */
export function flakePaint(p: MeshPhysicalMaterialParameters, o: PatchOptions = {}, flake = 0.3) {
  return weathered(new MeshPhysicalMaterial({ metalness: 0.45, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05, ...p }), {
    shade: 0.35, taps: 4, ...o,
    vertPars: `${OBJ.vertPars}\n${o.vertPars ?? ''}`, vertMain: `${OBJ.vertMain}\n${o.vertMain ?? ''}`,
    fragPars: `${REFLECT}\n${FLAKES}\n${o.fragPars ?? ''}`,
    normal: /* glsl */ `flakeFacet = normalize(normal + flakes() * uFlake); normal = flakeFacet;`,
    after: /* glsl */ `
      {
        vec3 smoothN = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
        float nv = clamp(dot(smoothN, geometryViewDir), 0., 1.);
        // sous le vernis, les paillettes renvoient le ciel et la neige teintés par la peinture
        outgoingLight += mirrored(geometryViewDir, flakeFacet, .42) * diffuseColor.rgb * metalnessFactor * .75;
        outgoingLight = mix(outgoingLight, mirrored(geometryViewDir, smoothN, .06), fresnel(.045, nv));
      }`,
    uniforms: { uFlake: { value: flake }, ...o.uniforms },
  });
}

/** Écran de masque : verre miroité, teinté de face, presque blanc en rasant. */
export function visor(color: number) {
  return weathered(new MeshStandardMaterial({ color, roughness: 0.1, metalness: 0.2 }), {
    shade: 0.35, taps: 4, fragPars: `${REFLECT}\nuniform vec3 uTint, uTint2;`,
    after: /* glsl */ `
      {
        float nv = clamp(dot(normal, geometryViewDir), 0., 1.);
        vec3 tint = mix(uTint2, uTint, smoothstep(.15, .85, nv));
        outgoingLight = outgoingLight * .35 + mirrored(geometryViewDir, normal, .02) * mix(tint, vec3(1.), pow(1. - nv, 4.)) * mix(.8, 1., fresnel(.3, nv));
      }`,
    uniforms: { uTint: { value: new Color(color) }, uTint2: { value: new Color(0.75, 0.2, 0.95) } },
  });
}

/** Acier peint à rayures en hélice, verni : le rouge brille, l'argent renvoie le ciel et la neige. uv = (tour, mètres). */
export function stripedSteel(a: Color, b: Color, pitch: number) {
  return weathered(new MeshStandardMaterial({ roughness: 0.3, metalness: 0.25 }), {
    shade: 0.3, taps: 4,
    vertPars: 'varying vec2 vTube;', vertMain: 'vTube = uv;',
    fragPars: `${REFLECT}\nvarying vec2 vTube; uniform vec3 uA, uB; uniform float uPitch; float bare = 0.;`,
    color: /* glsl */ `
      {
        float f = vTube.y / uPitch + vTube.x * 2., d = abs(fract(f) - .5) * 2., aa = fwidth(vTube.y / uPitch) * 1.5 + .004;
        bare = smoothstep(.5 - aa, .5 + aa, d) * step(.16, vTube.y); // le bout est peint en rouge
        // rayures d'usure le long du dessus, là où passent les carres
        float worn = smoothstep(.93, 1., max(cos(vTube.x * 6.2832), 0.)) * (.5 + .5 * sin(vTube.y * 61.) * sin(vTube.y * 23.7));
        diffuseColor.rgb = mix(mix(uA, uB, bare), uB * .8, worn * .3);
      }`,
    after: /* glsl */ `
      {
        float nv = clamp(dot(normal, geometryViewDir), 0., 1.);
        vec3 seen = mirrored(geometryViewDir, normal, mix(.12, .24, bare));
        outgoingLight = mix(outgoingLight, outgoingLight * .38 + seen * uB * .72, bare * .8);
        outgoingLight = mix(outgoingLight, seen, fresnel(.05, nv) * mix(.42, .5, bare));
      }`,
    uniforms: { uA: { value: a }, uB: { value: b }, uPitch: { value: pitch } },
  });
}
