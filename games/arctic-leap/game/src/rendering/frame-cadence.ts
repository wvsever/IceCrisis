import { Recent, type Spread } from '../../../../../arctic-engine/gpu/recent.ts';

export interface FrameCadenceReport {
  /** Valid intervals between consecutive active frames over this collector's lifetime. */
  intervals: number;
  activeIntervalMs: number;
  longestIntervalMs: number | null;
  /** Intervals at least twice the immediately preceding interval, within one active segment.
   * Descriptive pacing signal, not a hardware performance target or proof of a GPU stall. */
  relativeSlowdowns: number;
  /** Number of interval pairs eligible for the relative comparison. */
  comparablePairs: number;
  invalidObservations: number;
}

/** Bounded rolling percentiles plus constant-space lifetime counters.
 * Pauses and invalid clocks break continuity; never count idle time as a gameplay stall. */
export class FrameCadence {
  private readonly recent = new Recent(600);
  private last: number | undefined;
  private previous: number | undefined;
  private intervals = 0;
  private elapsed = 0;
  private longest: number | null = null;
  private slowdowns = 0;
  private pairs = 0;
  private invalid = 0;

  observe(now: number, playing: boolean) {
    if (!playing) { this.breakSegment(); return; }
    if (!Number.isFinite(now) || now < 0) {
      this.invalid++;
      this.breakSegment();
      return;
    }
    if (this.last !== undefined) {
      const ms = now - this.last;
      if (!Number.isFinite(ms) || ms <= 0) {
        this.invalid++;
        this.breakSegment();
        return;
      }
      this.recent.add(ms);
      this.intervals++;
      this.elapsed += ms;
      this.longest = Math.max(this.longest ?? 0, ms);
      if (this.previous !== undefined) {
        this.pairs++;
        if (ms / this.previous >= 2) this.slowdowns++;
      }
      this.previous = ms;
    }
    this.last = now;
  }

  private breakSegment() {
    this.last = undefined;
    this.previous = undefined;
  }

  spread(): Spread { return this.recent.spread(); }

  report(): FrameCadenceReport {
    return {
      intervals: this.intervals, activeIntervalMs: this.elapsed, longestIntervalMs: this.longest,
      relativeSlowdowns: this.slowdowns, comparablePairs: this.pairs, invalidObservations: this.invalid,
    };
  }
}
