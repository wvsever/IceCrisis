import { Color, MeshDepthMaterial, Vector3, type Data3DTexture, type IUniform, type MeshStandardMaterial } from 'three';
import { STRAND_TILE } from './fur-strands';

/** What the coat shader draws: a layer of hair, the skin under it, or a loose lock. */
export type FurPart = 'shell' | 'skin' | 'lock';

/** Artistic, dimensionless fiber-optics coefficients shared by the two live shaders.
 * These are not measured polar-bear absorption or scattering parameters. */
export const FUR_DIRECT_OPTICS = Object.freeze({ grazingNear: 0.75, grazingFar: 0.35, farDryPower: 12, farWetPower: 24 });

export interface FurUniforms { [name: string]: IUniform; uStrands: IUniform<Data3DTexture>; uLayers: IUniform<number>; uWet: IUniform<number>; uWetLine: IUniform<number>; uSnow: IUniform<number>; uCoatSnow: IUniform<number>; uBounce: IUniform<number>; uGround: IUniform<Color>; uSea: IUniform<Vector3>; uLap: IUniform<number> }

/** Light that comes up from snow, where nothing is known about the sun. */
export const SNOW_LIGHT = new Color(0.70, 0.73, 0.77);

export const furUniforms = (strands: Data3DTexture): FurUniforms => ({
  uStrands: { value: strands },
  uLayers: { value: 1 },
  /** Wetness 0 to 1, below this height of the resting bear. */
  uWet: { value: 0 },
  uWetLine: { value: 0 },
  /** Snow on the paws, 0 to 1. */
  uSnow: { value: 0 },
  uCoatSnow: { value: 0 },
  /** Light that comes up from the snow, 0 to 1. */
  uBounce: { value: 1 },
  /** Its colour and strength. */
  uGround: { value: SNOW_LIGHT.clone() },
  /** Height of the water around the bear: at x = z = 0, and its slope along x and z. */
  uSea: { value: new Vector3() },
  /** Game time in seconds, for the small waves that lap against the coat. */
  uLap: { value: 0 },
  uRootTint: { value: new Color(0.94, 0.905, 0.845) },
});

const VERTEX_PARS = /* glsl */ `
#ifndef USE_UV1
attribute vec2 uv1;
#endif
#ifndef USE_UV2
attribute vec2 uv2;
#endif
uniform float uLayers;
uniform vec3 uSea;
uniform float uLap;
uniform float uWet;
uniform float uWetLine;
varying vec3 vFurRoot;
varying vec3 vFurNormal;
varying vec3 vFurFlow;
varying vec3 vFurEye;
varying vec3 vFurHair;
#ifdef FUR_LOCK
attribute vec2 furLock;
varying vec2 vFurLock;
#endif
varying vec4 vFur; // height of this layer, standing height in metres, clumping, wetness
varying float vFurSunk; // metres under the water
`;

/** The longest guard hairs reach this much further than the coat, whose height the model gives. */
const GUARD = '1.3';
/** The hair rises from the skin first and bends over towards its tip. */
const BEND = '1.4';

const VERTEX_ROOT = /* glsl */ `
#ifdef FUR_LOCK
  vec3 hair = vec3(0.0);
  float stand = 0.0;
  vFur = vec4(1.0, 0.0, 0.5, 0.0);
  vFurLock = furLock;
#else
  vec3 hair = vec3(uv1, uv2.x);
  float stand = max(dot(hair, normal), 0.0);
  vFur = vec4(0.0, stand, uv2.y, 0.0);
#endif
  vFur.w = uWet * (1.0 - smoothstep(uWetLine - 0.04, uWetLine + 0.05, position.y));
#ifdef FUR_LOCK
  // Loose tufts stick to the wet body.
  transformed -= normal * 0.022 * vFur.w * smoothstep(0.0, 0.6, furLock.x);
#endif
  // Wet hair loses its loft.
  float loft = 1.0 - 0.35 * vFur.w;
  vec3 flow = (hair - normal * stand) * 1.1;
  stand *= loft * ${GUARD};
  vFur.y = stand;
  vFurRoot = position;
  vFurNormal = normal;
  vFurFlow = flow;
#ifdef FUR_SHELL
  vFur.x = 1.0 - float(gl_InstanceID) / uLayers;
  // A little further out, because the simplified skin that the layers follow cuts through the real one here and there.
  transformed += normal * (stand * vFur.x + 0.0025 * smoothstep(0.002, 0.006, stand)) + flow * pow(vFur.x, ${BEND});
  vec3 along = normal * stand + flow * ${BEND} * pow(vFur.x, ${BEND} - 1.0);
#else
  vec3 along = normal * stand + flow * 1.3;
#ifdef FUR_SKIN
  // Lowered under its coat, because the simplified skin that the layers follow lies deeper than the real one here and there, most of all in bent joints.
  transformed -= normal * min(stand * 0.4, 0.010) * step(0.5, uLayers);
#endif
#endif
`;

