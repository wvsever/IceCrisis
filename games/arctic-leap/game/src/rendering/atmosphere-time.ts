/** Sky animation follows authoritative presentation seconds, not wall time.
 * Invalid inputs and reduced motion freeze the atmosphere at its initial state. */
export function atmosphereTime(seconds: number, reducedMotion: boolean): number {
  return reducedMotion || !Number.isFinite(seconds) ? 0 : Math.max(0, seconds);
}
