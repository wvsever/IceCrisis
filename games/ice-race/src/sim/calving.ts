import { bank, LENGTH, pointAt } from './pack-ice.ts';
import { seaAt, seaHigh, type Sea } from '../../../../arctic-engine/sim/sea.ts';
import { wakeAt, wakeOf, type Wake } from './wake.ts';
import type { Course } from './track.ts';

/**
 * Ice that breaks off the glacier and the cliffs, and the waves it makes. All of it follows from the tick and the seed of the race,
 * so the server and all browsers have the same waves without a word about them.
 */
const TICK = 1 / 60, G = 9.8;
/** Each wall drops something once in this many ticks. */
const EVERY = 540;
/** How long a block shows that it is coming loose, and how long its waves last, in seconds. */
export const WARNING = 3, LASTS = 7.5;

export interface Spot { /** 0 is the glacier, 1 the cliffs. */ wall: number; s: number; /** Where it hits the water. */ x: number; z: number; /** Direction of the fall, away from the wall. */ dx: number; dz: number; /** Height from which it falls. */ high: number; /** Seconds in the air. */ air: number; /** Height of the waves it makes, in metres. */ power: number }
export interface Fall { /** The same for as long as this fall lasts. */ id: number; spot: Spot; /** Seconds since it hit the water; below zero before. */ t: number; /** One of the waves of a great collapse. */ big?: boolean; /** Not ice, but waves that never stop; `t` is then the time of the race. */ sea?: Sea; /** How much of those there is at a place, 0 to 1. */ open?: (x: number, z: number) => number; /** Not ice, but the wake of a ship. */ wake?: Wake }
const NOWHERE: Spot = { wall: -1, s: 0, x: 1e6, z: 1e6, dx: 0, dz: 0, high: 0, air: 0, power: 0 };
/** The waves that never stop travel in the same list as falling ice, so everything that floats finds them there. */
export const seaOf = (course: Course, tick: number): Fall[] => {
  const list: Fall[] = course.sea ? [{ id: -1, spot: NOWHERE, t: tick * TICK, sea: course.sea, open: course.open }] : [], wake = wakeOf(course, tick);
  if (wake) list.push({ id: -2, spot: NOWHERE, t: tick * TICK, wake }); return list;
};
const spot = (wall: number, part: number, high: number, power: number): Spot => {
  const s = part * LENGTH, { x, z, tx, tz } = pointAt(s, -(bank(s, -1).edge - 3.5));
  return { wall, s, x, z, dx: -tz, dz: tx, high, air: Math.sqrt((2 * high) / G), power };
};
export const SPOTS: readonly (readonly Spot[])[] = [
  [[0.293, 9], [0.312, 10], [0.33, 9], [0.35, 10], [0.392, 8]].map(([part, high]) => spot(0, part!, high!, 3.2)),
  [[0.518, 14], [0.538, 15], [0.557, 13], [0.578, 15], [0.598, 13]].map(([part, high]) => spot(1, part!, high!, 2.2)),
];

/**
 * Twice in a race a whole part of the glacier comes down: in the second lap and in the third, just before the leader gets there.
 * `part` is where on the lap; it begins to crumble when the leader has raced `at` laps, and the front hits the water `CRUMBLES` seconds later. Each sends out two waves.
 */
export const CRUMBLES = 6, NEVER = 1e9;
export const COLLAPSES = [{ part: [0.298, 0.342], at: 1.018, waves: [[0.324, 0, 4.4], [0.309, 1.7, 3.2]] }, { part: [0.356, 0.384], at: 2.06, waves: [[0.367, 0, 4.2], [0.377, 1.5, 3]] }] as const;
const BIG = COLLAPSES.map((c) => c.waves.map(([part, late, power]) => ({ late, spot: spot(0, part, 12, power) })));
/** A number from 0 to 1 that looks like chance. Whole numbers only, so it is the same in every browser. */
const chance = (seed: number, a: number, b: number) => { let v = (seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)) >>> 0; v = Math.imul(v ^ (v >>> 15), 0x2c1b3c6d) >>> 0; v = Math.imul(v ^ (v >>> 12), 0x297a2d39) >>> 0; return ((v ^ (v >>> 15)) >>> 0) / 4294967296; };

/** Seconds since each great collapse; below zero before. */
export const collapsesAt = (great: readonly number[], tick: number) => great.map((hit) => (tick - hit) * TICK);

