/** Artistic DEV response for snow state, shared by scalar tests and the TSL material.
 * Inputs are normalized compaction and liquid wetness. Wet albedo and roughness
 * are handled by the existing wetten() material recipe, not applied twice here.
 */
export function snowStateFactors(compaction, wetness, interpolate = (a, b, t) => a + (b - a) * t) {
  return {
    albedo: interpolate(1, 0.91, compaction),
    roughnessReduction: interpolate(0, 0.12, compaction),
    relief: interpolate(interpolate(1, 0.62, compaction), 0.40, wetness),
    glint: interpolate(interpolate(1, 0.35, compaction), 0.10, wetness),
  };
}

/** Divide the existing visual slush coverage into surviving snow and liquid film.
 * Inputs are in [0, 1]; coverage is snow availability, not measured snow mass.
 * The two weights sum to saturation and leave dry ice unchanged.
 */
export function slushSurfaceWeights(coverage, saturation, grains, interpolate = (a, b, t) => a + (b - a) * t) {
  const share = interpolate(0, grains, coverage);
  return { clods: interpolate(0, saturation, share), liquid: interpolate(saturation, 0, share) };
}

/** Existing sea-ice roughness distinguishes clear windows from frosty crust.
 * Scale relative optical path and diffuse scattering only on exposed dry tops.
 * Coefficients are artistic, not a measured brine/bubble transport model.
 */
export function seaIceOpticalFactors(clarity, exposure, interpolate = (a, b, t) => a + (b - a) * t) {
  return {
    pathScale: interpolate(1, interpolate(0.80, 1.35, clarity), exposure),
    scatterScale: interpolate(1, interpolate(1.05, 0.72, clarity), exposure),
  };
}

/** Artistic frozen-runoff coverage from existing local frost and eligible edge runoff.
 * Both inputs are normalized; no frost cue means no new glaze.
 */
export function frozenRunoffCoverage(frost, runoff, interpolate = (a, b, t) => a + (b - a) * t) {
  return interpolate(0, interpolate(0, 0.45, frost), runoff);
}
