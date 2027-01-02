// First diffuse bounce from a uniform Lambertian ground: L = E * reflectance / pi.
// Radiance is in the same linear RGB units as incident horizontal illuminance.
export function reflectedGroundRadiance(horizontalLux, albedo) {
  if (!Number.isFinite(albedo) || albedo < 0 || albedo > 1) throw new RangeError('ground albedo must be in [0, 1]');
  if (!Array.isArray(horizontalLux) || horizontalLux.length !== 3 || !horizontalLux.every(x => Number.isFinite(x) && x >= 0)) throw new RangeError('horizontal illuminance must be three finite non-negative channels');
  return horizontalLux.map(x => x * albedo / Math.PI);
}
