/**
 * Tells a donut from everything that only looks like one. Pure.
 * A donut is a slide that keeps going round: the truck moves, its tail is out, and the way it goes turns to one side all the time, in a circle that is neither
 * a spin on the spot nor a tour of the car park. What counts is the turn of the way it goes, not of its nose, so a truck that spins on the spot gets nothing.
 */
import { turn } from '../../../../arctic-engine/core/angles.ts';
import { slideOf, speedOf, type Car } from '../../../../arctic-engine/sim/car.ts';

const TAU = Math.PI * 2;
export const LIMITS = {
  /** Metres a second. */ slow: 2.4, /** Radians that the tail has to be out, and the most before it goes backwards. */ out: 0.2, back: 1.75,
  /** Metres from the middle of the circle. */ tight: 1.6, wide: 13, /** Steps of 1/60 s that the slide may fail before the donut ends. */ grace: 21,
} as const;
export interface Drift {
  /** 1 to the left, -1 to the right, 0 when there is none. */ way: number; /** Radians that the way it goes has turned since it began. */ angle: number; /** Full turns that counted. */ turns: number; /** Hundredths for each of those turns, 100 to 200. */ quality: number[];
  /** Steps in a row that were no donut. */ failed: number; /** Heading of the way it went a step ago, or null. */ went: number | null;
  /** Of the turn that is going on: steps, sums of the radius and its square and of the slide, and the box that it stayed in. */ n: number; r: number; rr: number; s: number; box: [number, number, number, number];
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), empty = (): Drift['box'] => [Infinity, Infinity, -Infinity, -Infinity];
export const newDrift = (): Drift => ({ way: 0, angle: 0, turns: 0, quality: [], failed: 0, went: null, n: 0, r: 0, rr: 0, s: 0, box: empty() });
/** What a full turn is worth: an even circle and a tail that is far out, 100 to 200. */
function judged(d: Drift) { const mean = d.r / d.n, uneven = Math.sqrt(Math.max(0, d.rr / d.n - mean * mean)) / mean, even = 1 - clamp((uneven - 0.08) / 0.5, 0, 1), far = clamp((d.s / d.n - 0.3) / 0.6, 0, 1); return Math.round(100 + 60 * even + 40 * far); }

/** One step. `broken`: the truck hit something that did not give way. Says whether a turn was completed, or the donut ended. */
export function turned(d: Drift, c: Car, broken: boolean, dt: number): 'turn' | 'end' | null {
  const speed = speedOf(c), goes = speed > 1 ? Math.atan2(c.vx, c.vz) : null, by = goes === null || d.went === null ? 0 : turn(goes - d.went); d.went = goes;
  // Forwards is `slide` below a right angle; slideOf folds what goes backwards, so that is asked here.
  const ahead = (c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw)) / (speed || 1), slide = Math.acos(clamp(ahead, -1, 1)), way = Math.sign(by), radius = Math.abs(by) > 1e-6 ? (speed * dt) / Math.abs(by) : Infinity;
  const good = !broken && speed > LIMITS.slow && slide > LIMITS.out && slide < LIMITS.back && radius > LIMITS.tight && radius < LIMITS.wide && (!d.way || way === d.way) && Math.sign(slideOf(c)) !== -way;
  if (!d.way) { if (!good) return null; Object.assign(d, newDrift(), { way, went: goes }); }
  if (good) d.failed = 0; else if (broken || ++d.failed > LIMITS.grace) { const went = d.went; Object.assign(d, newDrift(), { went }); return 'end'; }
  if (!good) return null;
  d.angle += Math.abs(by); d.n++; d.r += radius; d.rr += radius * radius; d.s += slide; d.box = [Math.min(d.box[0], c.x), Math.min(d.box[1], c.z), Math.max(d.box[2], c.x), Math.max(d.box[3], c.z)];
  if (d.angle < (d.turns + 1) * TAU) return null;
  // A full turn has to close around one place: a slalom or a long bend does not.
  const [x0, z0, x1, z1] = d.box, wide = Math.max(x1 - x0, z1 - z0), fair = wide > LIMITS.tight * 2 && wide < LIMITS.wide * 2.2, points = judged(d); Object.assign(d, { n: 0, r: 0, rr: 0, s: 0, box: empty() });
  if (!fair) { const went = d.went; Object.assign(d, newDrift(), { went }); return 'end'; }
  d.turns++; d.quality.push(points); return 'turn';
}
