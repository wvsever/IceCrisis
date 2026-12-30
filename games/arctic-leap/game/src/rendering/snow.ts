import { MeshStandardMaterial, type Material, type Mesh, type Object3D } from 'three';
import { reliefTexture, SNOW_LAYERS, snowPatterns } from './snow-pattern';
import { CONTACT_GLSL, CONTACT_VERTEX_GLSL, type Contact } from './contact';
import { DAYLIGHT, dimmed, type LightProfile } from './light';
import { sunGlsl } from './sky';

const list = (values: readonly number[]) => `vec3(${values.map((v) => v.toFixed(3)).join(', ')})`;
const { drift, cuts, soft, edge, slope } = SNOW_LAYERS;

const pars = (light: LightProfile) => /* glsl */ `
${sunGlsl(light)}
${CONTACT_GLSL}
uniform sampler2D uSnowRelief;
uniform vec4 uSnowPlace; // shift of the pattern, sine and cosine of the wind on this floe
uniform vec4 uSnowSeam; // direction, offset and width of this floe's own refrozen crack, and how much snow bridges the open ones
uniform vec4 uSnowPast; // how much of this floe the wind has swept bare, dirt, how far the sea washes over the rim, and the colour of its ice
varying vec3 vSnowAt;
float snowHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Slope along x and z in xy, height in z, of a pattern that is drawn out along the wind. */
vec3 snowRelief(vec2 p, vec2 scale) {
  vec2 w = vec2(p.x * uSnowPlace.w - p.y * uSnowPlace.z, p.x * uSnowPlace.z + p.y * uSnowPlace.w) * scale + uSnowPlace.xy;
  vec4 t = texture2D(uSnowRelief, w);
  vec2 s = (t.xy - 0.5) * 2.0 * scale;
  return vec3(s.x * uSnowPlace.w + s.y * uSnowPlace.z, -s.x * uSnowPlace.z + s.y * uSnowPlace.w, t.z);
}
float snowShare, snowGlaze, snowBridge, snowFill, snowBare, snowWet, snowHard;
vec2 snowLip, snowCut;
// Conservative maximum local-space pixel footprint, evaluated before any divergent branch.
float snowFootprint(vec2 p) { return max(length(dFdx(p)), length(dFdy(p))); }
float snowResolved(float cellsPerPixel) { return 1.0 - smoothstep(0.25, 0.5, cellsPerPixel); }
`;

