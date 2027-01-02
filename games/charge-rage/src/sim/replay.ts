/** A run as the keys that made it. Whoever has them can work out the score again and need not believe it. Pure. */
import { COUNTDOWN, IDLE, LONG, newRun, step, VERSION, type Keys, type Run } from './run.ts';
import type { Yard } from './yard.ts';

/** `keys`: a number for what was held, and for how many steps, by turns. */
export interface Replay { readonly version: number; readonly seed: number; readonly score: number; readonly keys: readonly number[] }
const WHOLE = COUNTDOWN + LONG, WHEEL = 100, PEDAL = 15;
/** What is held as one number. The rules only ever see what comes back out of it, so a run and its replay are the same. */
export const pack = (k: Keys) => (Math.round(Math.max(-1, Math.min(1, k.wheel)) * WHEEL) + WHEEL) | (Math.round(Math.max(0, Math.min(1, k.gas)) * PEDAL) << 8) | (Math.round(Math.max(0, Math.min(1, k.brake)) * PEDAL) << 12) | (Number(k.hand) << 16) | (Number(k.back) << 17);
export const unpack = (n: number): Keys => ({ ...IDLE, wheel: ((n & 255) - WHEEL) / WHEEL, gas: ((n >> 8) & PEDAL) / PEDAL, brake: ((n >> 12) & PEDAL) / PEDAL, hand: !!((n >> 16) & 1), back: !!((n >> 17) & 1) });
const real = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1 << 18 && ((n as number) & 255) <= 2 * WHEEL;

export class Recorder { readonly keys: number[] = []; add(code: number) { const { keys } = this; if (keys.length && keys[keys.length - 2] === code) keys[keys.length - 1]!++; else keys.push(code, 1); } of = (r: Run): Replay => ({ version: VERSION, seed: r.seed, score: r.score, keys: this.keys }); }

/** Plays it again. Gives the run, or the reason why it does not count. `watch` sees the run after each step. */
export function check(yard: Yard, given: unknown, seed?: number, watch: (r: Run) => void = () => {}): { run: Run } | { wrong: string } {
  const g = given as Partial<Replay> | null; if (!g || typeof g !== 'object' || !Array.isArray(g.keys) || !Number.isInteger(g.score) || !Number.isInteger(g.seed)) return { wrong: 'not a replay' };
  if (g.version !== VERSION) return { wrong: 'of another version of the rules' }; if (seed !== undefined && g.seed !== seed) return { wrong: 'of another day' };
  const { keys } = g; if (keys.length % 2 || keys.length > 2 * WHOLE) return { wrong: 'too long' };
  let steps = 0; for (let n = 0; n < keys.length; n += 2) { const many = keys[n + 1]; if (!real(keys[n]) || !Number.isInteger(many) || many! < 1 || many! > WHOLE) return { wrong: 'keys that do not exist' }; steps += many!; }
  if (steps !== WHOLE) return { wrong: 'not a whole run' };
  const run = newRun(yard, g.seed!); for (let n = 0; n < keys.length; n += 2) { const k = unpack(keys[n]!); for (let m = keys[n + 1]!; m > 0; m--) { step(yard, run, k); watch(run); } }
  return run.score === g.score ? { run } : { wrong: `the keys give ${run.score} points` };
}
/** Writes down the points after each step since the start, to compare another run with. */
export const course = () => { const points: number[] = []; return { points, watch: (r: Run) => { if (r.tick >= 0) points[r.tick] = r.score; } }; };
/** The day, counted from 1970 in UTC: the same yard for everybody. */
export const today = (now = Date.now()) => Math.floor(now / 86_400_000);
