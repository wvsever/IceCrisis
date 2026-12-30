/** Milliseconds of graphics time in one picture: above the first it gets less sharp, aiming for the second. It gets sharper if it would stay below the third. A picture at 60 per second lasts 16.7. */
const TOO_LONG = 15, AIM = 12.5, ROOM = 14;
/** Smallest share of the full width and height. */
const LEAST = 0.6;
const STEP = 0.05;
/** Pictures that one decision is based on, and those left out after a change. */
const SAMPLES = 16, SETTLE = 6;
/** Milliseconds before the picture may become sharper again. It waits longer each time that turned out to be too early. */
const PATIENCE = 3000, MOST_PATIENCE = 60_000, TOO_EARLY = 10_000;

/**
 * Chooses how many pixels are drawn from how long the graphics card takes, so that a heavy view costs sharpness instead of smoothness.
 * It gives way at once and recovers slowly: a picture that keeps changing its sharpness is worse than a soft one.
 */
export class Sharpness {
  private times: number[] = [];
  private skip = SETTLE;
  private changed = -Infinity;
  private raised = -Infinity;
  private patience = PATIENCE;
  private lastValid: number | undefined;
  private fullSince: number | undefined;
  /** Share of the full width and height that should be drawn. */
  share = 1;

  /** A different render or canvas size is a different workload. Keep policy
   * and selected share, but never mix the previous measurement window. */
  resetMeasurements() {
    this.times = [];
    this.skip = SETTLE;
    this.fullSince = undefined;
  }

  /** Snapshot of policy state for deterministic diagnostics; milliseconds. */
  diagnostics() {
    return { share: this.share, recoveryDelay: this.patience, settlingSamples: this.skip,
      windowSamples: this.times.length };
  }

  /** `time` is the graphics time of one finished picture, `now` the clock, both in milliseconds. True when `share` has changed. */
  measured(time: number, now: number): boolean {
    if (!Number.isFinite(time) || time <= 0 || !Number.isFinite(now)) return false;
    if (this.lastValid !== undefined) {
      if (now < this.lastValid) return false;
      if (now - this.lastValid > PATIENCE) {
        // Missing timestamps are not evidence of spare GPU capacity. Do not
        // combine samples across a long gap or spend cooldown while blind.
        this.resetMeasurements();
        if (this.share < 1) this.changed = now;
        this.raised = -Infinity;
      }
    }
    this.lastValid = now;
    if (this.skip > 0) { this.skip--; return false; }
    this.times.push(time);
    if (this.times.length < SAMPLES) return false;
    const usual = this.times.sort((a, b) => a - b)[SAMPLES >> 1]!;
    this.times = [];
    if (usual > TOO_LONG) {
      this.fullSince = undefined;
      if (this.share <= LEAST) return false;
      if (now - this.raised < TOO_EARLY) this.patience = Math.min(MOST_PATIENCE, this.patience * 2);
      // A failed recovery probe is charged once, not once per subsequent drop.
      this.raised = -Infinity;
      return this.change(Math.min(this.share - STEP, this.share * Math.sqrt(AIM / usual)), now);
    }
    if (this.share >= 1) {
      // A long, continuously observed healthy full-resolution period forgives
      // earlier failed probes. Keep the existing maximum patience as the horizon.
      if (usual <= ROOM) {
        this.fullSince ??= now;
        if (now - this.fullSince >= MOST_PATIENCE) this.patience = PATIENCE;
      } else this.fullSince = undefined;
      return false;
    }
    const sharper = Math.min(1, this.share + 2 * STEP);
    // With time to spare the card lowers its clock, so more pixels take less extra time than their number suggests.
    if (now - this.changed < this.patience || (usual * sharper) / this.share > ROOM) return false;
    this.raised = now;
    return this.change(sharper, now);
  }

  private change(share: number, now: number) {
    // Whole steps, rounded down; the small addition is for shares like 0.7 that are not exact.
    this.share = Math.max(LEAST, Math.floor(share / STEP + 1e-6) * STEP);
    this.changed = now;
    this.skip = SETTLE;
    this.fullSince = undefined;
    return true;
  }
}
