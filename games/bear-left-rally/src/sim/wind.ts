/**
 * Side wind: gusts that travel over the land and push the car. Pure: the same place and the same tick of the run give the same gust, so a ghost and a film meet the wind that the driver met.
 * The sea, the windsocks, the snow and the sound take their gusts from here as well, so what is seen and heard is what pushes.
 */
import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import { RALLY_CAR, type Car } from '../../../../arctic-engine/sim/car.ts';

/** The wind of a stage as data. */
export interface Wind { /** Where it blows to, one long. */ readonly x: number; readonly z: number; /** Metres a second between the gusts, and in the strongest, in the open high over the sea. */ readonly calm: number; readonly gust: number }
/** That wind on a stage, with how much of it reaches the road. */
export interface Blowing extends Wind { /** Share of the wind, 0 to 1, at so many metres along the road: less behind land. */ bare(s: number): number }

/** Metres a second at which gusts travel. */
export const CARRY = 16;
/** The waves that make the gusts: turns in a second, turns for each metre across the wind, where it begins, and its share. */
export const TRAINS = [[0.085, 0.0016, 0, 0.5], [0.049, -0.0027, 0.21, 0.33], [0.147, 0.0011, 0.64, 0.17]] as const;
/** Between these values of their sum a gust comes up. */ export const RISES = [0.1, 0.62] as const;
/** A wave from -1 to 1 without sines, which are not the same in every browser. */
const wave = (turns: number) => { const t = turns - Math.floor(turns); return 2 * smooth(0, 1, t < 0.5 ? t * 2 : 2 - t * 2) - 1; };
/** How much it gusts at a place, 0 to 1, so many seconds into the run. */
export function gustAt(w: Wind, x: number, z: number, seconds: number) {
  const late = seconds - (x * w.x + z * w.z) / CARRY, across = z * w.x - x * w.z; let sum = 0; for (const [often, wide, from, share] of TRAINS) sum += share * wave(often * late + wide * across + from); return smooth(...RISES, sum);
}
/** Metres a second there and then, on the road. */
export const windAt = (w: Blowing, x: number, z: number, s: number, seconds: number) => w.bare(s) * (w.calm + (w.gust - w.calm) * gustAt(w, x, z, seconds));

/** How much of the wind reaches the road: most of it high over open water, little close behind a slope, and land on its way slows it. `land`: height over the sea; `level`: of the road. */
export function bareOf(w: Wind, at: { readonly x: number; readonly z: number }, level: number, land: (x: number, z: number) => number) {
  let steep = -1, over = 0, many = 0; for (let d = 8; d <= 160; d += 8) { const high = land(at.x - w.x * d, at.z - w.z * d); steep = Math.max(steep, (high - level - 0.6) / d); if (high > 0.3) over++; many++; }
  return (1 - 0.5 * (over / many)) * (1 - 0.75 * smooth(-0.04, 0.1, steep)) * (0.72 + 0.28 * smooth(3, 22, level));
}

/** Half the density of cold air times the side of the car and how badly the wind goes around it: newtons for each (m/s)². */
const SIDE = 0.5 * 1.3 * 4.2 * 1.1;
/** Metres before the middle of the mass where the wind takes hold, so it also turns the nose away from it. */ const FORE = 0.25;
/** Pushes the car for `dt` seconds with a wind of `speed`. The faster the car, the more air it meets, and the harder the same wind pushes it aside. */
export function push(w: Wind, c: Car, speed: number, dt: number) {
  const ax = w.x * speed, az = w.z * speed, force = SIDE * Math.hypot(ax - c.vx, az - c.vz), s = Math.sin(c.yaw), k = Math.cos(c.yaw), by = dt * force;
  c.vx += (by * ax) / RALLY_CAR.mass; c.vz += (by * az) / RALLY_CAR.mass; c.wy -= (by * (az * s - ax * k) * FORE) / RALLY_CAR.inertia.yaw;
}
