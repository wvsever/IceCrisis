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

export function clearPaneWeight(behind, cloth, signal) {
  return behind.mul(cloth.oneMinus()).mul(signal.oneMinus());
}