/** Where the shader of Three gets something added, and what. Everything after the first line follows the line itself. */
const fragment = (light: LightProfile): readonly (readonly [string, string])[] => [
  ['#include <common>', pars(light)],
  ['#include <map_fragment>', /* glsl */ `
  // Snow lies where the ice is bright and level; cracks and bare walls stay as they are.
  vec3 snowUp = inverseTransformDirection(normalize(vNormal), viewMatrix);
  snowShare = smoothstep(0.42, 0.68, min(diffuseColor.r, diffuseColor.g)) * smoothstep(0.55, 0.85, snowUp.y);
  vec3 snowBroad = snowRelief(vSnowAt.xz, vec2(0.10, 0.17)), snowDrift = snowRelief(vSnowAt.xz + 3.7, vec2(0.62, 0.17));
  // Snow has blown into the open cracks and closed some of them, on every floe in other places. Towards the rim they stay open.
  float snowInside = smoothstep(0.02, 0.16, vSnowAt.y) * (1.0 - smoothstep(1.75, 2.15, length(vSnowAt.xz))) * smoothstep(0.55, 0.85, snowUp.y);
  snowBridge = snowInside * smoothstep(-0.06, 0.06, uSnowSeam.w - snowRelief(vSnowAt.xz + 9.1, vec2(0.13, 0.16)).z);
  // Only the crack itself is filled; the snow around it keeps its own grain.
  snowFill = snowBridge * (1.0 - snowShare);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.90, 0.94), snowFill);
  snowShare = max(snowShare, snowBridge);
  // An old crack that froze shut long ago: a pale blue line, level with the snow.
  float seamAlong = dot(vSnowAt.xz, vec2(-sin(uSnowSeam.x), cos(uSnowSeam.x)));
  float seamAway = abs(dot(vSnowAt.xz, vec2(cos(uSnowSeam.x), sin(uSnowSeam.x))) - uSnowSeam.y - 1.1 * (texture2D(uSnowRelief, vec2(seamAlong * 0.13, uSnowSeam.y)).z - 0.5) - 0.16 * (texture2D(uSnowRelief, vec2(seamAlong * 0.9, uSnowSeam.x)).z - 0.5));
  // It thins out and disappears under the snow here and there.
  float seamWide = uSnowSeam.z * max(0.0, 2.6 * texture2D(uSnowRelief, vec2(seamAlong * 0.23, uSnowSeam.y + 0.4)).z - 0.7), seamSoft = max(fwidth(seamAway), 0.004);
  float seam = snowShare * (1.0 - snowBridge) * (1.0 - smoothstep(seamWide - seamSoft, seamWide + seamSoft, seamAway)) * min(1.0, seamWide / seamSoft);
  // The wind packs snow in layers and cuts them off again: low steps, with hard, greyer snow at their foot and soft, bright snow on top.
  float layer = mix(snowBroad.z, snowDrift.z, ${drift}), layerSoft = max(fwidth(layer), ${edge});
  vec3 layers = smoothstep(${list(cuts)} - layerSoft, ${list(cuts)} + layerSoft, vec3(layer));
  snowHard = snowShare * (1.0 - dot(layers, ${list(soft)}));
  // As wide as a pixel at least, and so much lower: far away the steps fade instead of flickering.
  snowCut = mix(snowBroad.xy, snowDrift.xy, ${drift}) * dot(layers * (1.0 - layers), vec3(4.0)) * min(1.0, ${edge} / layerSoft) * ${slope.toFixed(1)};
  // The wind has swept some places down to old, glazed snow.
  snowGlaze = snowShare * smoothstep(0.55, 0.68, 1.12 - snowBroad.z * 0.7 - snowDrift.z * 0.3);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.965), snowShare * 0.45);
  diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.90, 0.935, 0.965), vec3(1.03), snowDrift.z), snowShare);
  diffuseColor.rgb *= mix(vec3(1.05), vec3(0.56, 0.68, 0.79), snowHard);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.76, 0.87), snowGlaze * 0.7);
  // Every floe has its own past. Where the wind has blown the snow away, old blue ice lies bare, with white healed cracks in it.
  // The wind clears lanes, not round spots, and snow stays lying along the rim, where the edge of the floe has to be clear.
  // Most floes have only one of the histories below. What did not happen to a floe is not worked out for it.
  snowBare = 0.0; snowLip = vec2(0.0);
  if (uSnowPast.x > 0.0) {
    vec3 lanes = snowRelief(vSnowAt.xz + 21.7, vec2(0.40, 0.055)), chips = snowRelief(vSnowAt.xz, vec2(1.7, 0.9));
    float patchy = 0.72 * lanes.z + 0.28 * snowBroad.z;
    float swept = mix(-0.60, 0.55, uSnowPast.x) - patchy - 0.24 * (snowDrift.z - 0.5) - 0.11 * (chips.z - 0.5) - 0.07 * smoothstep(1.9, 2.4, length(vSnowAt.xz));
    // Small bare spots still have some snow on them, or they would look like stains.
    snowBare = snowShare * smoothstep(-0.020, 0.020, swept) * mix(0.15, 1.0, smoothstep(0.0, 0.055, swept));
    vec3 iceHue = mix(vec3(0.25, 0.53, 0.68), vec3(0.36, 0.57, 0.65), uSnowPast.w);
    // The snow ends in a low edge that the wind has cut, and lies as thin as a veil on some of the ice.
    float lip = snowShare * smoothstep(-0.085, -0.02, swept) * (1.0 - smoothstep(-0.02, 0.02, swept));
    snowLip = lip * (lanes.xy * 2.2 + chips.xy * 0.22);
    snowBare *= 1.0 - 0.8 * smoothstep(0.66, 0.76, snowDrift.z + 0.35 * (chips.z - 0.5));
    // One looks into clear ice, so what is in it shifts against its surface: this far for the deepest that one sees.
    vec3 toEye = cameraPosition - vec3(vContactAt.x, vSnowAt.y, vContactAt.y);
    vec2 inward = -vec2(toEye.x * vSnowTurn.y - toEye.z * vSnowTurn.x, toEye.x * vSnowTurn.x + toEye.z * vSnowTurn.y) / max(abs(toEye.y), 0.35 * length(toEye)) * 0.3;
    // Old cracks run nearly straight, in three directions, and fade out here and there. Each is a white sheet that goes down into the ice.
    float healed = 0.0, sheet = 0.0;
    for (int i = 0; i < 3; i++) {
      float turn = uSnowSeam.x + 0.5 + float(i) * 1.15;
      vec2 way = vec2(cos(turn), sin(turn));
      float along = dot(vSnowAt.xz, vec2(-way.y, way.x)), lane = dot(vSnowAt.xz, way) * (0.95 + 0.45 * float(i)) + uSnowPlace.x + 0.5 * (texture2D(uSnowRelief, vec2(along * 0.11, uSnowPlace.y + float(i) * 0.37)).z - 0.5);
      float side = fract(lane) - 0.5, soft = max(fwidth(lane), 0.004), shift = dot(inward, way) * (0.95 + 0.45 * float(i));
      float there = smoothstep(0.36, 0.52, texture2D(uSnowRelief, vec2(along * 0.21 + floor(lane) * 0.31, uSnowSeam.y)).z);
      healed = max(healed, (1.0 - smoothstep(0.004, 0.004 + soft, abs(side))) * min(1.0, 0.02 / soft) * there);
      // Share of the depth at which one sees the sheet here.
      float deep = -side * sign(shift) / max(abs(shift), 0.002);
      sheet = max(sheet, smoothstep(0.0, 0.08, deep) * pow(1.0 - clamp(deep, 0.0, 1.0), 1.6) * there);
    }
    // Clouds of small bubbles froze into the ice well below its surface; between them it is clear and dark.
    float cloud = snowRelief(vSnowAt.xz + inward * 0.8, vec2(0.62, 0.27)).z + 0.9 * (snowRelief(vSnowAt.xz + inward * 0.5, vec2(2.3, 1.3)).z - 0.5);
    vec3 bareIce = mix(iceHue * vec3(0.24, 0.45, 0.50), iceHue * vec3(0.72, 0.84, 0.84), smoothstep(0.22, 0.86, cloud));
    // Only broad lanes are that clear: a small dark spot would look like a hole.
    bareIce = mix(iceHue * vec3(1.3, 1.2, 1.15), bareIce, smoothstep(0.01, 0.13, swept));
    bareIce = mix(bareIce, vec3(0.55, 0.77, 0.86), 0.7 * sheet);
    bareIce = mix(bareIce, vec3(0.88, 0.94, 0.97), 0.9 * healed);
    diffuseColor.rgb = mix(diffuseColor.rgb, bareIce, snowBare);
  }
  // The sea washes over the rim of some floes and leaves grey, wet slush, in tongues of uneven length.
  snowWet = 0.0;
  if (uSnowPast.z > 0.0) {
    float rim = length(vSnowAt.xz) + 0.9 * (snowRelief(vSnowAt.xz + 13.0, vec2(0.24, 0.27)).z - 0.5);
    snowWet = snowShare * uSnowPast.z * smoothstep(2.05, 2.45, rim + 0.25 * uSnowPast.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.65, 0.74), snowWet * 0.7);
  }
  // Sand and dust that came with the ice from the coast lie in streaks and gather where the snow is low.
  // Two patterns that never line up, or their repeats would show.
  if (uSnowPast.y > 0.0) {
    vec2 dustAt = vec2(vSnowAt.x * 0.79 - vSnowAt.z * 0.61, vSnowAt.x * 0.61 + vSnowAt.z * 0.79);
    float dust = uSnowPast.y * snowShare * smoothstep(0.38, 0.66, snowRelief(vSnowAt.xz + 31.0, vec2(0.21, 0.07)).z)
      * smoothstep(0.30, 0.75, 0.6 * snowRelief(vSnowAt.xz + 2.2, vec2(0.83, 0.19)).z + 0.4 * texture2D(uSnowRelief, dustAt * 0.57).z);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.50, 0.40, 0.28), dust * 0.8);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.73, 0.85), seam * 0.75);`],
  ['#include <roughnessmap_fragment>', /* glsl */ `
  roughnessFactor = mix(mix(mix(roughnessFactor, 0.88, snowShare * 0.55), 0.62, snowHard * 0.6), 0.34, snowGlaze * 0.8);
  roughnessFactor = mix(roughnessFactor, 0.27, snowWet * 0.85);
  roughnessFactor = mix(roughnessFactor, 0.16, snowBare * 0.92);`],
  ['#include <normal_fragment_maps>', /* glsl */ `
  {
    normal = normalize(mix(normal, mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), max(snowFill, snowBare) * 0.85));
    vec3 grain = snowRelief(vSnowAt.xz, vec2(2.9, 1.7));
    // The finest shared relief band has 64 cells per tile; use the
    // maximum anisotropic scale (2.9) to fade before undersampling it.
    float grainFade = snowResolved(snowFootprint(vSnowAt.xz) * 185.6);
    vec2 slope = (snowDrift.xy * 0.85 + snowBroad.xy * 1.2 + grain.xy * 0.055 * grainFade * (1.0 + 1.4 * snowHard) + snowCut) * (1.0 - 0.75 * max(snowGlaze, snowWet)) * (1.0 - 0.88 * snowBare) + snowLip;
    // From the floe's own directions to the world's.
    slope = vec2(slope.x * vSnowTurn.y + slope.y * vSnowTurn.x, -slope.x * vSnowTurn.x + slope.y * vSnowTurn.y) + contactRim();
    normal = normalize(normal - mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y) * snowShare);
  }`],
  ['#include <aomap_fragment>', /* glsl */ `
  // What light is left has come through the snow, so it is blue.
  vec3 contact = pow(vec3(contactLight()), vec3(1.25, 1.0, 0.8));
  reflectedLight.directDiffuse *= contact;
  reflectedLight.indirectDiffuse *= contact;
  // Light from the sun that has come through the ice shows on steep faces turned away from it, most where one looks towards the sun.
  vec3 iceNormal = inverseTransformDirection(normal, viewMatrix), iceView = inverseTransformDirection(-geometryViewDir, viewMatrix);
  float through = (1.0 - smoothstep(0.2, 0.75, abs(iceNormal.y))) * smoothstep(-0.2, 0.8, -dot(iceNormal, SUN));
  reflectedLight.directDiffuse += through * (0.45 + 0.55 * max(dot(iceView, SUN), 0.0)) * vec3(0.05, 0.30, 0.40)${dimmed(light)};
  #ifdef SPARKLE
  {
    // Sparse powder crystals; no glints on glazed, washed or exposed ice.
    vec2 cell = vSnowAt.xz * 140.0;
    float size = snowFootprint(cell), near = snowResolved(size);
    float powder = snowShare * (1.0 - max(snowGlaze, max(snowBare, snowWet)));
    vec3 halfVector = SUN - iceView;
    float halfLength = length(halfVector);
    if (near > 0.0 && powder > 0.1 && halfLength > 0.001) {
      vec2 id = floor(cell);
      // Random orientation is attached to the floe, not to the world axes.
      vec3 jitter = vec3(snowHash(id), snowHash(id + 17.3), snowHash(id + 41.9)) - 0.5;
      vec2 localTilt = jitter.xz;
      jitter.xz = vec2(localTilt.x * vSnowTurn.y + localTilt.y * vSnowTurn.x, -localTilt.x * vSnowTurn.x + localTilt.y * vSnowTurn.y);
      vec3 crystal = normalize(iceNormal + 1.3 * jitter);
      // Widen the smooth radial transition with pixel footprint; the
      // complete lobe fades before the crystal lattice is undersampled.
      float radius = length(cell - id - 0.5);
      float coverage = 1.0 - smoothstep(0.15, 0.35 + min(size * 0.3, 0.15), radius);
      float glint = smoothstep(0.9975, 0.9997, dot(crystal, halfVector / halfLength)) * coverage;
      reflectedLight.directSpecular += glint * near * powder * 0.8 * clamp(reflectedLight.directDiffuse, vec3(0.0), vec3(1.0));
    }
  }
  #endif`],
];

