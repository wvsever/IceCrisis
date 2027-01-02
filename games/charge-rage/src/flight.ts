/** The way of the camera from the roof of the office, over the bear that cooks on the terrace, to its place behind the truck. Pure. */
import { LEVEL } from './sim/yard.ts';

export type Spot = readonly [number, number, number];
/** Seconds from the roof to the truck, and how long before the end the countdown begins. */ export const FLIGHT = { lasts: 5.5, early: 2 } as const;
/** Above the eaves, so that the truck stands in the picture behind the terrace: at the end of the roof that lies farther from it. */
export const roofFor = (truckX: number): { from: Spot; to: Spot } => truckX > 0 ? { from: [-5.5, LEVEL + 9.2, 29.3], to: [-0.5, LEVEL + 5.6, 23] } : { from: [5, LEVEL + 9.2, 29.3], to: [-0.9, LEVEL + 6, 23.9] };
/** Starts and ends gently. */ export const eased = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * u * (u * (u * 6 - 15) + 10); };
/** The place at `k`, 0 to 1. `end`: the place behind the truck; `yaw`: the way the truck looks. */
export function flightAt(k: number, from: Spot, end: Spot, yaw: number): [number, number, number] {
  const over: Spot = [-1.4, LEVEL + 8, 21], last: Spot = [end[0] - Math.sin(yaw) * 5, end[1] + 4.5, end[2] - Math.cos(yaw) * 5], m = 1 - k, a = m * m * m, b = 3 * m * m * k, c = 3 * m * k * k, d = k * k * k;
  return [0, 1, 2].map((n) => a * from[n]! + b * over[n]! + c * last[n]! + d * end[n]!) as [number, number, number];
}
