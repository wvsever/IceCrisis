import { Color, type Data3DTexture, type IUniform, type MeshStandardMaterial } from 'three';
import { STRAND_TILE } from './fur-strands';

/** What the coat shader draws: a layer of hair, the skin under it, or a loose lock. */
export type FurPart = 'shell' | 'skin' | 'lock';

export interface FurUniforms { [name: string]: IUniform; uStrands: IUniform<Data3DTexture>; uLayers: IUniform<number> }

export const furUniforms = (strands: Data3DTexture): FurUniforms => ({
  uStrands: { value: strands },
  uLayers: { value: 1 },
  /** Wetness 0 to 1, below this height of the resting bear. */
  uWet: { value: 0 },
  uWetLine: { value: 0 },
  /** Snow on the paws, 0 to 1. */
  uSnow: { value: 0 },
  uRootTint: { value: new Color(0.86, 0.76, 0.60) },
});

const VERTEX_PARS = /* glsl */ `
#ifndef USE_UV1
attribute vec2 uv1;
#endif
#ifndef USE_UV2
attribute vec2 uv2;
#endif
uniform float uLayers;
uniform float uWet;
uniform float uWetLine;
varying vec3 vFurRoot;
varying vec3 vFurNormal;
varying vec3 vFurFlow;
varying vec3 vFurEye;
varying vec3 vFurHair;
varying vec4 vFur; // height of this layer, standing height in metres, clumping, wetness
`;

/** The hair rises from the skin first and bends over towards its tip. */
const BEND = '1.6';

const VERTEX_ROOT = /* glsl */ `
#ifdef FUR_LOCK
  vec3 hair = vec3(0.0);
  float stand = 0.0;
  vFur = vec4(1.0, 0.0, 0.5, 0.0);
#else
  vec3 hair = vec3(uv1, uv2.x);
  float stand = max(dot(hair, normal), 0.0);
  vFur = vec4(0.0, stand, uv2.y, 0.0);
#endif
  vFur.w = uWet * (1.0 - smoothstep(uWetLine - 0.04, uWetLine + 0.05, position.y));
  // Wet hair loses its loft.
  hair -= normal * stand * 0.62 * vFur.w;
  stand *= 1.0 - 0.62 * vFur.w;
  vFur.y = stand;
  vec3 flow = hair - normal * stand;
  vFurRoot = position;
  vFurNormal = normal;
  vFurFlow = flow;
#ifdef FUR_SHELL
  vFur.x = 1.0 - float(gl_InstanceID) / uLayers;
  transformed += normal * stand * vFur.x + flow * pow(vFur.x, ${BEND});
  vec3 along = normal * stand + flow * ${BEND} * pow(vFur.x, ${BEND} - 1.0);
#else
  vec3 along = normal * stand + flow * 1.3;
#endif
`;

const VERTEX_VIEW = /* glsl */ `
  vec3 toEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : -mvPosition.xyz;
#ifdef USE_SKINNING
  mat3 furSkin = mat3(skinMatrix);
#else
  mat3 furSkin = mat3(1.0);
#endif
  vFurEye = transpose(furSkin) * (transpose(mat3(modelViewMatrix)) * toEye);
  vFurHair = mat3(modelViewMatrix) * (furSkin * along);
`;

const FRAGMENT_PARS = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uStrands;
uniform float uLayers;
uniform float uSnow;
uniform vec3 uRootTint;
varying vec3 vFurRoot;
varying vec3 vFurNormal;
varying vec3 vFurFlow;
varying vec3 vFurEye;
varying vec3 vFurHair;
varying vec4 vFur;

vec3 furTangent;   // direction of the hair in view space
float furDepth;    // 1 at the tips, 0 at the skin
float furLight;    // share of the light that reaches this depth
float furThin;     // how much light passes through from behind
float furWet;
float furShift;

/** Mean and unevenness of the height that the hair rooted at a point reaches, after gathering into tufts. */
vec3 furReach(vec3 root, vec3 dx, vec3 dy, float clump) {
  vec4 s = textureGrad(uStrands, root, dx, dy);
  float limit = 1.0 - clump * (1.0 - s.b);
  return vec3(s.r * limit, sqrt(max(s.g - s.r * s.r, 0.0)) * limit, s.a);
}
`;

const FRAGMENT_COVERAGE = /* glsl */ `
  furWet = vFur.w;
  furShift = 0.0;
  float furSkinShare = smoothstep(0.0004, 0.003, vFur.y);
  float furTone = 0.5;
