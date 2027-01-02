/** How fast this computer draws the stage: from the pictures of a run, and measured at a few places with and without the snow. Nothing is sent anywhere; the player can copy the words. */
import { FrameCadence } from '../../../arctic-engine/debug/frame-cadence.ts';
import { Recent, type Spread } from '../../../arctic-engine/gpu/recent.ts';

export interface Measured { /** Metres along the stage. */ s: number; /** Milliseconds until the graphics card had finished a picture, and the same without the snowy ground. */ whole: number; bare: number }
export interface Seen { gpu: string; backend: string; /** Points that were drawn. */ width: number; height: number; /** Steps down from the best picture. */ level: number; light: string; land: boolean;
  /** Why it is this backend. */ reason: string; stage: string; /** Points of the picture for each point of the page, and how many the screen has. */ scale: number; screen: number; /** What drives: keys, touch and the like. */ input: string; /** Seconds until the stage could be driven. */ loaded: number; build: { readonly sha: string; readonly time: string } }
/** A minute of driving, so that one sees whether a phone that gets warm becomes slower. */
export interface Minute { fps: number; p95: number; /** Pictures that took longer than a thirtieth of a second. */ late: number }
const ms = (v: number) => `${v.toFixed(1)} ms`, spread = (s: Spread) => `half within ${ms(s.p50)}, 95% within ${ms(s.p95)}, 99% within ${ms(s.p99)}`;
export const middle = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;

export class Speed {
  private readonly cadence = new FrameCadence(); private readonly done = new Recent(600); private waits = false; places: Measured[] = [];
  /** The minutes that were driven, the last 30 of them. */ readonly minutes: Minute[] = []; private gaps: number[] = []; private sum = 0; private last = 0; private readonly lately = new Recent(60);
  /** A picture was sent off at `now`. `finished`: resolves when the graphics card is through with it. One is followed at a time, so that the measuring costs nothing. */
  picture(now: number, playing: boolean, finished: (() => Promise<unknown>) | null) {
    this.cadence.observe(now, playing); this.minute(now, playing); if (!playing || !finished || this.waits) return;
    this.waits = true; const sent = performance.now(); void finished().then(() => { this.done.add(performance.now() - sent); }, () => {}).finally(() => { this.waits = false; });
  }
  private minute(now: number, playing: boolean) {
    const gap = now - this.last, going = playing && this.last > 0; this.last = playing ? now : 0; if (!going || gap <= 0) return;
    this.lately.add(gap); this.gaps.push(gap); this.sum += gap; if (this.sum < 60_000) return;
    const all = this.gaps.sort((a, b) => a - b); this.minutes.push({ fps: (all.length * 1000) / this.sum, p95: all[Math.ceil(all.length * 0.95) - 1]!, late: all.filter((g) => g > 1000 / 30 + 1).length });
    if (this.minutes.length > 30) this.minutes.shift(); this.gaps = []; this.sum = 0;
  }
  /** For the small panel: what it is now. */
  lines(seen: Seen): string[] {
    const now = this.lately.spread(), done = this.done.spread();
    return [now.samples ? `${Math.round(1000 / now.p50)} FPS, ${ms(now.p50)} (95%: ${ms(now.p95)})` : 'No pictures yet', done.samples ? `Card through after ${ms(done.p50)} (95%: ${ms(done.p95)})` : 'Card: not measured', `${seen.backend}${seen.backend === 'webgpu' ? '' : `: ${seen.reason}`}`, `${seen.width} x ${seen.height}, scale ${seen.scale.toFixed(2)} of ${seen.screen}`, `${seen.stage}, ${seen.light}, ${seen.input}`, `Build ${seen.build.sha.slice(0, 9)} ${seen.build.time.slice(0, 16)}`];
  }
  /** Something to tell: seconds of driving, or places that were measured. */ get any() { return this.places.length > 0 || this.cadence.report().intervals > 120; }
  words(seen: Seen): string {
    const r = this.cadence.report(), done = this.done.spread(), lines = [`Bear Left Rally on ${seen.gpu || 'an unnamed graphics card'} (${seen.backend})`, `${seen.width} x ${seen.height} points, ${seen.level ? `${seen.level} step${seen.level > 1 ? 's' : ''} below` : 'at'} the best picture, ${seen.light}, ${seen.land ? 'with the fjord' : 'without the fjord'}`,
      `${seen.stage}, driven by ${seen.input}, ${seen.scale.toFixed(2)} points for each of the page where the screen has ${seen.screen}, ready after ${seen.loaded.toFixed(1)} s, ${seen.reason}`, `Build ${seen.build.sha}, ${seen.build.time}`];
    if (r.intervals) lines.push(`Between two pictures, over ${Math.round(r.activeIntervalMs / 1000)} s of driving: ${spread(this.cadence.spread())}, longest ${ms(r.longestIntervalMs ?? 0)}. The screen sets the least.`);
    if (done.samples) lines.push(`From sending a picture until the card was through: ${spread(done)}`);
    this.minutes.forEach((m, n) => lines.push(`Minute ${n + 1}${this.minutes.length === 30 ? ' of the last 30' : ''}: ${m.fps.toFixed(1)} FPS, 95% within ${ms(m.p95)}, ${m.late} slower than 30 FPS`));
    for (const p of this.places) lines.push(`At ${Math.round(p.s)} m: ${ms(p.whole)} a picture, ${ms(p.bare)} without the snow, so the snow takes ${ms(Math.max(0, p.whole - p.bare))}`);
    return lines.join('\n');
  }
}
