import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, Vector4, type Material, type Mesh, type Object3D } from 'three';
import { createRandom } from '../simulation/math';
import { CONTACT_GLSL, CONTACT_VERTEX_GLSL, type Contact } from './contact';
import { DAYLIGHT, dimmed, type LightProfile } from './light';
import { sunGlsl } from './sky';

const pars = (light: LightProfile) => /* glsl */ `
${sunGlsl(light)}
${CONTACT_GLSL}
uniform sampler2D uSnowRelief;
uniform vec4 uSnowPlace; // shift of the pattern, sine and cosine of the wind on this floe
uniform vec4 uSnowSeam; // direction, offset and width of this floe's own refrozen crack, and how much snow bridges the open ones
varying vec3 vSnowAt;
float snowHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Slope along x and z in xy, height in z, of a pattern that is drawn out along the wind. */
vec3 snowRelief(vec2 p, vec2 scale) {
  vec2 w = vec2(p.x * uSnowPlace.w - p.y * uSnowPlace.z, p.x * uSnowPlace.z + p.y * uSnowPlace.w) * scale + uSnowPlace.xy;
  vec4 t = texture2D(uSnowRelief, w);
  vec2 s = (t.xy - 0.5) * 2.0 * scale;
  return vec3(s.x * uSnowPlace.w + s.y * uSnowPlace.z, -s.x * uSnowPlace.z + s.y * uSnowPlace.w, t.z);
}
float snowShare, snowGlaze, snowBridge, snowFill;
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
  float snowInside = smoothstep(0.02, 0.16, vSnowAt.y) * smoothstep(2.15, 1.75, length(vSnowAt.xz));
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
  float seam = snowShare * (1.0 - snowBridge) * smoothstep(seamWide + seamSoft, seamWide - seamSoft, seamAway) * min(1.0, seamWide / seamSoft);
  // The wind has swept some places down to old, glazed snow.
  snowGlaze = snowShare * smoothstep(0.55, 0.68, 1.12 - snowBroad.z * 0.7 - snowDrift.z * 0.3);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.965), snowShare * 0.45);
  diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.90, 0.935, 0.965), vec3(1.03), snowDrift.z), snowShare);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.76, 0.87), snowGlaze * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.73, 0.85), seam * 0.75);`],
  ['#include <roughnessmap_fragment>', /* glsl */ `
  roughnessFactor = mix(roughnessFactor, 0.34, snowGlaze * 0.8);`],
  ['#include <normal_fragment_maps>', /* glsl */ `
  {
    normal = normalize(mix(normal, mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), snowFill * 0.85));
    vec3 grain = snowRelief(vSnowAt.xz, vec2(2.9, 1.7));
    vec2 slope = (snowDrift.xy * 0.85 + snowBroad.xy * 1.2 + grain.xy * 0.055) * (1.0 - 0.75 * snowGlaze);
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
  float through = smoothstep(0.75, 0.2, abs(iceNormal.y)) * smoothstep(-0.2, 0.8, -dot(iceNormal, SUN));
  reflectedLight.directDiffuse += through * (0.45 + 0.55 * max(dot(iceView, SUN), 0.0)) * vec3(0.05, 0.30, 0.40)${dimmed(light)};
  #ifdef SPARKLE
  {
    // Single crystals that happen to mirror the sun. They fade where a pixel covers more than one.
    vec2 cell = vSnowAt.xz * 140.0;
    float size = max(length(dFdx(cell)), length(dFdy(cell))), near = smoothstep(1.6, 0.5, size);
    if (near > 0.0 && snowShare > 0.1) {
      vec2 id = floor(cell);
      vec3 crystal = normalize(iceNormal + 1.3 * (vec3(snowHash(id), snowHash(id + 17.3), snowHash(id + 41.9)) - 0.5));
      float glint = smoothstep(0.9975, 0.9997, dot(crystal, normalize(SUN - iceView))) * smoothstep(0.5, 0.15, length(cell - id - 0.5));
      reflectedLight.directSpecular += glint * near * snowShare * 2.2 * min(reflectedLight.directDiffuse, vec3(1.0));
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

/** Repeating relief of wind-blown snow: slopes (red, green) and height (blue), from seeded random waves. */
function reliefTexture(size = 256): DataTexture {
  const random = createRandom(77), height = new Float32Array(size * size);
  for (let n = 0; n < 60; n++) {
    const angle = random() * 2 * Math.PI, k = 1 + 26 * random() ** 1.8, a = Math.round(Math.cos(angle) * k), b = Math.round(Math.sin(angle) * k), phase = random() * 2 * Math.PI;
    if (!a && !b) continue;
    const strength = Math.hypot(a, b) ** -1.15;
    // Pointed crests: snow is cut by the wind, not rolled.
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x]! += strength * (1 - Math.abs(Math.sin(Math.PI * (a * x + b * y) / size + phase)) * 1.571);
  }
  const deviation = Math.sqrt(height.reduce((sum, v) => sum + v * v, 0) / height.length), data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]! / deviation;
  const pack = (v: number) => Math.min(255, Math.max(0, Math.round((v * 0.5 + 0.5) * 255)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
    data.set([pack((at(x + 1, y) - at(x - 1, y)) * 1.6), pack((at(x, y + 1) - at(x, y - 1)) * 1.6), pack(at(x, y) / 2.6), 255], (y * size + x) * 4);
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Gives every floe its own wind-blown snow, although floes share two models. Changes only how the surface is lit and coloured, so what is safe to stand on looks the same as before. */
export class Snow {
  private readonly relief = reliefTexture();
  private readonly made: Material[] = [];

  constructor(floes: readonly Object3D[], seed: number, contact: Contact, sparkle: boolean, light: LightProfile = DAYLIGHT) {
    const pieces = fragment(light);
    const random = createRandom(seed ^ 0x5e0);
    for (const floe of floes) {
      const wind = random() * 2 * Math.PI, place = { value: new Vector4(random(), random(), Math.sin(wind), Math.cos(wind)) };
      const seam = { value: new Vector4(random() * Math.PI, 2.6 * random() - 1.3, 0.004 + 0.009 * random() ** 2, 0.2 + 0.6 * random()) };
      floe.traverse((o) => {
        const mesh = o as Mesh, material = mesh.material;
        // The temporary shapes are plain colours and stay so.
        if (!(material instanceof MeshStandardMaterial) || !material.map) return;
        const own = material.clone();
        if (sparkle) own.defines = { ...own.defines, SPARKLE: '' };
        own.customProgramCacheKey = () => `snow ${light.name}`;
        own.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, contact.uniforms, { uSnowRelief: { value: this.relief }, uSnowPlace: place, uSnowSeam: seam });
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
