import { LAUNCH_SEED, type CourseProfile } from '../world/generate';

/** A journey is one crossing after the other. It ends when the energy runs out; points and the streak go along. */
export interface Journey {
  /** 1 is the course of a launch. */
  readonly crossing: number;
  /** Points of the crossings before this one. */
  readonly points: number;
  /** Fish caught in a row before this crossing. */
  readonly streak: number;
}
export const FIRST: Journey = { crossing: 1, points: 0, streak: 0 };

/** How much faster the ice drifts and turns: a little more with every crossing. */
export const FASTEST = 1.6;
export const paceOf = (crossing: number) => Math.min(FASTEST, Math.round(10 + Math.max(1, crossing) - 1) / 10);

/** Seeds of `varied-v3` whose courses stay possible at every pace of a journey. So a journey never comes to a course that cannot be crossed. `VITE_JOURNEY=all npx vitest run tests/journey.test.ts` checks them all. */
export const SEEDS = [1, 10, 12, 13, 14, 15, 16, 17, 31, 41, 42, 44, 46, 49, 52, 57, 59, 63, 66, 67, 69, 70, 74, 77, 80, 81, 84, 88, 89, 90, 93, 94, 99, 102, 103, 104] as const;
/** Everyone gets the same crossings in the same order, so results can be compared. */
export const crossingCourse = (crossing: number): { seed: number; course: CourseProfile } =>
  ({ seed: crossing <= 1 ? LAUNCH_SEED : SEEDS[(crossing - 2) % SEEDS.length]!, course: 'varied-v3' });

/** How much faster the water takes energy: a little more with every crossing. */
export const COLDEST = 1.5;
export const coldOf = (crossing: number) => Math.min(COLDEST, 1 + 0.1 * (Math.max(1, crossing) - 1));

/** The next crossing after this one has been finished. */
export const onwards = (now: Journey, score: { readonly points: number; readonly streak: number }): Journey =>
  ({ crossing: now.crossing + 1, points: now.points + score.points, streak: score.streak });

export interface Best { readonly points: number; readonly crossings: number }
const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
/** What the browser kept, or null when that is nothing of use. */
export function readBest(text: string | null): Best | null {
  try {
    const v = JSON.parse(text ?? 'null') as Partial<Best> | null;
    return v && whole(v.points) && whole(v.crossings) ? { points: v.points, crossings: v.crossings } : null;
  } catch { return null; }
}
/** The better of each, so a long journey with few fish still counts. */
export const better = (best: Best | null, now: Best): Best =>
  ({ points: Math.max(best?.points ?? 0, now.points), crossings: Math.max(best?.crossings ?? 0, now.crossings) });