/** The coat throws its shadow from this share of its height. Deeper layers look their shadow up out there, or they would lie in that of their own coat. */
const SHADE = '0.6';
const VERTEX_SHADOW = /* glsl */ `
#ifdef FUR_LOCK
  float buried = 0.03;
#else
  float buried = vFur.y * max(${SHADE} / ${GUARD} - vFur.x, 0.0);
#endif
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  worldPosition.xyz += normalize(mat3(modelMatrix) * (furSkin * normal)) * buried;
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
  vec3 furPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vFurSunk = uSea.x + uSea.y * furPlace.x + uSea.z * furPlace.z - furPlace.y;
  // Small waves lap up and down the coat, so the water does not cut the body off along a straight line.
  vFurSunk += 0.013 * sin(furPlace.x * 17.0 + furPlace.z * 11.0 - uLap * 3.1) + 0.008 * sin(furPlace.z * 29.0 - furPlace.x * 13.0 - uLap * 4.3);
`;

/** Strings of wet hair repeat the tufts at this scale, drawn out over four looks this far apart, in metres. */
const WET = '0.55', WET_STEP = '0.017';
/** Fine wisps repeat the hairs at this scale, drawn out over eight looks this far apart, in metres. Further apart than a hair is thick, the looks would show as beads on a string. */
const HAIR = '0.5', HAIR_STEP = '0.0019';

const FRAGMENT_PARS = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uStrands;
uniform float uLayers;
uniform float uSnow;
uniform float uCoatSnow;
uniform float uBounce;
uniform vec3 uGround;
uniform vec3 uRootTint;
varying vec3 vFurRoot;
varying vec3 vFurNormal;
varying vec3 vFurFlow;
varying vec3 vFurEye;
varying vec3 vFurHair;
varying vec4 vFur;
varying float vFurSunk;
#ifdef FUR_LOCK
varying vec2 vFurLock;
#endif

vec3 furTangent;   // direction of the hair in view space
float furDepth;    // 1 at the tips, 0 at the skin
float furTip;      // the same, but 1 at the end of the hairs of this place, however short
float furLight;    // share of the light that reaches this depth
float furThin;     // how much light passes through from behind
float furWet;
float furPowder;   // retained powder: one mask for color and optical response
float furShift;
float furSoaked;    // 1 in wet hair at the water
float furMassSeen;  // 1 on a broad lock, 0 between two
float furRelief;   // slope of the locks along the hair
float furGuard;    // outer guard-hair share, not a second geometry layer
float furFar;      // pixel-footprint filtering shared by coverage and direct lighting

/** Mean and unevenness of the height that the hair rooted at a point reaches, after gathering into tufts. */
vec4 furReach(vec3 root, vec3 dx, vec3 dy, float clump) {
  vec4 s = textureGrad(uStrands, root, dx, dy);
  float limit = 1.0 - clump * (1.0 - s.b);
  return vec4(s.r * limit, sqrt(max(s.g - s.r * s.r, 0.0)) * limit, s.a, s.r);
}