const VERTEX: readonly (readonly [string, string])[] = [
  ['#include <common>', `\nvarying vec2 vContactAt, vSnowTurn;\nvarying vec3 vSnowAt;\n${CONTACT_VERTEX_GLSL}`],
  // Floes only drift and turn, so heights are the same in their own space and in the world.
  ['#include <begin_vertex>', '\ntransformed.y = contactYield((modelMatrix * vec4(transformed, 1.0)).xz, transformed.y);'],
  ['#include <project_vertex>', `
vSnowAt = transformed;
vSnowTurn = normalize(vec2(modelMatrix[2].x, modelMatrix[2].z));
vContactAt = (modelMatrix * vec4(transformed, 1.0)).xz;`],
];

function add(source: string, pieces: typeof VERTEX): string {
  for (const [find, more] of pieces) {
    if (!source.includes(find)) throw new Error(`Snow: the shader has no ${find}`);
    source = source.replace(find, () => find + more);
  }
  return source;
}

/** Gives every floe its own wind-blown snow, although several floes share a model. Changes only how the surface is lit and coloured, so what is safe to stand on looks the same as before. */
export class Snow {
  private readonly relief = reliefTexture();
  private readonly made: Material[] = [];

  constructor(floes: readonly Object3D[], seed: number, contact: Contact, sparkle: boolean, light: LightProfile = DAYLIGHT) {
    const pieces = fragment(light);
    const patterns = snowPatterns(seed, floes.length);
    for (const [i, floe] of floes.entries()) {
      const pattern = patterns[i]!, place = { value: pattern.place }, seam = { value: pattern.seam }, past = { value: pattern.past };
      floe.traverse((o) => {
        const mesh = o as Mesh, material = mesh.material;
        // The temporary shapes are plain colours and stay so.
        if (!(material instanceof MeshStandardMaterial) || !material.map) return;
        const own = material.clone();
        if (sparkle) own.defines = { ...own.defines, SPARKLE: '' };
        own.customProgramCacheKey = () => `snow ${light.name}`;
        own.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, contact.uniforms, { uSnowRelief: { value: this.relief }, uSnowPlace: place, uSnowSeam: seam, uSnowPast: past });
          shader.vertexShader = add(shader.vertexShader, VERTEX);
          shader.fragmentShader = add(shader.fragmentShader, pieces);
        };
        mesh.material = own;
        this.made.push(own);
      });
    }
  }

  dispose() {
    this.relief.dispose();
    for (const material of this.made) material.dispose();
  }
}
