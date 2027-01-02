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

/** Edge frost reach in metres: restrained at straight edges, deeper at lower
 * corners, at most 12% of the smaller pane dimension. Cold exposure controls
 * actual reach and opacity separately. Inputs are the existing artistic proxy,
 * not measured humidity or temperature.
 */
export function frostBandWidth(shortSide, lowerCorner, grain) {
  return lowerCorner.clamp(0, 1).mul(0.045).add(0.008)
    .mul(grain.clamp(0, 1).mul(0.6).add(0.7))
    .min(shortSide.max(0).mul(0.12));
}

/** Smooth edge-localized coverage with no discontinuity at zero cold exposure.
 * No frost can extend beyond the band; at most 45% of the glass proxy is mixed
 * with the frost colour at any point. Does not imply real optical scattering.
 */
export function edgeFrostCoverage(distance, band, cold, grain) {
  const exposure = cold.clamp(0, 1);
  const reach = band.max(0).mul(exposure);
  const fade = distance.max(0).div(reach.max(1e-6)).clamp(0, 1).oneMinus();
  return fade.mul(fade).mul(grain.clamp(0, 1).mul(0.5).add(0.5)).mul(exposure).mul(0.45);
}

/** Optional artistic moisture film, not a dew-point calculation. A lower-pane
 * preference, subdued grain and frost suppression keep the glass readable.
 * Zero is the unchanged default; maximum haze blend is 0.18.
 */
export function condensationCoverage(amount, eligible, lower, grain, frost) {
  return amount.clamp(0, 1).mul(eligible.clamp(0, 1))
    .mul(lower.clamp(0, 1).mul(0.65).add(0.35))
    .mul(grain.clamp(0, 1).mul(0.4).add(0.6))
    .mul(frost.clamp(0, 1).oneMinus()).mul(0.18);
}

/** Reserved U cell offset for planar round perimeter polygons. */
export const ROUND_PANE_CELL = 64;
export function roundPaneDistance(normalizedRadius, shortSide) {
  return normalizedRadius.clamp(0, 1).oneMinus().mul(shortSide.max(0)).mul(0.5);
}

/** Nominal 4–16–4 mm insulating glazing unit, not measured building data.
 * Two parallel 4 mm sheets displace the emerging ray but leave its direction
 * unchanged. The air cavity contributes no extra displacement relative to air.
 * Multiply this factor by the unit incident ray's tangential components, then
 * subtract from the original entrance point. Snell's law inside the glass:
 * sin(t) = sin(i)/IOR. A cosine floor bounds the grazing-angle approximation.
 * This adjusts only the opaque interior proxy; it does not trace glass meshes.
 */
export const GLASS_SHEET_METRES = 0.004;
export const GLASS_SHEET_COUNT = 2;
export const GLASS_PROXY_MIN_COSINE = 0.15;
export function parallelPaneDisplacementFactor(cosine) {
  const c = cosine.clamp(GLASS_PROXY_MIN_COSINE, 1);
  const transmittedCosine = c.pow(2).oneMinus().mul(-1 / (GLASS_IOR * GLASS_IOR)).add(1).pow(0.5);
  // 1/c - 1/(IOR*cos(t)), written with scalar-node arithmetic.
  return c.pow(-1).add(transmittedCosine.pow(-1).mul(-1 / GLASS_IOR)).mul(GLASS_SHEET_COUNT * GLASS_SHEET_METRES);
}
