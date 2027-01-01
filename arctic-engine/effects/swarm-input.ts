/** CPU-side admission for GPU particle pools. No particle state is read back. */
export function particleCapacity(native: number, fallback: number, whole: boolean): number {
  const valid = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 0x7fffffff;
  if (!valid(native) || !valid(fallback) || fallback > native) throw new RangeError('Invalid particle pool capacity');
  return whole ? fallback : native;
}

/** Admit only whole particles; malformed cosmetic input never poisons GPU indices. */
export function emissionCount(requested: number, available: number): number {
  if (!Number.isFinite(requested) || requested <= 0 || !Number.isSafeInteger(available) || available <= 0) return 0;
  return Math.min(Math.floor(requested), available);
}

/** One deterministic salt per nonempty emission batch, independent of idle frames. */
export function nextParticleSeed(previous: number): number {
  return (Math.imul(previous, 1664525) + 1013904223) >>> 1;
}
