import { LENGTH, pointAt } from './track.ts';

/** Leaping fish. Where they are follows from the tick alone, so the server and all browsers see the same leap. */
const LEAP = 84, PERIOD = 112, HEIGHT = 2.4;
/** How long a caught fish stays away, in ticks. */
export const FISH_AWAY = 240;
/** How near the bear a fish has to pass, seen from above. */
export const REACH = 1.9;
/** How much further the bear in the last place reaches than the one in front. */
export const SPREAD = 1.4;
/** Two fish at each of these places on the lap, one left and one right of the middle. */
export const FISH = [0.035, 0.095, 0.145, 0.225, 0.305, 0.385, 0.47, 0.54, 0.62, 0.675, 0.78, 0.83, 0.95].flatMap((part, n) => [-4.5, 4.5].map((side, k) => {
  const s = part * LENGTH, a = pointAt(s - 1.5, side - 2.6), b = pointAt(s + 1.5, side + 2.6);
  // While one of the two is under water, the other one is in the air.
  return { s, side, a, b, shift: n * 47 + k * (PERIOD / 2) };
}));

export interface Leap { x: number; y: number; z: number; /** Direction it swims in. */ yaw: number; /** Up is positive. */ pitch: number; /** 0 to 1 through the leap. */ part: number; /** Tick at which it left the water. */ from: number }
/** Where a fish is at a tick, or null while it is under water. */
export function leapAt(n: number, tick: number): Leap | null {
  const f = FISH[n]!, t = tick + f.shift, round = Math.floor(t / PERIOD), phase = t - round * PERIOD;
  if (phase >= LEAP) return null;
  // It leaps back the way it came.
  const back = round % 2 !== 0, from = back ? f.b : f.a, to = back ? f.a : f.b, part = phase / LEAP, dx = to.x - from.x, dz = to.z - from.z;
  return {
    x: from.x + dx * part, y: 4 * HEIGHT * part * (1 - part), z: from.z + dz * part, yaw: Math.atan2(dx, dz),
    pitch: Math.atan2(4 * HEIGHT * (1 - 2 * part), Math.hypot(dx, dz)), part, from: tick - phase,
  };
}
/** The next leap: where the water stirs, and how many ticks from now. */
export function nextLeap(n: number, tick: number) {
  const f = FISH[n]!, t = tick + f.shift, round = Math.floor(t / PERIOD) + 1;
  return { at: round % 2 !== 0 ? f.b : f.a, wait: round * PERIOD - t };
}
/** Whether a fish is there for a leap that began at a tick; `away` is the tick until which it stays away. */
export const isThere = (from: number, away: number) => from >= away;