/** Wet hair hangs together in strings: 1 on a string, 0 in the parting between two. The slope along the hair in y, a shade per string in z. */
vec3 furStrings(vec3 root, vec3 dx, vec3 dy, vec3 flow) {
  vec3 way = flow / max(length(flow), 0.004) * ${WET_STEP} / float(${STRAND_TILE}) * ${WET};
  root *= ${WET}; dx *= ${WET}; dy *= ${WET};
  vec4 a = textureGrad(uStrands, root + way * 1.5, dx, dy), b = textureGrad(uStrands, root + way * 0.5, dx, dy);
  vec4 c = textureGrad(uStrands, root - way * 0.5, dx, dy), d = textureGrad(uStrands, root - way * 1.5, dx, dy);
  vec4 sum = 0.25 * (a + b + c + d);
  return vec3(smoothstep(0.10, 0.62, sum.b), (c.b + d.b - a.b - b.b) * 0.5, sum.a);
}

/** Up close the coat is made of single hairs. The same hair looked for at a few places along its way becomes a line: 1 on a hair, -1 between two. */
float furWisp(vec3 root, vec3 dx, vec3 dy, vec3 flow) {
  vec3 way = flow / (length(flow) + 1e-5) * ${HAIR_STEP} / float(${STRAND_TILE}) * ${HAIR};
  root *= ${HAIR}; dx *= ${HAIR}; dy *= ${HAIR};
  float sum = 0.0;
  for (int i = 0; i < 8; i++) sum += textureGrad(uStrands, root + way * (3.5 - float(i)), dx, dy).r;
  return clamp((sum * 0.125 - 0.55) * 9.0, -1.0, 1.0);
}
`;

/** Large locks repeat the tufts at this scale. */
const LOCK = '0.33';
/** Sleek and parted places in the wet coat follow the tufts at this scale. */
const PATCH = '0.13';

const FRAGMENT_COVERAGE = /* glsl */ `
  furWet = vFur.w;
  furPowder = 0.0;
  furRelief = 0.0;
  float furPaleMask = smoothstep(0.12, 0.40, diffuseColor.r);
  float furSkinShare = smoothstep(0.0004, 0.003, vFur.y);
#ifdef FUR_SKIN
  // Dry groom selects the skin/fur blend; wet loft affects geometry, not identity.
  furSkinShare = smoothstep(0.0004, 0.003, vFur.y / (1.0 - 0.35 * furWet)) * furPaleMask;
#endif
  float furTone = 0.5;
  vec3 furRoot = vFurRoot / float(${STRAND_TILE});
  vec3 furDx = dFdx(furRoot), furDy = dFdy(furRoot);
  // At the outline a pixel covers a long but narrow strip of the coat. Judged by its width, single hairs stay visible there.
  float furWide = length(furDx), furHigh = length(furDy), furPixel = min(furWide, furHigh) * 2.0;
  furDx *= min(1.0, furPixel / max(furWide, 1e-9));
  furDy *= min(1.0, furPixel / max(furHigh, 1e-9));
  // From afar the gaps between hairs are too fine to look dark.
  furFar = smoothstep(0.0008, 0.0064, furPixel * float(${STRAND_TILE}));
#ifdef FUR_LOCK
  {
    // Softened by hand: the picture's own edge is one texel wide.
    float along = vFurLock.x, a = diffuseColor.a;
    // Small in the picture, a tuft averages with the gaps around it; judged as strictly as up close it would vanish.
    diffuseColor.a = clamp((a - mix(0.42, 0.20, furFar)) / max(min(fwidth(a), 0.4), 0.02) + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.2, along);
    // From afar the thin ends would flicker as single dots.
    diffuseColor.a *= 1.0 - 0.6 * furFar * smoothstep(0.75, 1.0, along);
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    float ux = dFdx(vMapUv.x), uy = dFdy(vMapUv.x), vx = dFdx(along), vy = dFdy(along);
    furTangent = normalize((py * ux - px * uy) * sign(ux * vy - uy * vx + 1e-12) + 1e-9);
    furTone = textureGrad(uStrands, furRoot * ${LOCK}, furDx * ${LOCK}, furDy * ${LOCK}).a;
    // A lock that shows low in the coat lies where the hair around it is short.
    furDepth = clamp(vFurLock.y / ${GUARD}, 0.32, 1.0);
    furTip = max(along, 0.5);
    furThin = along;
    furSkinShare = 1.0;
  }
