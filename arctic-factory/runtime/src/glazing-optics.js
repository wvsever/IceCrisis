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

/** Subdued wall mottling, not a surrogate for furniture silhouettes. */
export function roomWallShade(noise) {
  return noise.clamp(0, 1).mul(0.10).add(0.90);
}

/** Parameter of the closest point on the visible segment of a non-unit ray.
 * The room intersection is the far endpoint; a lamp behind that wall cannot
 * produce a full-intensity halo by projecting onto an infinite line.
 */
export function roomRayProjection(dot, lengthSquared, end) {
  return dot.div(lengthSquared.max(1e-6)).max(0).min(end.max(0));
}

/** Representative room backing for distant panes, where ray-box details would
 * be subpixel. Closed blinds retain more backing luminance than deep rooms.
 * Artistic approximation, not an optical transmission coefficient.
 */
export function distantRoomMean(clear) {
  return clear.clamp(0, 1).mul(-0.30).add(0.85);
}
