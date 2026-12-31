/**
 * Length, height and direction of the swell. Decoration only: gameplay water is flat at height zero.
 * The heights add up to less than the 0.18 m between the water and the lip of the ice.
 */
const SWELL = [[23, 0.042, 0.4], [14.5, 0.032, 0.95], [9.1, 0.024, -0.15], [5.9, 0.016, 1.35], [3.7, 0.010, 0.2], [2.3, 0.006, -0.7]] as const;

/** Shared analytical spectrum for CPU and TSL. Units: metres and seconds. */
export const SWELL_COMPONENTS = SWELL.map(([length, amplitude, heading]) => {
  const k = (2 * Math.PI) / length;
  return { kx: Math.sin(heading) * k, kz: Math.cos(heading) * k, omega: Math.sqrt(9.81 * k), amplitude };
});

/** Height of the swell, the same as the shader's, for what floats on it. */
export const swellAt = (x: number, z: number, time: number) => SWELL_COMPONENTS.reduce((sum, { kx, kz, omega, amplitude }) =>
  sum + amplitude * Math.sin(kx * x + kz * z - omega * time), 0);

/** Cosmetic surface height at a world point, matching the ocean mesh's distance fade. */
export const SWELL_FADE = 0.018;
export function waterSurfaceAt(x: number, z: number, time: number, originX: number, originZ: number): number {
  return swellAt(x, z, time) * Math.exp(-Math.hypot(x - originX, z - originZ) * SWELL_FADE);
}