#else
  furTangent = normalize(vFurHair + 1e-9);
  vec3 furN = normalize(vFurNormal), furV = normalize(vFurEye);
  float furFacing = dot(furN, furV);
  #ifdef FUR_SHELL
  {
    // Bare roots must not draw coincident shells over eyes, lips or pads.
    if (vFur.y <= 0.0004) discard;
    // Use the authored, dry standing height, not world position or a second regional map.
    // Short facial/toe fur remains compact; the longer neck, belly and flank coat separates into locks.
    float longHair = smoothstep(0.006, 0.020, vFur.y / (1.0 - 0.35 * furWet)), clump = longHair * mix(clamp(vFur.z, 0.0, 1.0) * 0.6, 0.55, furWet);
    float undercoatHeight = mix(0.52, 0.38, longHair);
    float undercoatDensity = mix(0.96, 0.86, longHair);
    // Large locks: the same tufts several times wider, drawn out along the hair.
    vec3 bend = vFurFlow * ${LOCK} * 0.4 / float(${STRAND_TILE}), lockDx = furDx * ${LOCK}, lockDy = furDy * ${LOCK};
    vec4 ahead = textureGrad(uStrands, furRoot * ${LOCK} + bend, lockDx, lockDy), behind = textureGrad(uStrands, furRoot * ${LOCK} - bend, lockDx, lockDy), lock = 0.5 * (ahead + behind);
    lock.b = 1.0 - (1.0 - ahead.b) * (1.0 - behind.b);
    // Wet hair sticks together in long points.
    float parted = mix(0.32 + 0.4 * clamp(vFur.z, 0.0, 1.0), 0.55, furWet) * longHair, top = 1.0 - parted * (1.0 - smoothstep(0.1, 0.95, lock.b));
    // Between this layer and the next one further in, the eye passes over the roots of other hairs. Looking for those too makes a few layers look like many.
    // From afar one look is enough, because there the picture is an average anyway.
    int looks = furFar > 0.85 ? 1 : FUR_STEPS;
    float step = 1.0 / (uLayers * float(looks));
    vec3 inward = (vFurFlow * ${BEND} * pow(vFur.x, ${BEND} - 1.0) + (furN * furFacing - furV) * vFur.y / max(furFacing, 0.3)) * step / float(${STRAND_TILE});
    // The layers of short hair lie too close together to draw a hair out to its length.
    inward += vFurFlow / (length(vFurFlow) + 1e-5) * (1.0 - longHair) * 0.0011 / float(${STRAND_TILE});
    // Looking along the coat, the longest of many hairs decides how far it reaches.
    float along = 0.9 * (1.0 - smoothstep(0.0, 0.5, furFacing));
    float alpha = 0.0, hit = vFur.x - 1.0 / uLayers, reached = 1.0;
    vec3 root = furRoot + inward * 0.5;
    for (int i = 0; i < looks; i++) {
      float h = vFur.x - (float(i) + 0.5) * step;
      vec4 reach = furReach(root, furDx, furDy, clump);
      float guardReach = reach.x * top;
      float guardCoverage = clamp(((reach.x + along * reach.y) * top - h) / (2.2 * reach.y * top + 0.06) + 0.5, 0.0, 1.0);
      // A dense undercoat fills gaps between sparse guard hairs without following their deep partings.
      // Reuse the unclumped strand moment, so no additional texture lookup or geometry is needed.
      float underReach = undercoatHeight + 0.12 * (reach.w - 0.5);
      float underCoverage = undercoatDensity * (1.0 - smoothstep(underReach - 0.10, underReach + 0.10, h));
      float a = max(guardCoverage, underCoverage);
      if (a > alpha) { alpha = a; hit = h; furTone = reach.z; reached = max(guardReach, underReach); }
      root += inward;
    }
    if (alpha < 0.02) discard;
    furDepth = clamp(hit, 0.0, 1.0);
    furThin = furDepth;
    furTip = clamp(hit / max(mix(0.5, reached, 0.5), 0.05), 0.0, 1.0);
    furTone = mix(furTone, lock.a, 0.5);
    // Single hairs stand out by their length; from afar they are one surface.
    furTone += (reached - 0.5 * top) * (1.0 - furFar) * 1.2;
    furRelief = (behind.b - ahead.b) * parted;
    // No hair grows on dark skin, such as the lips and the pads.
    diffuseColor.a *= alpha * furSkinShare * smoothstep(0.12, 0.40, diffuseColor.r);
  }
  #else
    // Short hair hides its skin only in part, so there the skin has to look like hair. Without layers it is all there is to see.
    // At the outline the eye looks along the hair, not between it.
    furDepth = uLayers < 0.5 ? 1.0 : mix(mix(0.6, 0.3, furWet), mix(0.6, 0.15, smoothstep(0.1, 0.5, furFacing)), smoothstep(0.004, 0.012, vFur.y));
    furThin = 0.0;
    furTip = furDepth;
  #endif
