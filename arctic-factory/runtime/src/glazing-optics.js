/** Optical approximation for the existing packed structure material.
 * Same IOR and four-interface Schlick transmission as Arctic Engine built/glazing.ts.
 * These functions operate on scalar TSL nodes, not a second rendering pipeline.
 * No ray tracing, refraction or real transparent geometry is implied.
 */
export const GLASS_IOR = 1.5;
export const GLASS_F0 = ((GLASS_IOR - 1) / (GLASS_IOR + 1)) ** 2;
// Linear-light artistic backing floor, not a measured optical property.
export const GLASS_BACKING_FLOOR = 0.12;
export const GLASS_BACKING_NEUTRAL_SHARE = 0.85;

export function glazingTransmission(cosine) {
  const reflection = cosine.clamp(0, 1).oneMinus().pow(5).mul(1 - GLASS_F0).add(GLASS_F0);
  return reflection.oneMinus().div(reflection.mul(3).add(1));
}

// Artistic maximum slope coefficients; normalized pane coordinates are in [-0.5, 0.5].
export const GLASS_LEAF_TILT = 0.012;
export const GLASS_PANE_BULGE = 0.012;
export const GLASS_MACRO_TILT = 0.005;

// A blind is a backing behind the pane; only lamps/signals bypass window optics.
export function paneOpticalWeight(behind, signal) {
  return behind.mul(signal.oneMinus());
}

export function clearPaneWeight(behind, cloth, signal) {
  return paneOpticalWeight(behind, signal).mul(cloth.oneMinus());
}

export function paneDistortionScale(optical, legacy, window) {
  return optical.mul(window - legacy).add(legacy);
}
