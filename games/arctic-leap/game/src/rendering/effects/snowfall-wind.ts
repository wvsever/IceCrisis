import type { Vector2 } from 'three';

/**
 * Cosmetic, world-space horizontal displacement from coherent wind gusts.
 * The integral of two smooth velocity components is bounded and returns to
 * zero on reset. Evaluate once per visible pass, not once per flake.
 * No weather state, wall-clock time, gameplay RNG or accumulated integration.
 */
export function snowfallGust(time: number, out: Vector2): void {
  const along = Math.sin(time * 0.52);
  const cross = Math.sin(time * 0.83 + 0.7) - Math.sin(0.7);
  out.set(0.84 * along - 0.09 * cross, 0.34 * along + 0.22 * cross);
}
