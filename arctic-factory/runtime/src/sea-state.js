// Artistic surface-shading sea states, not measured Beaufort conditions or simulation heights.
export const SEA_STATES = Object.freeze({
  legacy: Object.freeze({ windMin: 0.30, windMax: 1.35, speed: 1, whitecapMax: 0 }),
  calm: Object.freeze({ windMin: 0.12, windMax: 0.55, speed: 0.45, whitecapMax: 0 }),
  moderate: Object.freeze({ windMin: 0.55, windMax: 1.65, speed: 1.2, whitecapMax: 0.09 }),
  storm: Object.freeze({ windMin: 1.25, windMax: 2.5, speed: 1.8, whitecapMax: 0.28 }),
});

export function getSeaState(name) {
  if (typeof name !== 'string' || !Object.hasOwn(SEA_STATES, name))
    throw new RangeError('Unknown sea state');
  return SEA_STATES[name];
}

/** Reuse the existing froth signal and wind envelope. This estimates visible
 * whitecap fraction in deeper water, keeping shallow contact foam independent.
 * Scalar operations work with TSL nodes and the CPU test interpreter.
 */
export function seaWhitecapCoverage(wind, froth, contact, depth, cap, smooth) {
  const energy = smooth(0.75, 2.5, wind);
  const patches = smooth(0.65, 0.90, froth.clamp(0, 1).add(energy.mul(0.22)));
  return energy.mul(patches).mul(smooth(2, 6, depth.max(0)))
    .mul(contact.clamp(0, 1).oneMinus()).mul(cap);
}
