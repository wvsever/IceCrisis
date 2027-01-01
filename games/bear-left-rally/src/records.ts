/** The best run on this computer: the times at the splits and at the finish, in ticks, and the tape of it. */
import { Tape } from './sim/tape.ts';
import type { Run } from './sim/rally.ts';
export interface Best { splits: readonly number[]; finish: number }
const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
/** What was kept, or null when it cannot be trusted. `splits`: how many the stage has. */
export function read(text: string | null, splits: number): Best | null {
  try { const v = JSON.parse(text ?? 'null') as Partial<Best> | null; return v && whole(v.finish) && Array.isArray(v.splits) && v.splits.length === splits && v.splits.every(whole) ? { finish: v.finish, splits: v.splits } : null; } catch { return null; }
}
export const better = (r: Pick<Run, 'finish' | 'splits'>, best: Best | null): r is { finish: number; splits: number[] } => r.finish !== null && (!best || r.finish < best.finish);
/** A difference as it is read on a clock: -0:01.20. */
export const signed = (ticks: number, time: (t: number) => string) => `${ticks <= 0 ? '-' : '+'}${time(ticks)}`;
/** The same in seconds, for while driving: -1.2. */
export const gapOf = (ticks: number, rate: number) => { const s = Math.round((ticks / rate) * 10) / 10; return `${s > 0 ? '+' : s < 0 ? '-' : '±'}${Math.abs(s).toFixed(1)}`; };

/** A tape as words to keep: the rules it was driven with, the time it reached, and the steps. */
export function packed(tape: Tape, rules: string, finish: number) { let text = ''; const { data } = tape; for (let n = 0; n < data.length; n += 8192) text += String.fromCharCode(...data.subarray(n, n + 8192)); return `${rules}:${finish}:${btoa(text)}`; }
/** The tape, or null when it is broken, of other rules, or not of the best time. */
export function unpacked(text: string | null, rules: string, finish: number | undefined): Tape | null {
  const [had, time, steps] = (text ?? '').split(':'); if (had !== rules || !steps || finish === undefined || Number(time) !== finish) return null;
  try { const raw = atob(steps); return raw.length % 3 ? null : new Tape(Uint8Array.from(raw, (c) => c.charCodeAt(0)), raw.length); } catch { return null; }
}

export const MEDALS = ['gold', 'silver', 'bronze'] as const; export type Medal = (typeof MEDALS)[number];
/** The medal for a time, or null. `medals`: the slowest time for each, in ticks. */
export const medalOf = (finish: number, medals: readonly [number, number, number]): Medal | null => MEDALS[medals.findIndex((m) => finish <= m)] ?? null;
