/** How fast this computer draws the stage: from the pictures of a run, and measured at a few places with and without the snow. Nothing is sent anywhere; the player can copy the words. */
import { FrameCadence } from '../../../arctic-engine/debug/frame-cadence.ts';
import { Recent, type Spread } from '../../../arctic-engine/gpu/recent.ts';

export interface Measured { /** Metres along the stage. */ s: number; /** Milliseconds until the graphics card had finished a picture, and the same without the snowy ground. */ whole: number; bare: number }
export interface Seen { gpu: string; backend: string; /** Points that were drawn. */ width: number; height: number; /** Steps down from the best picture. */ level: number; light: string; land: boolean }
const ms = (v: number) => `${v.toFixed(1)} ms`, spread = (s: Spread) => `half within ${ms(s.p50)}, 95% within ${ms(s.p95)}, 99% within ${ms(s.p99)}`;
export const middle = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;

export class Speed {
  private readonly cadence = new FrameCadence(); private readonly done = new Recent(600); private waits = false; places: Measured[] = [];
  /** A picture was sent off at `now`. `finished`: resolves when the graphics card is through with it. One is followed at a time, so that the measuring costs nothing. */
  picture(now: number, playing: boolean, finished: (() => Promise<unknown>) | null) {
    this.cadence.observe(now, playing); if (!playing || !finished || this.waits) return;
    this.waits = true; const sent = performance.now(); void finished().then(() => { this.done.add(performance.now() - sent); }, () => {}).finally(() => { this.waits = false; });
  }
  /** Something to tell: seconds of driving, or places that were measured. */ get any() { return this.places.length > 0 || this.cadence.report().intervals > 120; }
  words(seen: Seen): string {
    const r = this.cadence.report(), done = this.done.spread(), lines = [`Bear Left Rally on ${seen.gpu || 'an unnamed graphics card'} (${seen.backend})`, `${seen.width} x ${seen.height} points, ${seen.level ? `${seen.level} step${seen.level > 1 ? 's' : ''} below` : 'at'} the best picture, ${seen.light}, ${seen.land ? 'with the fjord' : 'without the fjord'}`];
    if (r.intervals) lines.push(`Between two pictures, over ${Math.round(r.activeIntervalMs / 1000)} s of driving: ${spread(this.cadence.spread())}, longest ${ms(r.longestIntervalMs ?? 0)}. The screen sets the least.`);
    if (done.samples) lines.push(`From sending a picture until the card was through: ${spread(done)}`);
    for (const p of this.places) lines.push(`At ${Math.round(p.s)} m: ${ms(p.whole)} a picture, ${ms(p.bare)} without the snow, so the snow takes ${ms(Math.max(0, p.whole - p.bare))}`);
    return lines.join('\n');
  }
}