#ifdef FUR_LOCK
  {
    // Softened by hand: the picture's own edge is one texel wide.
    vec2 q = vMapUv;
    float a = diffuseColor.a;
    a = clamp((a - 0.42) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.18, q.y);
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    float ux = dFdx(q.x), uy = dFdy(q.x), vx = dFdx(q.y), vy = dFdy(q.y);
    furTangent = normalize((py * ux - px * uy) * sign(ux * vy - uy * vx + 1e-12) + 1e-9);
    furDepth = mix(0.6, 1.0, q.y);
    furThin = q.y;
    furSkinShare = 1.0;
    diffuseColor.a = a;
  }
#else
  furTangent = normalize(vFurHair + 1e-9);
  vec3 furRoot = vFurRoot / float(${STRAND_TILE});
  vec3 furDx = dFdx(furRoot), furDy = dFdy(furRoot);
  #ifdef FUR_SHELL
  {
    float clump = mix(vFur.z * 0.75, 0.95, furWet);
    // Large locks: the same tufts again, several times wider.
    vec4 lock = textureGrad(uStrands, furRoot * 0.31 + 0.37, furDx * 0.31, furDy * 0.31);
    float reachTop = 1.0 - clump * 0.6 * (1.0 - lock.b);
    // Between this layer and the next one further in, the eye passes over the roots of other hairs. Looking for those too makes a few layers look like many.
    vec3 n = normalize(vFurNormal), eye = normalize(vFurEye);
    float facing = max(dot(n, eye), 0.3), step = 1.0 / (uLayers * float(FUR_STEPS));
    vec3 inward = (vFurFlow * ${BEND} * pow(vFur.x, ${BEND} - 1.0) + (n * dot(n, eye) - eye) * vFur.y / facing) * step / float(${STRAND_TILE});
    float alpha = 0.0, hit = vFur.x - 1.0 / uLayers, top = 1.0;
    vec3 root = furRoot + inward * 0.5;
    for (int i = 0; i < FUR_STEPS; i++) {
      float h = vFur.x - (float(i) + 0.5) * step;
      vec3 reach = furReach(root, furDx, furDy, clump) * vec3(reachTop, reachTop, 1.0);
      float a = clamp((reach.x - h) / (2.2 * reach.y + 0.07) + 0.5, 0.0, 1.0);
      if (a > alpha) { alpha = a; hit = h; furTone = reach.z; top = reachTop; }
      root += inward;
    }
    if (alpha < 0.02) discard;
    furDepth = clamp(hit, 0.0, 1.0);
    furThin = furDepth;
    furTone = mix(furTone, lock.a, 0.5);
    diffuseColor.a *= alpha;
  }
  #else
    // Short hair hides its skin only in part, so there the skin has to look like hair.
    // Without layers it is all there is to see.
    furDepth = uLayers < 0.5 ? 1.0 : mix(1.0, 0.15, smoothstep(0.004, 0.012, vFur.y));
    furThin = 0.0;
  #endif
#endif
  furShift = furTone - 0.5;
  furLight = mix(1.0, mix(0.45, 1.0, smoothstep(0.0, 0.7, furDepth)), furSkinShare);
  // Hair is warm at the root and pale at the tip, and no two tufts have quite the same colour.
  diffuseColor.rgb *= mix(vec3(1.0), mix(uRootTint, vec3(1.05, 1.03, 1.0), smoothstep(0.0, 0.8, furDepth)) * (1.0 + 0.10 * furShift) * mix(vec3(1.0), vec3(1.0, 0.97, 0.90), furTone * 0.6), furSkinShare);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.70, 0.64, 0.52), furWet * furSkinShare);
#ifndef FUR_LOCK
  // Loose snow holds on to the hair of the paws.
  float furSnow = uSnow * furSkinShare * (1.0 - smoothstep(0.02, 0.16, vFurRoot.y + (furTone - 0.5) * 0.12)) * smoothstep(0.45, 0.8, furDepth);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.93, 0.97), furSnow * 0.8);
