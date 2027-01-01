/** The best run on this computer: the times at the splits and at the finish, in ticks. */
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