/** What is falling or making waves at a tick; `great` holds the ticks at which the great collapses hit the water. */
export function fallsAt(seed: number, tick: number, great: readonly number[] = []): Fall[] {
  const list: Fall[] = [];
  if (tick < 0) return list;
  const slot = Math.floor(tick / EVERY), since = collapsesAt(great, tick);
  since.forEach((ago, n) => BIG[n]!.forEach(({ late, spot }, k) => { const t = ago - late; if (t > -CRUMBLES - 2 && t < LASTS) list.push({ id: 1e6 + n * 2 + k, spot, t, big: true }); }));
  for (let wall = 0; wall < SPOTS.length; wall++) for (let n = Math.max(0, slot - 1); n <= slot; n++) {
    const t = (tick - (n * EVERY + 290 + Math.floor(chance(seed, n, wall) * 240))) * TICK, here = SPOTS[wall]!, at = here[Math.floor(chance(seed, n, wall + 7) * here.length)]!;
    // Once a great collapse begins nothing small comes loose from the glacier for a while, and never again where the front is gone. What was loose still falls.
    if (wall === 0 && since.some((ago, k) => { const loose = ago - t - at.air - WARNING, [a, b] = COLLAPSES[k]!.part; return loose > -CRUMBLES && (loose < 5 || (at.s > a * LENGTH && at.s < b * LENGTH)); })) continue;
    if (t > -at.air - WARNING && t < LASTS) list.push({ id: n * 2 + wall, spot: at, t });
  }
  return list;
}

/** Numbers of the wave; the shader of the water uses the same ones. */
export const WAVE = { speed: 10, tight: 0.6, wide: 7, fade: 4, spread: 12, edge: 0.35, shoal: 3 } as const;
export interface Swell { /** Height of the water. */ h: number; /** How it slopes along x and z. */ sx: number; sz: number }
const sizeOf = (spot: Spot, t: number, r: number, u: number) => (spot.power * Math.exp(-t / WAVE.fade) * Math.min(1, (LASTS - t) / 1.5) * Math.min(1, t * 1.8) * Math.exp(-((u / WAVE.wide) ** 2))) / Math.sqrt(1 + r / WAVE.spread);
const lowAt = (room: number) => { const v = Math.max(0, Math.min(1, room / WAVE.shoal)); return WAVE.edge + (1 - WAVE.edge) * v * v * (3 - 2 * v); };
/** The waves at a place, all together; `room` is the distance to the ice, where they are lower. `ago`: as they were so many seconds before. */
export function swell(falls: readonly Fall[], x: number, z: number, room: number, ago = 0): Swell {
  const w: Swell = { h: 0, sx: 0, sz: 0 };
  let much = 0, hh = 0, sx = 0, sz = 0;
  for (const { spot, t: when, sea, open, wake } of falls) {
    const t = when - ago;
    if (sea) { much = open ? open(x, z) : 1; if (much) ({ h: hh, sx, sz } = seaAt(sea, t, x, z)); continue; }
    if (wake) { wakeAt(wake, ago, x, z, w); continue; }
    if (t <= 0) continue;
    const dx = x - spot.x, dz = z - spot.z, r = Math.sqrt(dx * dx + dz * dz), u = r - WAVE.speed * t;
    if (Math.abs(u) > WAVE.wide * 2.6) continue;
    const size = sizeOf(spot, t, r, u), c = Math.cos(WAVE.tight * u);
    w.h += size * c;
    const rise = size * ((-2 * u * c) / WAVE.wide ** 2 - WAVE.tight * Math.sin(WAVE.tight * u)) / Math.max(r, 0.5);
    w.sx += rise * dx; w.sz += rise * dz;
  }
  if (w.h || w.sx || w.sz) { const low = lowAt(room); w.h *= low; w.sx *= low; w.sz *= low; }
  w.h += hh * much; w.sx += sx * much; w.sz += sz * much;
  return w;
}
const BEHIND: Swell = { h: 0, sx: 0, sz: 0 };
/** The height that `swell` gives, for a third of the work. Wakes and drops ask for it at hundreds of places in each picture. */
export function waterAt(falls: readonly Fall[], x: number, z: number, room: number, ago = 0) {
  let ice = 0, sea = 0;
  for (let n = 0; n < falls.length; n++) {
    const f = falls[n]!, t = f.t - ago;
    if (f.sea) { const much = f.open ? f.open(x, z) : 1; if (much) sea = seaHigh(f.sea, t, x, z) * much; continue; }
    if (f.wake) { BEHIND.h = 0; wakeAt(f.wake, ago, x, z, BEHIND); ice += BEHIND.h; continue; }
    if (t <= 0) continue;
    const dx = x - f.spot.x, dz = z - f.spot.z, r = Math.sqrt(dx * dx + dz * dz), u = r - WAVE.speed * t;
    if (Math.abs(u) <= WAVE.wide * 2.6) ice += sizeOf(f.spot, t, r, u) * Math.cos(WAVE.tight * u);
  }
  return (ice && ice * lowAt(room)) + sea;
}
/** How far ice that has just fallen keeps boats away, and for how long. */
export const BLOCK = { radius: 4.6, seconds: 5 } as const;
