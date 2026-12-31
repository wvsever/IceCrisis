/** Milliseconds of graphics time in one picture: above the first it gets less sharp if pictures also come late, above the second always, aiming for the third.
 * It gets sharper if it would stay below the last. A picture at 60 per second lasts 16.7. */
const TOO_LONG = 15, FULL = 16.7, AIM = 12.5, ROOM = 14;
/** Milliseconds between two pictures from which the second came late, and how many of those in one decision are more than a hiccup. */
const LATE = 25, HICCUPS = 1;
/** Smallest share of the full width and height. */
const LEAST = 0.6;
const STEP = 0.05;
/** Pictures that one decision is based on, and those left out after a change. */
const SAMPLES = 16, SETTLE = 6;
/** Heavy decisions in a row before it gives way. Graphics cards slow down for a quarter of a second now and then; that is over before less sharpness could help. */
const HEAVY = 2;
/** Milliseconds before the picture may become sharper again. It waits longer each time that turned out to be too early. */
const PATIENCE = 3000, MOST_PATIENCE = 60_000, TOO_EARLY = 10_000;

/**
 * Chooses how many pixels are drawn from how long the graphics card takes, so that a heavy view costs sharpness instead of smoothness.
 * It gives way within a second and recovers slowly: a picture that keeps changing its sharpness is worse than a soft one.
 */
export class Sharpness {
  private times: number[] = [];
  private late = 0;
  private heavy = 0;
  private begun: number | undefined;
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
    this.late = this.heavy = 0;
    this.begun = undefined;
    this.skip = SETTLE;
    this.fullSince = undefined;
  }

  /** Snapshot of policy state for deterministic diagnostics; milliseconds. */
  diagnostics() {
    return { share: this.share, recoveryDelay: this.patience, settlingSamples: this.skip,
      windowSamples: this.times.length };
  }

  /** `time` is the graphics time of one finished picture, `now` the clock and `begun` the clock when the game began to draw it, all in
   * milliseconds. Without `begun` every picture counts as late. True when `share` has changed. */
  measured(time: number, now: number, begun?: number): boolean {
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
    if (begun === undefined || (this.begun !== undefined && begun - this.begun > LATE)) this.late++;
    this.begun = begun;
    this.times.push(time);
    if (this.times.length < SAMPLES) return false;
    const usual = this.times.sort((a, b) => a - b)[SAMPLES >> 1]!;
    // A card that is almost busy but always in time loses nothing by staying sharp. It also lowers its clock until it is almost busy.
    const behind = this.late > HICCUPS;
    this.times = [];
    this.late = 0;
    if (usual > FULL || (usual > TOO_LONG && behind)) {
      this.fullSince = undefined;
      if (this.share <= LEAST || ++this.heavy < HEAVY) return false;
      if (now - this.raised < TOO_EARLY) this.patience = Math.min(MOST_PATIENCE, this.patience * 2);
      // A failed recovery probe is charged once, not once per subsequent drop.
      this.raised = -Infinity;
      return this.change(Math.min(this.share - STEP, this.share * Math.sqrt(AIM / usual)), now);
    }
    this.heavy = 0;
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
    this.heavy = 0;
    this.begun = undefined;
    this.skip = SETTLE;
    this.fullSince = undefined;
    return true;
  }
}