#endif
#ifndef ALPHA_TO_COVERAGE
  if (diffuseColor.a < 0.5) discard;
#endif
`;

const FRAGMENT_LIGHT = /* glsl */ `
float furLobe(vec3 tangent, vec3 halfway, float power) {
  float th = dot(tangent, halfway);
  return smoothstep(-1.0, 0.0, th) * pow(max(1.0 - th * th, 0.0), power * 0.5);
}
void RE_Direct_Fur(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  float share = furShare;
  if (share < 0.999) {
    ReflectedLight bare = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, bare);
    reflectedLight.directDiffuse += bare.directDiffuse * (1.0 - share);
    reflectedLight.directSpecular += bare.directSpecular * (1.0 - share);
  }
  vec3 l = directLight.direction, v = geometryViewDir, n = geometryNormal, t = furTangent;
  float nl = dot(n, l), tl = dot(t, l);
  // Light goes round the body a little, inside the coat.
  float wrapped = saturate((nl + 0.28) / 1.28);
  float across = sqrt(max(1.0 - tl * tl, 0.0));
  float diffuse = wrapped * mix(1.0, across, 0.45);
  float lit = furLight * mix(0.8, 1.0, furDepth);
  reflectedLight.directDiffuse += share * directLight.color * diffuse * lit * BRDF_Lambert(material.diffuseContribution);
  // Two highlights across the hair: a white one shifted to the root, and a broader one in the colour of the hair shifted to the tip.
  vec3 h = normalize(l + v);
  float shift = furShift * 0.25;
  float first = furLobe(normalize(t - n * (0.10 + shift)), h, mix(38.0, 90.0, furWet)), second = furLobe(normalize(t + n * (0.16 + shift)), h, 11.0);
  vec3 shine = vec3(mix(0.050, 0.13, furWet)) * first + material.diffuseContribution * 0.045 * second;
  reflectedLight.directSpecular += share * directLight.color * saturate(nl * 1.4 + 0.25) * lit * shine;
  // Against the sun the tips light up.
  float against = pow(saturate(dot(-v, l)), 5.0), rim = pow(1.0 - saturate(dot(n, v)), 2.0);
  reflectedLight.directDiffuse += share * directLight.color * (1.0 - 0.6 * furWet) * furThin * (against * 0.9 + 0.10 * saturate(0.4 - nl)) * rim * material.diffuseContribution * RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Fur
`;

const FRAGMENT_OCCLUSION = /* glsl */ `
  reflectedLight.indirectDiffuse *= mix(1.0, mix(0.5, 1.0, furDepth), furShare);
  reflectedLight.indirectSpecular *= mix(1.0, 0.45 * furDepth, furShare);
`;

/** Replaces a piece of Three's shader and fails loudly when a new version of Three no longer has it. */
function replace(source: string, find: string, by: string): string {
  if (!source.includes(find)) throw new Error(`Fur: the shader has no ${find}`);
  return source.replace(find, by);
}
const after = (source: string, chunk: string, added: string) => replace(source, `#include <${chunk}>`, `#include <${chunk}>\n${added}`);

/** Turns a standard material into one for hair. Everything else (shadows, fog, tone mapping, skin) stays as Three does it. */
export function furnish(material: MeshStandardMaterial, part: FurPart, uniforms: FurUniforms, steps = 3): void {
  material.defines = { ...material.defines, [`FUR_${part.toUpperCase()}`]: '', FUR_STEPS: steps };
  material.customProgramCacheKey = () => `fur-${part}-${steps}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    let { vertexShader: v, fragmentShader: f } = shader;
    v = after(v, 'common', VERTEX_PARS);
    v = after(v, 'begin_vertex', VERTEX_ROOT);
    v = after(v, 'project_vertex', VERTEX_VIEW);
    f = after(f, 'common', `${FRAGMENT_PARS}\nfloat furShare;`);
    f = after(f, 'lights_physical_pars_fragment', FRAGMENT_LIGHT);
    f = replace(f, '#include <alphatest_fragment>', `${FRAGMENT_COVERAGE}\nfurShare = furSkinShare;`);
    f = after(f, 'aomap_fragment', FRAGMENT_OCCLUSION);
    shader.vertexShader = v;
    shader.fragmentShader = f;
  };
}
