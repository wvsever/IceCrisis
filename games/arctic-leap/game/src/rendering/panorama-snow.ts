import { clamp, lerp } from '../simulation/math';

/** Fade detail between 2 and 4 texels per characteristic feature. Distances
 * are in kilometres in the painted terrain; frequency is a conservative
 * characteristic inverse scale, not a Fourier frequency of the value noise.
 */
export function snowDetailFade(footprintKm: number, frequencyPerKm: number): number {
  const t = clamp((footprintKm * frequencyPerKm - 0.25) / 0.25, 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

/** Bounded relative diffuse reflectance for distant powder, scoured snow and
 * glacial firn. These are artistic proxies, not measured spectral albedos.
 * Broad deposit variation survives downsampling; no emissive sparkle.
 */
export function snowReflectance(compacted: number, firn: number, deposit: number): number {
  const powder = lerp(0.94, 1, clamp(deposit, 0, 1));
  const windSlab = lerp(powder, 0.87, clamp(compacted, 0, 1));
  return lerp(windSlab, 0.91, clamp(firn, 0, 1) * 0.55);
}

/** Blend bounded linear reflectances; full snow must not inherit rock noise. */
export function terrainReflectance(rock: number, snow: number, coverage: number, rockVariation: number, snowVariation: number): number {
  return lerp(clamp(rock * rockVariation, 0, 1), clamp(snow * snowVariation, 0, 1), clamp(coverage, 0, 1));
}
