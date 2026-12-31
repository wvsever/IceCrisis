import { SHARP } from '../../../../arctic-engine/sim/sea.ts';
import type { Course } from './track.ts';

/**
 * The waves behind a ship under way. Its screws throw the water back, and that stands up in ridges across the wake, which slowly run astern and
 * get lower. They follow from the tick alone, so the server, all browsers and the shader of the water have the same ones.
 */
export interface Wash { /** Metres from the middle of the ship to where they begin. */ stern: number; /** Height of a crest close to the ship, and metres from one to the next. */ high: number; long: number; /** Half the width, and metres after which they are lower by two thirds. */ wide: number; fades: number; /** Metres a second that they run astern. */ runs: number }
/** Where they begin (x, z), the way the ship heads, metres a second that it makes, and the height and the phase at this moment. */
export interface Wake { x: number; z: number; ax: number; az: number; pace: number; high: number; phase: number; is: Wash }
/** Metres behind the stern over which they rise. */
export const RISE = 5;

/** How hard the screws turn, `t` seconds after the start: a ship waits for it, and stops in the ice after `end` seconds. */
export const turning = (t: number, end: number) => { const k = Math.max(0, Math.min(1, t / 6)); return t < end ? 0.7 + 0.3 * k * k * (3 - 2 * k) : 0.3 + 0.7 * Math.exp((end - t) / 7); };

/** The wake of the ship of this course at a tick, if it has one. */
export function wakeOf(course: Course, tick: number): Wake | null {
  const n = course.MOVERS.findIndex((m) => m.wash); if (n < 0) return null;
  const { wash, pace = 0, travel = 0 } = course.MOVERS[n]!, o = course.movingAt(tick)[n]!, t = tick / 60, is = wash!, end = pace ? travel / pace : 0;
  return { x: o.x - o.ax * is.stern, z: o.z - o.az * is.stern, ax: o.ax, az: o.az, pace: t >= 0 && t < end ? pace : 0, high: is.high * turning(t, end), phase: ((Math.PI * 2) / is.long) * is.runs * t, is };
}

/** How hard the water of the screws pushes, in metres a second each second, `aft` metres behind the stern. */
export const streamAt = ({ high, is }: Wake, aft: number, side: number) => (aft < -1 || aft > 30 ? 0 : 14 * (high / is.high) * Math.exp(-Math.max(0, aft) / 7) * Math.exp(-((side / is.wide) ** 4)));

/** Adds the wake at a place to `to`, as it was `ago` seconds before: its height, and how it slopes along x and z. */
export function wakeAt({ x: x0, z: z0, ax, az, pace, high, phase, is }: Wake, ago: number, x: number, z: number, to: { h: number; sx: number; sz: number }) {
  const dx = x - x0 + ax * pace * ago, dz = z - z0 + az * pace * ago, aft = -(dx * ax + dz * az), side = dz * ax - dx * az; if (aft <= 0 || aft > is.fades * 6 || Math.abs(side) > is.wide * 3) return;
  const k = (Math.PI * 2) / is.long, p = k * aft - phase + k * is.runs * ago, up = Math.exp(-((aft / RISE) ** 2)), old = Math.exp(-aft / is.fades), across = Math.exp(-((side / is.wide) ** 2)), much = high * (1 - up) * old * across;
  const wave = Math.cos(p) + SHARP * Math.cos(2 * p), h = much * wave, back = high * old * across * (((2 * aft) / RISE ** 2) * up - (1 - up) / is.fades) * wave - much * k * (Math.sin(p) + 2 * SHARP * Math.sin(2 * p)), out = (-2 * side * h) / is.wide ** 2;
  to.h += h; to.sx += -back * ax - out * az; to.sz += -back * az + out * ax;
}
