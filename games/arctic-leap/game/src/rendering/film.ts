import { CustomToneMapping, ShaderChunk, type WebGLRenderer } from 'three';
import { DAYLIGHT, type LightProfile } from './light';
import { DAYLIGHT_EXTINCTION } from './shaders/atmosphere';

/** The contrast curve's maximum is 1.2; roll its upper 0.4 into [0.8, 1].
 * These are normalized display-referred values after AgX, not scene radiance. */
export const FILM_SHOULDER = { knee: 0.8, peak: 1.2, width: 0.4, divisor: 0.8 } as const;

/** CPU reference for the peak-preserving highlight shoulder. Input is the
 * nonnegative RGB after the existing contrast curve, not raw HDR radiance. */
export function filmHighlightShoulder(rgb: readonly [number, number, number]): [number, number, number] {
  const peak = Math.max(...rgb);
  const t = Math.min(FILM_SHOULDER.width, Math.max(0, peak - FILM_SHOULDER.knee));
  const reduction = Math.max(0, peak - FILM_SHOULDER.peak) + t * t / FILM_SHOULDER.divisor;
  const scale = 1 - reduction / Math.max(peak, FILM_SHOULDER.knee);
  return [rgb[0] * scale, rgb[1] * scale, rgb[2] * scale];
}

/**
 * Preserve the legacy AgX contrast response through the midtones, then
 * smoothly compress the brightest values instead of clipping each channel.
 * A common RGB scale preserves the chromaticity of the AgX result.
 */
export const FILM = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = 1.2 * pow(clamp(AgXToneMapping(color), 0.0, 1.0), vec3(1.9));
  float peak = max(c.r, max(c.g, c.b));
  float t = clamp(peak - ${FILM_SHOULDER.knee}, 0.0, ${FILM_SHOULDER.width});
  float reduction = max(0.0, peak - ${FILM_SHOULDER.peak}) + t * t / ${FILM_SHOULDER.divisor};
  return c * (1.0 - reduction / max(peak, ${FILM_SHOULDER.knee}));
}`;

/** Haze between the camera and something this far away: the same air for floes, icebergs and distant land. */
export const airAt = (distance: string) => `1.0 - exp(-pow(${distance} / ${DAYLIGHT_EXTINCTION.distance.toFixed(1)}, ${DAYLIGHT_EXTINCTION.exponent}))`;
/** Share of the distance that counts for the air in front of the far icebergs, in both renderers. */
export const BERG_AIR = 0.7;

function put(chunk: 'tonemapping_pars_fragment' | 'fog_fragment' | 'shadowmap_pars_vertex' | 'shadowmap_pars_fragment', find: string, by: string) {
  const source = ShaderChunk[chunk];
  if (source.includes(by)) return;
  if (!source.includes(find)) throw new Error(`Film: ${chunk} of Three has no ${find}`);
  ShaderChunk[chunk] = source.replace(find, by);
}

/** Changes shader text of Three itself, so it has to run before the first picture. */
export function useFilm(renderer: WebGLRenderer, light: LightProfile = DAYLIGHT) {
  put('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', FILM);
  // In a narrow triangle the depth can come out below zero at the middle of a pixel, and a power of that is not a number: one such pixel in the mirror image turns into a black patch on the water.
  put('fog_fragment', 'smoothstep( fogNear, fogFar, vFogDepth )', airAt('max(vFogDepth, 0.0)'));
  // Smoothed edges take a pixel's values from its middle, even where that lies outside a narrow triangle, and then look the shadow up in the wrong place: dark dots.
  const place = 'varying vec4 vDirectionalShadowCoord';
  put('shadowmap_pars_vertex', place, `centroid ${place}`);
  put('shadowmap_pars_fragment', place, `centroid ${place}`);
  renderer.toneMapping = CustomToneMapping;
  renderer.toneMappingExposure = light.exposure;
}
