// DEV reference for Factory water-content recipes. No renderer or gameplay dependency.
// Linear RGB effective extinction in inverse metres; illustrative, not field measurements.
export const WATER_IOR = 1.333;
export const WATER_PROFILES = Object.freeze({
  clear: Object.freeze([0.28, 0.12, 0.09]),
  fjord: Object.freeze([0.85, 0.26, 0.12]),
  harbour: Object.freeze([1.10, 0.65, 0.45]),
});

/** Vertical incident light plus a refracted outgoing ray, over a flat interface.
 * depth is vertical metres; cosine is the air-side viewing cosine in [0, 1].
 * The result is a two-leg optical path, not gameplay depth or a raycast.
 */
export function waterOpticalPath(depth, cosine) {
  if (!Number.isFinite(depth) || depth < 0 || !Number.isFinite(cosine) || cosine < 0 || cosine > 1)
    throw new RangeError('Expected nonnegative finite depth and viewing cosine in [0, 1]');
  const eta = 1 / WATER_IOR;
  const refractedCosine = Math.sqrt(1 - eta * eta * (1 - cosine * cosine));
  const path = depth + depth / refractedCosine;
  if (!Number.isFinite(path)) throw new RangeError('Optical path overflow');
  return path;
}

/** Beer-Lambert reference for the contribution from a submerged surface.
 * Use the shared Arctic Engine absorptionTransmission for runtime shading.
 * This does not model in-scattering, interface reflection or direct sun angle.
 */
export function waterTransmission(profile, depth, cosine) {
  if (!Object.hasOwn(WATER_PROFILES, profile)) throw new RangeError('Unknown water profile');
  const path = waterOpticalPath(depth, cosine);
  return WATER_PROFILES[profile].map(extinction => Math.exp(-extinction * path));
}