#endif
  float furMass = 0.72, furBroad = 0.72, furBroadSeen = 0.0;
#if !defined(FUR_LOCK) && defined(USE_AOMAP)
  // From the distance of the game camera only broad locks are left to see. The model brings them, in the shade between the hairs.
  furBroadSeen = furFar * smoothstep(0.004, 0.016, vFur.y / (1.0 - 0.35 * furWet));
  furBroad = smoothstep(0.50, 1.0, texture2D(aoMap, vAoMapUv).r);
  furMass = mix(furMass, furBroad, furBroadSeen);
#endif
  // Water lays most of the coat flat: the shade between the broad locks fades, and only here and there does the hair part into strings.
  furMass = mix(furMass, 0.80, 0.6 * furWet);
  vec3 strings = vec3(1.0, 0.0, 0.5);
  float wisp = 0.0;
#ifndef FUR_LOCK
  if (furFar < 0.95) wisp = furWisp(furRoot, furDx, furDy, vFurFlow) * (1.0 - furFar) * furSkinShare;
#endif
  if (furWet > 0.01 || furSkinShare > 0.5) {
    vec3 hung = furStrings(furRoot, furDx, furDy, vFurFlow);
    float loose = smoothstep(0.001, 0.008, length(vFurFlow) + vFur.y);
#ifndef FUR_LOCK
    // Dry, they are loose wisps that only catch the light a little differently.
    wisp += (hung.x - 0.6) * 1.3 * loose;
    furRelief += hung.y * 0.5 * loose * (1.0 - furWet);
#endif
    strings = mix(strings, hung, furWet * loose);
    float sleek = textureGrad(uStrands, furRoot * ${PATCH} + 0.37, furDx * ${PATCH}, furDy * ${PATCH}).b;
    sleek = furWet * mix(0.05, 0.35, smoothstep(0.25, 0.75, sleek));
    strings = mix(strings, vec3(0.85, 0.0, strings.z), sleek);
    furRelief = furRelief * (1.0 - 0.6 * furWet) + 1.8 * strings.y;
    furTone = mix(furTone, strings.z, 0.6 * furWet);
  }
  // From afar the wet strings are these locks, drawn together.
  strings.x = mix(strings.x, smoothstep(0.05, 0.95, furMass), 0.6 * furBroadSeen);
  wisp = clamp(wisp, -1.0, 1.0);
  furShift = clamp(furTone - 0.5 + 0.25 * wisp, -0.5, 0.5);
  furGuard = smoothstep(0.48, 0.88, furDepth);
  // Only the backs of the wet strings shine, not the partings between them.
  furMassSeen = furMass * mix(1.0, strings.x * strings.x, furWet);
#ifdef FUR_LOCK
  // A thin wet tuft has little surface to shine with.
  furMassSeen = 0.15;
