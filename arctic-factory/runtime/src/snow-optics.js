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
