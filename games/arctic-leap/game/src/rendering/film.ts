import { CustomToneMapping, ShaderChunk, type WebGLRenderer } from 'three';
import { DAYLIGHT, type LightProfile } from './light';

/**
 * Turns light into picture colours the way a camera does: bright snow loses its colour gradually and the water does not turn neon.
 * AgX by itself is flat and never reaches white, so contrast and brightness are put back.
 */
export const FILM = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = 1.2 * pow(AgXToneMapping(color), vec3(1.9));
  return min(c, 1.0);
}`;

/** Haze between the camera and something this far away: the same air for floes, icebergs and distant land. */
export const airAt = (distance: string) => `1.0 - exp(-pow(${distance} / 430.0, 1.35))`;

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