#endif
  // Dense undercoat is warmer and more scattering than translucent guard tips.
  float opticalDepth = (1.0 - furDepth) * mix(1.35, 0.65, furFar);
  furLight = mix(1.0, mix(0.32, 1.0, exp(-opticalDepth)), furSkinShare);
  // Between two locks the eye looks deeper into the coat.
  furLight = clamp(furLight * mix(0.66, 1.11, furMass) * (0.96 + 0.34 * wisp), 0.0, 1.0);
  // Painted colour may be strong; hair scatters light until only a hint of it is left.
  float furPale = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
  diffuseColor.rgb = mix(diffuseColor.rgb, furPale * vec3(1.0, 0.97, 0.91), 0.6 * furSkinShare);
  // Hair is warm at the root and pale at the tip, and no two tufts have quite the same colour.
  vec3 furTint = mix(uRootTint, vec3(0.98, 0.965, 0.935), mix(furGuard, furTip, 0.35));
  // Fade fine variation with pixel footprint; these are linear reflectance multipliers.
  furTint *= (0.96 + 0.08 * furShift * (1.0 - 0.65 * furFar));
  diffuseColor.rgb *= mix(vec3(1.0), furTint * mix(vec3(1.0), mix(vec3(0.70, 0.69, 0.67), vec3(1.10, 1.09, 1.07), strings.x), furWet), furSkinShare);
  // Bare skin gets as dark as the wet hair around it, or it shows as a pale ring around the eyes.
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.75, 0.70), furWet * (1.0 - furSkinShare));
  // Just above the water the coat is soaked, and a little darker still. The band stays narrow, and a swimming polar bear stays nearly white. Water climbs a little further along one lock than along the next; more than a little looks like stripes.
  float furString = mix(strings.x, 0.35 + 0.3 * furBroad, furBroadSeen), furClimb = mix(0.080, 0.045, furString);
  furSoaked = furWet * smoothstep(-furClimb, -0.01, vFurSunk);
  // Out of the water it drains downwards: legs and belly stay soaked the longest.
  furSoaked = max(furSoaked, 0.35 * furWet * furWet * furWet * (1.0 - smoothstep(0.22, 0.52, vFurRoot.y + 0.14 * furString)));
  diffuseColor.rgb *= (1.0 - 0.04 * furWet) * mix(vec3(1.0), vec3(0.78, 0.78, 0.76), furSoaked);
  // Match node optics; card normals are not anatomical normals.
#ifdef FUR_LOCK
  float exposed = 0.55, pale = smoothstep(0.42, 0.90, diffuseColor.a), tip = clamp(vFurLock.x, 0.0, 1.0);
#else
  float exposed = smoothstep(0.15, 0.75, normalize(vFurNormal).y), pale = furPaleMask, tip = furTip;
#ifdef FUR_SKIN
  pale = 1.0; // the skin blend already contains furPaleMask
#endif
#endif
  float patchTone = mix(furTone, 0.5, furFar);
  float furSnow = uSnow * (1.0 - smoothstep(0.02, 0.17, vFurRoot.y)) * smoothstep(0.55, 0.95, tip) * smoothstep(0.40, 0.75, patchTone);
  float powder = uCoatSnow * exposed * smoothstep(0.17, 0.36, vFurRoot.y) * smoothstep(0.35, 0.85, tip) * smoothstep(0.40, 0.72, patchTone);
  furPowder = clamp((furSnow * 0.9 + powder * 0.75) * furSkinShare * pale * (1.0 - furWet), 0.0, 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), furPowder);
#ifndef ALPHA_TO_COVERAGE
  if (diffuseColor.a < 0.5) discard;
#endif
`;

/** Locks lie over one another like shingles: their ends turn down towards the tip, their backs towards the root. */
const FRAGMENT_NORMAL = /* glsl */ `
#ifndef FUR_LOCK
  normal = normalize(normal + (furTangent - normal * dot(furTangent, normal)) * furRelief * furShare * mix(0.9, 0.7, furWet));
