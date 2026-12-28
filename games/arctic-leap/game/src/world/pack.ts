import type { Course } from '../simulation/course';
import { createRandom, lerp } from '../simulation/math';
import { routeDistance, type NearBerg } from './decoration';

/** Raise it when the same seed should give another field of ice. */
export const PACK_VERSION = 1;

/** From the edge of a floe in the field to the line through the course, in metres. The longest jump is 8.3 m and a swim ends after 16.5 m, so the player can neither land on this ice nor reach it. */
export const PACK_CLEARANCE = 20;
/** Within this distance of the course the ice is broken small and has lost its snow, so that it never looks like the next floe. */
export const PACK_PLAIN = 70, PACK_SMALL = 2.2;
/** The field ends this far from the course, where the haze has taken over. */
export const PACK_REACH = 190;
/** Outlines to choose from. The last ones carry a ridge of broken slabs. */
export const PACK_SHAPES = 6, PACK_RIDGED = 2;
/** Height of the snow in the middle of a floe compared with its edge. Together they stay below the floes of the course. */
export const PACK_CROWN = 1.3;

/** A floe of the field around the course. `radius` is its widest reach, `height` that of its edge above the water; the snow in its middle lies up to `PACK_CROWN` times as high. */
export interface PackFloe {
  readonly shape: number; readonly x: number; readonly z: number; readonly radius: number; readonly height: number;
  readonly yaw: number; readonly stretch: number; readonly tilt: number; readonly tiltTowards: number; readonly tone: number;
  /** 0 is snow-covered, 1 is bare, dull ice. */
  readonly bare: number;
}

/** Smooth random values between 0 and 1, about one hill per unit. */
function field(random: () => number) {
  const size = 64, table = Float32Array.from({ length: size * size }, random), at = (x: number, y: number) => table[(((y % size) + size) % size) * size + (((x % size) + size) % size)]!;
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
}

/** Loose pack ice around the course: bands of floes along the wind, with open water between them. The largest come first, so a shorter list still fills the sea. It never takes part in the rules. */
export function placePack(course: Course, bergs: readonly NearBerg[]): PackFloe[] {
  const random = createRandom(Math.imul(course.seed ^ 0x3ac5a17, 0x9e3779b1) + PACK_VERSION), between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const noise = field(random), floes: PackFloe[] = [], wind = between(0.7, 1.2), sin = Math.sin(wind), cos = Math.cos(wind);
  const xs = course.floes.map((f) => f.anchor.x), zs = course.floes.map((f) => f.anchor.z);
  const low = [Math.min(...xs) - PACK_REACH, Math.min(...zs) - PACK_REACH] as const, high = [Math.max(...xs) + PACK_REACH, Math.max(...zs) + PACK_REACH] as const;
  // Neighbours are looked up in squares wide enough for the two largest floes.
  const cell = 30, near = new Map<string, PackFloe[]>(), key = (x: number, z: number) => `${Math.floor(x / cell)} ${Math.floor(z / cell)}`;
  const free = (x: number, z: number, radius: number) => {
    for (const dx of [-cell, 0, cell]) for (const dz of [-cell, 0, cell]) for (const f of near.get(key(x + dx, z + dz)) ?? [])
      if (Math.hypot(f.x - x, f.z - z) < (f.radius + radius) * 0.93) return false;
    return bergs.every((b) => Math.hypot(b.x - x, b.z - z) > b.radius + radius + 3);
  };
  // Large floes first; the smaller ones fill the gaps between them.
  for (const [tries, from, to] of [[900, 6, 12], [3000, 3, 6], [9000, 1.0, 3]] as const) for (let n = 0; n < tries; n++) {
    const x = between(low[0], high[0]), z = between(low[1], high[1]), radius = lerp(from, to, random() ** 1.7), away = routeDistance(course, x, z);
    if (away - radius < PACK_CLEARANCE || away > PACK_REACH) continue;
    // Drawn out along the wind, and closing up towards the horizon.
    const p = (x * sin + z * cos) / 75, q = (x * cos - z * sin) / 30, dense = 0.65 * noise(p, q) + 0.35 * noise(p * 2.7 + 9, q * 2.7 + 5);
    if (dense < lerp(0.48, 0.39, Math.min(1, away / 120)) || !free(x, z, radius)) continue;
    const close = 1 - Math.min(1, Math.max(0, (away - PACK_PLAIN) / 40));
    if (radius > lerp(12, PACK_SMALL, close)) continue;
    const ridged = radius > 1.4 && random() < lerp(0.3, 0.4, close);
    const floe: PackFloe = {
      shape: ridged ? PACK_SHAPES - 1 - Math.floor(random() * PACK_RIDGED) : Math.floor(random() * (PACK_SHAPES - PACK_RIDGED)),
      x, z, radius, height: between(0.10, 0.15) + 0.003 * radius, yaw: between(-Math.PI, Math.PI), stretch: between(0.65, 1),
      tilt: between(0, 0.03) / Math.max(1, radius), tiltTowards: between(-Math.PI, Math.PI), tone: random(), bare: close,
    };
    floes.push(floe);
    const square = key(x, z);
    near.set(square, [...(near.get(square) ?? []), floe]);
  }
  return floes;
}
