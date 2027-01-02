/**
 * How the bear on the terrace makes dinner: it fetches a fish from the crate, cuts and salts it at the table, grills it on the green egg, serves it, and starts again.
 * All of it follows from the time alone, so that it can be checked without a picture. It touches nothing that counts for the score.
 */
import { EGG } from './yard.ts';

type At = readonly [number, number];
/** The middle of the table and of the crates, as in the model of the office, and how high their tops are above the terrace. */
export const TABLE = { x: 1.6, z: 25.4, high: 0.78, wide: 2.2, deep: 1 } as const, CRATE = { x: -5, z: 24.15, high: 0.78, wide: 0.8, deep: 0.6 } as const;
/** Where the grate of the cooker is, above the terrace. */ export const GRATE = 0.9;
/** The pot of soup on its stand, and how high its rim is. */ export const POT = { x: -0.55, z: 24.85, high: 0.86, r: 0.25 } as const;
/** Two bears who help, on the other side of the table and the pot, with their faces to the office: where their hind paws stand. */
export const HELPERS = { cut: [1.2, 24.26], stir: [POT.x, 23.78] } as const satisfies Record<string, At>; export type Job = keyof typeof HELPERS;
/** What a helper does at a moment: how hard it works, 0 to 1, and how far it has looked up, or lifted its spoon to taste. */
export function help(job: Job, time: number): { works: number; up: number } { const long = job === 'cut' ? 8.3 : 12.7, t = time % long, rest = job === 'cut' ? 2.2 : 3, up = ease(Math.min(t, rest - t) / 0.6); return { works: 1 - up, up }; }
export type Task = 'fetch' | 'prepare' | 'grill' | 'serve';
/** Where the hind paws stand for each task. It always works with its face to the yard. */
const STAND: Record<Task, At> = { fetch: [CRATE.x, 25.25], prepare: [TABLE.x, 26.65], grill: [EGG[0], 24.8], serve: [TABLE.x, 26.65] };
/** Round the corner of the table. */ const CORNER: At = [-0.3, 26.55];
const LASTS: Record<Task, number> = { fetch: 4, prepare: 9, grill: 13, serve: 4.5 }, ORDER: readonly Task[] = ['fetch', 'prepare', 'grill', 'serve'];
/** Metres a second on its four paws, and seconds to turn on its hind legs and to go down or up. */ export const PACE = 1.15; const TURN = 0.8, DOWN = 0.7, YARD = Math.PI;
export const PLATES = 3;

/** Where the fish is: in the crate, in the right paw, in the mouth, on the board, the grate or the plate. */ export type Place = 'crate' | 'paw' | 'mouth' | 'board' | 'grate' | 'plate';
export interface Meal {
  readonly task: Task | 'walk'; /** How far it is with that, from 0 to 1. */ readonly done: number;
  readonly x: number; readonly z: number; readonly yaw: number; /** 1 upright, 0 on four paws. */ readonly up: number; /** Metres walked since the start of this walk, and the speed. */ readonly way: number; readonly speed: number;
  readonly fish: Place; /** 0 raw, 1 done. */ readonly cooked: number; /** How many plates are full. */ readonly served: number;
  readonly holds: 'knife' | 'salt' | 'slice' | null;
}
interface Leg { readonly task: Task; readonly lasts: number; readonly path: readonly At[] | null; readonly long: number }
const legs: Leg[] = ORDER.flatMap((task, n) => {
  const a = STAND[task], b = STAND[ORDER[(n + 1) % 4]!], path = [a, CORNER, b], long = path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1]), 0);
  return [{ task, lasts: LASTS[task], path: null, long: 0 }, { task, lasts: 2 * (TURN + DOWN) + long / PACE, path, long }];
});
/** Seconds for one fish. */ export const ROUND = legs.reduce((sum, l) => sum + l.lasts, 0);
/** It is at the grill when a run begins. */ const BEGIN = legs.slice(0, 4).reduce((sum, l) => sum + l.lasts, 1.5);
const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); }, angle = (from: At, to: At) => Math.atan2(to[0] - from[0], to[1] - from[1]);
const turned = (from: number, to: number, u: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * u;

export function meal(time: number): Meal {
  const at = Math.max(0, time) + BEGIN, round = Math.floor(at / ROUND); let t = at - round * ROUND, n = 0; while (n < legs.length - 1 && t >= legs[n]!.lasts) t -= legs[n++]!.lasts;
  const { task, lasts, path, long } = legs[n]!, done = Math.min(1, t / lasts), past = round % PLATES, cooked = n < 4 ? 0 : n > 4 ? 1 : ease((done - 0.1) / 0.8), served = past + (n > 6 || (n === 6 && done > 0.25) ? 1 : 0);
  if (!path) {
    const [x, z] = STAND[task], fish: Place = task === 'fetch' ? (done < 0.4 ? 'crate' : done < 0.8 ? 'paw' : 'mouth') : task === 'prepare' ? (done < 0.08 || done > 0.94 ? 'mouth' : 'board') : task === 'grill' ? (done < 0.07 || done > 0.94 ? 'mouth' : 'grate') : done < 0.25 ? 'mouth' : 'plate';
    const holds = task === 'prepare' ? (done > 0.14 && done < 0.55 ? 'knife' : done > 0.6 && done < 0.88 ? 'salt' : null) : task === 'grill' && done > 0.12 && done < 0.9 ? 'slice' : null;
    return { task, done, x, z, yaw: YARD, up: 1, way: 0, speed: 0, fish, cooked, served, holds };
  }
  // On its hind legs it turns, goes down, walks, stands up and turns back.
  const gone = Math.min(long, Math.max(0, t - TURN - DOWN) * PACE), left = lasts - t, first = Math.hypot(path[1]![0] - path[0]![0], path[1]![1] - path[0]![1]), [a, b, c] = path as [At, At, At], one = angle(a, b), two = angle(b, c);
  const u = gone < first ? gone / first : (gone - first) / (long - first), [p, q] = gone < first ? [a, b] : [b, c], yaw = t < TURN ? turned(YARD, one, ease(t / TURN)) : left < TURN ? turned(two, YARD, ease(1 - left / TURN)) : turned(one, two, ease((gone - first) / 1.2 + 0.5));
  const up = Math.max(1 - ease((t - TURN) / DOWN), 1 - ease((left - TURN) / DOWN));
  return { task: 'walk', done, x: p[0] + (q[0] - p[0]) * u, z: p[1] + (q[1] - p[1]) * u, yaw, up, way: gone, speed: gone > 0 && gone < long ? PACE : 0, fish: n === 7 ? 'plate' : 'mouth', cooked, served, holds: null };
}