#endif
`;

const FRAGMENT_ROUGHNESS = /* glsl */ `
  // Preserve the authored roughness on non-fur regions, including the muzzle and pads.
  float dryFurRoughness = mix(0.94, 0.72, furGuard) + 0.08 * furShift;
  roughnessFactor = mix(roughnessFactor, mix(clamp(mix(dryFurRoughness, mix(0.58, 0.40, furSoaked), furWet), 0.38, 1.0), 0.98, furPowder), furShare);
`;

const FRAGMENT_LIGHT = /* glsl */ `
// Light that is stopped by pale hair is mostly scattered on, not lost: the paler the hair, the lighter and warmer its shade.
// After Jimenez and others, "Practical realtime strategies for accurate indirect occlusion" (2016).
vec3 furScattered(float open, vec3 color) {
  return max(vec3(open), ((open * (2.0404 * color - 0.3324) - 4.7951 * color + 0.6417) * open + 2.7552 * color + 0.6903) * open);
}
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
  float diffuse = wrapped * mix(1.0, across, 0.35);
  // Match TSL: longer grazing paths attenuate buried fibers, not exposed tips.
  float grazing = 1.0 - saturate(nl);
  float directOpen = furLight * (1.0 - (1.0 - furDepth) * (1.0 - furLight) * grazing * grazing * mix(${FUR_DIRECT_OPTICS.grazingNear}, ${FUR_DIRECT_OPTICS.grazingFar}, furFar));
  // Allocate a bounded part of the scattering response to forward transmission instead of adding an emissive rim.
  float against = pow(saturate(dot(-v, l)), 5.0), rim = pow(1.0 - saturate(dot(n, v)), 2.0);
  float transmitted = 0.38 * furThin * mix(0.35, 1.0, furGuard) * (1.0 - 0.6 * furWet) * (1.0 - 0.8 * furPowder) * against * rim;
  vec3 scatter = mix(diffuse * furScattered(directOpen, material.diffuseContribution), vec3(1.0), transmitted);
  reflectedLight.directDiffuse += share * directLight.color * scatter * BRDF_Lambert(material.diffuseContribution);
  // Two directional lobes: broader underfur, more defined guard hair. Opposite light/view has no halfway direction.
  vec3 halfVector = l + v;
  vec3 h = halfVector * inversesqrt(max(dot(halfVector, halfVector), 1e-6));
  float validHalf = step(1e-6, dot(halfVector, halfVector));
  float shift = furShift * 0.20;
  // Same footprint-based highlight filtering as the node material.
  float nearPower = mix(mix(16.0, 36.0, furGuard), 70.0, furWet);
  float primaryPower = mix(nearPower, mix(${FUR_DIRECT_OPTICS.farDryPower.toFixed(1)}, ${FUR_DIRECT_OPTICS.farWetPower.toFixed(1)}, furWet), furFar);
  float primaryScale = sqrt(primaryPower / nearPower);
  float first = furLobe(normalize(t - n * (0.10 + shift)), h, primaryPower), second = furLobe(normalize(t + n * (0.16 + shift)), h, 10.0);
  vec3 shine = vec3(mix(mix(0.024, 0.045, furGuard), 0.075 * mix(3.0 * furMassSeen, 6.0 * furMassSeen, furSoaked), furWet)) * first * primaryScale + material.diffuseContribution * 0.025 * second;
  reflectedLight.directSpecular += share * directLight.color * saturate(nl * 1.4 + 0.25) * directOpen * validHalf * shine * (1.0 - 0.75 * furPowder);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Fur
