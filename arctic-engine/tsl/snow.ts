/** Shared snow material response in linear light. All state is supplied by the caller. */
import type { Node } from 'three/webgpu';
import { dot, float, floor, fract, fwidth, max, mix, smoothstep, vec2 } from 'three/tsl';

type F = Node<'float'>;
type V2 = Node<'vec2'>;

/**
 * Relative compaction, liquid wetness and resolved dry crystal coverage, all 0–1.
 * Initial DEV coefficients are perceptual PBR approximations, not measured
 * snow density or liquid water content. No baked light or self-emission.
 */
export function snowResponse(compaction: F, wetness: F, facets: F) {
  const crust = compaction.clamp(0, 1), wet = wetness.clamp(0, 1);
  const dryAlbedoScale = mix(float(1), float(0.95), crust);
  const wetAlbedoScale = mix(float(1), float(0.65), wet);
  const baseRoughness = mix(mix(float(0.92), float(0.65), crust), float(0.38), wet);
  const roughness = mix(baseRoughness, float(0.24), facets.clamp(0, 1).mul(wet.oneMinus()).mul(0.8));
  return { dryAlbedoScale, wetAlbedoScale, albedoScale: dryAlbedoScale.mul(wetAlbedoScale), roughness };
}

/**
 * Stable sparse crystal coverage, following the existing landscape viewer's
 * hashed-cell approach. Caller supplies a surface-anchored coordinate in metres.
 * The pixel footprint suppresses unresolved facets before the distance fade.
 * This is a specular microfacet proxy, not resolved individual crystal geometry.
 */
export function snowFacets(at: V2, distanceMetres: F): F {
  const p = at.mul(180), pixel = fwidth(p).toVar();
  const cell = floor(p), seed = fract(cell.mul(vec2(0.1031, 0.11369))).toVar();
  const q = seed.add(dot(seed, seed.yx.add(19.19))).toVar();
  const random = fract(q.x.add(q.y).mul(q.x)).toVar();
  const sparse = random.greaterThan(0.98).select(float(1), float(0));
  const footprint = smoothstep(0.35, 1, max(pixel.x, pixel.y)).oneMinus();
  return sparse.mul(footprint).mul(smoothstep(4, 20, distanceMetres).oneMinus()) as F;
}
