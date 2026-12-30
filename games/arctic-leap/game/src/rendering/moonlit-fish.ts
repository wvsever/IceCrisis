import { MeshStandardMaterial, type Mesh, type Object3D, type Vector4 } from 'three';
import { WATER_EXTINCTION } from './water-extinction';

/** How far from its middle a floe is still surely snow, and where it has surely ended, in metres. */
export const SNOW: readonly [inside: number, outside: number] = [2.0, 2.6];
/** Height of the snow above the water. */
export const SNOW_HEIGHT = 0.25;
/** Share of its light that a fish keeps in front of snow, where it shows as a dark shape. */
export const SILHOUETTE = 0.38;
/** Colour of the light that wet scales throw back. */
export const SCALES = [0.78, 0.95, 1.0] as const;

/** Everything that makes a fish stand out at night. `floes` holds the place of every floe in x and y. */
export const moonlitFishGlsl = (floes: number, strength: number) => ({
  pars: /* glsl */ `
uniform vec4 uFishFloes[${floes}];
/** 1 where the snow of a floe lies behind this spot of the fish, 0 where there is water or sky. */
float snowBehind() {
  vec3 ray = inverseTransformDirection(-normalize(vViewPosition), viewMatrix);
  vec3 at = cameraPosition + ray * length(vViewPosition);
  if (ray.y > -0.001 || at.y < ${SNOW_HEIGHT.toFixed(2)}) return 0.0;
  vec2 hit = at.xz + ray.xz * (at.y - ${SNOW_HEIGHT.toFixed(2)}) / -ray.y;
  float snow = 0.0;
  for (int i = 0; i < ${floes}; i++) snow = max(snow, 1.0 - smoothstep(${SNOW[0].toFixed(1)}, ${SNOW[1].toFixed(1)}, distance(hit, uFishFloes[i].xy)));
  return snow;
}`,
  light: /* glsl */ `
  float fishSnow = snowBehind();
  // Wet scales throw the light of the sky back, most along the edge. Before snow that would only make the fish vanish.
  totalEmissiveRadiance += vec3(${SCALES.map((c) => c.toFixed(2)).join(', ')}) * ${strength.toFixed(3)} * (0.02 + 0.75 * diffuseColor.rgb + 0.75 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0)) * (1.0 - fishSnow);`,
  shade: /* glsl */ `
  outgoingLight *= mix(1.0, ${SILHOUETTE.toFixed(2)}, fishSnow);`,
});

/** Incident diffuse light through water, measured from the mean water plane.
 * The legacy surface already blends reflected/scattered water over the fish:
 * applying an additional outgoing view path here would double-count that
 * compositing approximation. This is not a traced light or refraction model.
 */
export const FISH_LIGHT_DEPTH_LIMIT = 3;

export function fishIncidentTransmission(worldY: number): number[] {
  const depth = Math.min(FISH_LIGHT_DEPTH_LIMIT, Math.max(0, -worldY));
  return WATER_EXTINCTION.map(coefficient => Math.exp(-coefficient * depth));
}

const waterLightGlsl = /* glsl */ `
  // vViewPosition is the negated view-space position of this skinned fragment.
  vec3 fishWorld = cameraPosition + inverseTransformDirection(-vViewPosition, viewMatrix) * length(vViewPosition);
  float fishDepth = clamp(-fishWorld.y, 0.0, ${FISH_LIGHT_DEPTH_LIMIT.toFixed(1)});
  outgoingLight *= exp(-vec3(${WATER_EXTINCTION.map(c => c.toFixed(2)).join(', ')}) * fishDepth);
`;

/** Apply per-fragment incident attenuation to the legacy fish materials.
 * Use all roots, including unshared diagnostic shapes; shared GLB materials
 * are patched once. The existing night contrast effect remains optional.
 * `moonlitFishNodes` is the counterpart for WebGPU, by night only: by day the
 * node path does not attenuate fish in the water yet.
 */
export function fishWaterLight(fish: readonly Object3D[], floes: readonly Vector4[], strength = 0): void {
  const night = strength > 0 && floes.length > 0 ? moonlitFishGlsl(floes.length, strength) : null;
  const seen = new Set<MeshStandardMaterial>();
  for (const root of fish) root.traverse(o => {
    const { material } = o as Partial<Mesh>;
    for (const candidate of Array.isArray(material) ? material : material ? [material] : []) {
      if (!(candidate instanceof MeshStandardMaterial) || seen.has(candidate)) continue;
      seen.add(candidate);
      candidate.onBeforeCompile = shader => {
        if (night) {
          shader.uniforms.uFishFloes = { value: floes };
          for (const [find, more] of [['#include <common>', night.pars], ['#include <emissivemap_fragment>', night.light]] as const) {
            if (!shader.fragmentShader.includes(find)) throw new Error(`Moonlit fish: the shader has no ${find}`);
            shader.fragmentShader = shader.fragmentShader.replace(find, () => find + more);
          }
        }
        const end = '#include <opaque_fragment>';
        if (!shader.fragmentShader.includes(end)) throw new Error(`Fish water light: the shader has no ${end}`);
        shader.fragmentShader = shader.fragmentShader.replace(end, () => (night?.shade ?? '') + waterLightGlsl + '\n' + end);
      };
      // The night GLSL embeds its strength and floe count, so both belong
      // in the program key; a daylight program needs no floe uniforms.
      candidate.customProgramCacheKey = () => night ? `fish water light night ${floes.length} ${strength.toFixed(3)}` : 'fish water light day';
      candidate.needsUpdate = true;
    }
  });
}

/** Compatibility entry point for the night-specific material tests. */
export function moonlitFish(fish: Object3D, floes: readonly Vector4[], strength: number) {
  fishWaterLight([fish], floes, strength);
}