`;

const FRAGMENT_OCCLUSION = /* glsl */ `
  // Preserve the environment's own colour and exposure, plus the scene-controlled snow bounce.
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), furScattered(mix(mix(0.64, 0.84, furFar), 1.0, 0.5 * furDepth + 0.5 * furTip) * (0.5 + 0.5 * furLight), material.diffuseContribution), furShare);
  // Sunlit snow fills the half of the view below the horizon: an upright flank sees half as much of it as the belly. The sky light does not know about the ground.
  float furDown = 0.5 - 0.5 * inverseTransformDirection(normal, viewMatrix).y;
  reflectedLight.indirectDiffuse += uBounce * furDown * uGround * furScattered(mix(0.35, 1.0, furLight), material.diffuseContribution) * BRDF_Lambert(material.diffuseContribution) * furShare;
  reflectedLight.indirectSpecular *= mix(1.0, mix(mix(mix(0.12, 0.38, furGuard), 0.85, furSoaked), 0.08, furPowder), furShare);
  // A film of water on the hair mirrors the sky where one looks along it.
  float furGraze = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
  reflectedLight.indirectSpecular += irradiance * RECIPROCAL_PI * furShare * furWet * furMassSeen * mix(0.5, 1.0, furSoaked) * (0.012 + 0.32 * furGraze * furGraze * furGraze) * (1.0 - furPowder);
`;

/** Light is lost on its way through the water, so the body fades into it with depth instead of glowing through. */
const FRAGMENT_SUNK = /* glsl */ `
  // The film of water that laps over the hair has the colour of the sea around it, as bright as the light on the bear; deeper down it gets dark.
  if (vFurSunk > -0.012) {
    float lit = clamp(dot(gl_FragColor.rgb, vec3(2.0, 5.0, 1.0)), 0.02, 1.0);
    vec3 sea = lit * mix(vec3(0.002, 0.028, 0.050), vec3(0.040, 0.150, 0.205), exp(-40.0 * max(vFurSunk, 0.0)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(sea, gl_FragColor.rgb * vec3(0.28, 0.50, 0.56), 0.7 * exp(-13.0 * max(vFurSunk, 0.0))), smoothstep(-0.012, 0.010, vFurSunk));
  }
`;

/** Replaces a piece of Three's shader and fails loudly when a new version of Three no longer has it. */
function replace(source: string, find: string, by: string): string {
  if (!source.includes(find)) throw new Error(`Fur: the shader has no ${find}`);
  return source.replace(find, by);
}
const after = (source: string, chunk: string, added: string) => replace(source, `#include <${chunk}>`, `#include <${chunk}>\n${added}`);

/** Turns a standard material into one for hair. Everything else (shadows, fog, tone mapping, skin) stays as Three does it. */
export function furnish(material: MeshStandardMaterial, part: FurPart, uniforms: FurUniforms, steps = 4): void {
  material.defines = { ...material.defines, [`FUR_${part.toUpperCase()}`]: '', FUR_STEPS: steps };
  material.customProgramCacheKey = () => `fur-pb09-${part}-${steps}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    let { vertexShader: v, fragmentShader: f } = shader;
    v = after(v, 'common', VERTEX_PARS);
    v = after(v, 'begin_vertex', VERTEX_ROOT);
    v = after(v, 'project_vertex', VERTEX_VIEW);
    v = replace(v, '#include <shadowmap_vertex>', `${VERTEX_SHADOW}\n#include <shadowmap_vertex>`);
    f = after(f, 'common', `${FRAGMENT_PARS}\nfloat furShare;`);
    f = after(f, 'roughnessmap_fragment', FRAGMENT_ROUGHNESS);
    f = after(f, 'normal_fragment_maps', FRAGMENT_NORMAL);
    f = after(f, 'lights_physical_pars_fragment', FRAGMENT_LIGHT);
    f = replace(f, '#include <alphatest_fragment>', `${FRAGMENT_COVERAGE}\nfurShare = furSkinShare;`);
    f = after(f, 'aomap_fragment', FRAGMENT_OCCLUSION);
    f = after(f, 'opaque_fragment', FRAGMENT_SUNK);
    shader.vertexShader = v;
    shader.fragmentShader = f;
  };
}

/** Draws the shadow of a skin with its coat, without the layers: the skin, moved out to where most hair ends. */
export function furShadow(): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.customProgramCacheKey = () => 'fur-shadow';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = after(after(shader.vertexShader, 'common', 'attribute vec2 uv1;\nattribute vec2 uv2;'), 'begin_vertex',
      `transformed += normal * max(dot(vec3(uv1, uv2.x), normal), 0.0) * ${SHADE};`);
  };
  return material;
}
