import type { Vector2 } from 'three';

/** Shared world-space wind harmonics. The displacement amplitudes are metres,
 * angular frequencies are radians/second; the derivative is metres/second.
 * Provisional cosmetic wind, not an authoritative weather simulation. */
export const WIND_ALONG = { x: 0.84, z: 0.34, frequency: 0.52, phase: 0 } as const;
export const WIND_CROSS = { x: -0.09, z: 0.22, frequency: 0.83, phase: 0.7 } as const;

/** Cosmetic, world-space horizontal displacement from coherent wind gusts.
 * Bounded and returns to zero on reset. Evaluate once per visible pass.
 * No weather state, wall-clock time, gameplay RNG or accumulated integration.
 */
export function snowfallGust(time: number, out: Vector2): void {
  const a = WIND_ALONG, c = WIND_CROSS;
  const along = Math.sin(time * a.frequency + a.phase) - Math.sin(a.phase);
  const cross = Math.sin(time * c.frequency + c.phase) - Math.sin(c.phase);
  out.set(a.x * along + c.x * cross, a.z * along + c.z * cross);
}

/** CPU reference for the instantaneous wind perturbation used by TSL.
 * The airborne pass samples it at birth and holds it for that short lifetime.
 * The analytical drag response preserves the initial event velocity.
 */
export function snowfallGustVelocity(time: number, out: Vector2): void {
  const a = WIND_ALONG, c = WIND_CROSS;
  const along = a.frequency * Math.cos(time * a.frequency + a.phase);
  const cross = c.frequency * Math.cos(time * c.frequency + c.phase);
  out.set(a.x * along + c.x * cross, a.z * along + c.z * cross);
}
