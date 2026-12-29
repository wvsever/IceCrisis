/** Separate browser simulation cadence from admitted presentation cadence.
 * The existing wall-clock stall clamp applies to both, independently.
 * GPU admission is deliberately not an input to steady-state tick().
 */
export class FrameClock {
  private lastTick = 0;
  private lastPresentation = 0;

  reset(now: number) {
    this.lastTick = this.lastPresentation = now;
  }

  /** Call on every browser frame, including frames skipped by the GPU.
   * During exclusive startup, discard compilation time instead of catching up.
   */
  tick(now: number, starting = false): number {
    const elapsed = this.elapsed(now, this.lastTick);
    this.lastTick = now;
    if (starting) {
      this.lastPresentation = now;
      return 0;
    }
    return elapsed;
  }

  /** Call only when actually preparing a presentation. */
  present(now: number): number {
    const elapsed = this.elapsed(now, this.lastPresentation);
    this.lastPresentation = now;
    return elapsed;
  }

  private elapsed(now: number, last: number) {
    return Math.min(0.25, Math.max(0, (now - last) / 1000));
  }
}
