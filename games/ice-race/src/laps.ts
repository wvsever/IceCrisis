import { LAPS, RATE, type Race } from './sim/race.ts';

/**
 * The lap times of every boat, as this browser sees them. The server only tells the time at the finish.
 * It looks once a picture, so it works out when a boat crossed the line from where it was before and after.
 * After a longer gap, such as a page in the background, it does not guess: such a lap has no time.
 */
export class LapBook {
  private readonly from: number[] = [];
  private readonly count: number[] = [];
  private readonly laps: number[][] = [];
  private readonly was: number[] = [];
  private tick = 0;

  hear(race: Race) {
    const { LENGTH } = race.course, gap = race.tick - this.tick;
    for (let n = 0; n < race.boats.length; n++) {
      const b = race.boats[n]!, whole = b.finish ? LAPS : Math.max(0, Math.min(LAPS - 1, Math.floor(b.progress / LENGTH)));
      // Someone who comes in the middle of a lap has no time for it.
      if (this.count[n] === undefined) { this.count[n] = whole; this.from[n] = race.tick > RATE ? -1 : 0; this.laps[n] = []; }
      else if (whole > this.count[n]!) {
        const was = this.was[n]!, part = Math.max(0, Math.min(1, (whole * LENGTH - was) / Math.max(0.01, b.progress - was))), from = this.from[n]!;
        const at = b.finish || (gap > RATE ? -1 : this.tick + Math.max(0, gap) * part);
        this.laps[n]!.push(from >= 0 && at >= 0 && whole === this.count[n]! + 1 ? (at - from) / RATE : 0);
        this.count[n] = whole; this.from[n] = at;
      }
      this.was[n] = b.progress;
    }
    this.tick = race.tick;
  }
  /** In seconds; 0 when that lap has no time. */
  last(boat: number) { return this.laps[boat]?.at(-1) ?? 0; }
  best(boat: number) { const all = (this.laps[boat] ?? []).filter((t) => t); return all.length ? Math.min(...all) : 0; }
}
