/** One step down in sharpness. */
const STEP = 0.84;
/** A picture that takes longer, in seconds, is slow; one that takes less than the second number leaves room for more points. */
const SLOW = 0.026, QUICK = 0.019;

/**
 * How many points the picture has, as a part of each side. It goes down while pictures come too slowly, and up again once they come quickly:
 * the first seconds with new shaders can be several times as slow as what follows. Each time that going up turns out to be too much it waits longer before the next try, so that it settles.
 */
export class Sharpness {
  part = 1;
  private steps = 0; private slow = 0; private quick = 0; private wait = 4; private since = Infinity;
  /** Once for each picture, with the seconds it took. True if `part` changed. */
  pass(seconds: number): boolean {
    this.since += seconds; this.slow = Math.max(0, this.slow + (seconds > SLOW ? seconds : -seconds * 2)); this.quick = seconds < QUICK ? this.quick + seconds : Math.max(0, this.quick - seconds * 2);
    if (this.slow > 2.5 && this.steps < 4) { if (this.since < 15) this.wait = Math.min(this.wait * 3, 300); return this.to(this.steps + 1, Infinity); }
    if (this.quick > this.wait && this.steps > 0) return this.to(this.steps - 1, 0);
    return false;
  }
  private to(steps: number, since: number): true { this.steps = steps; this.part = STEP ** steps; this.slow = this.quick = 0; this.since = since; return true; }
}
