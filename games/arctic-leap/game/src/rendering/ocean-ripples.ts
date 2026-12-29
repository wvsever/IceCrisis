import type { QualityName } from './quality';

/** Fragment-only slope bands. Wavelengths and speeds are in SI units.
 * Each band's maximum slope is amplitude * wave number; no geometry moves.
 * Distance fades bound detail LOD; a phase-footprint filter additionally
 * suppresses bands approaching the pixel sampling limit.
 */
const bands = [
  [1.4, 0.021, 0.85, 0.2, 55],
  [0.83, 0.012, 1.48, 1.7, 42],
  [0.49, 0.007, 0.17, 3.2, 28],
  [0.31, 0.0045, 1.14, 4.4, 20],
  [0.22, 0.003, -0.52, 0.9, 14],
  [0.15, 0.002, 0.63, 2.8, 10],
  [0.10, 0.0012, 1.85, 5.2, 7],
  [0.071, 0.0008, 0.38, 3.9, 5],
  [0.052, 0.0005, -0.23, 1.2, 3.5],
] as const;

export const RIPPLE_COUNTS: Readonly<Record<QualityName, number>> = { low: 3, medium: 6, high: 9 };
export const RIPPLE_BANDS = bands.map(([wavelength, amplitude, heading, phase, reach]) => {
  const k = 2 * Math.PI / wavelength;
  // Gravity-capillary dispersion for cold water; angular frequency in rad/s.
  return { kx: k * Math.sin(heading), kz: k * Math.cos(heading),
    omega: Math.sqrt(9.81 * k + 0.000075 * k ** 3), amplitude, phase, reach };
});

/** Conservative phase footprint (radians per pixel). Fade from four
 * samples per wavelength to the two-sample Nyquist limit. Using the
 * sum of absolute directional derivatives conservatively handles diagonals.
 */
export const RIPPLE_FILTER_START = Math.PI / 2;
export const RIPPLE_FILTER_END = Math.PI;

export function rippleFootprintWeight(phaseDx: number, phaseDy: number) {
  const phaseSpan = Math.abs(phaseDx) + Math.abs(phaseDy);
  const t = Math.max(0, Math.min(1, (phaseSpan - RIPPLE_FILTER_START) / (RIPPLE_FILTER_END - RIPPLE_FILTER_START)));
  return 1 - t * t * (3 - 2 * t);
}

/** CPU reference for diagnostic fixtures only; gameplay never consumes ripples.
 * Optional screen-space world-coordinate gradients are in metres per pixel.
 * With no gradients the historical distance-only reference is preserved.
 */
export function rippleSlopeAt(x: number, z: number, time: number, distance: number, quality: QualityName,
  footprint?: { dx: readonly [number, number]; dy: readonly [number, number] }) {
  let sx = 0, sz = 0;
  for (const w of RIPPLE_BANDS.slice(0, RIPPLE_COUNTS[quality])) {
    const t = Math.max(0, Math.min(1, (distance - w.reach * 0.45) / (w.reach * 0.55)));
    const fade = 1 - t * t * (3 - 2 * t);
    const filter = footprint ? rippleFootprintWeight(
      w.kx * footprint.dx[0] + w.kz * footprint.dx[1],
      w.kx * footprint.dy[0] + w.kz * footprint.dy[1]) : 1;
    const gradient = w.amplitude * Math.cos(w.kx * x + w.kz * z - w.omega * time + w.phase) * fade * filter;
    sx += gradient * w.kx;
    sz += gradient * w.kz;
  }
  return { sx, sz };
}
