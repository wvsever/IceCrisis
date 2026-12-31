/** What the snow has to know about the course, worked out once for each point of the grid of heights, so no shader needs the line of the lap. */
import { ClampToEdgeWrapping, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RedFormat, RGBAFormat, type Texture } from 'three';
import { CELL, LAND, type SnowCourse } from '../../sim/snow-course.ts';

export interface Lay {
  /** Points of the grid. */ readonly width: number; readonly height: number;
  /** Metres to the right of the middle of the trail; how far beyond the edge of the bank; the direction of the lap. Halves. */ readonly trail: Texture;
  /** Bare ice; how much the ground is a hollow (above a half) or a hump. */ readonly facts: Texture;
  /** The heights with all their digits, for reading single points. */ readonly heights: Texture;
  /** Metres beyond the bank, for each point. */ readonly beyond: Float32Array;
  /** How loose the snow is here (1 beside the trail), and how much of it is bare ice. */ at(x: number, z: number): { loose: number; ice: number };
}
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function layOf({ snow, LANE, bank, pointAt }: SnowCourse): Lay {
  const { data, width, height } = snow.grid, count = width * height, half = DataUtils.toHalfFloat, trail = new Uint16Array(count * 4), facts = new Uint8Array(count * 4), beyond = new Float32Array(count), loose = new Float32Array(count), ice = new Float32Array(count);
  for (let j = 0, n = 0; j < height; j++) for (let i = 0; i < width; i++, n++) {
    const x = LAND.x + i * CELL, z = LAND.z + j * CELL, { s, side, far } = snow.onLap(x, z), p = pointAt(s); beyond[n] = far - bank(s, side < 0 ? -1 : 1).edge; loose[n] = smooth(LANE - 1.2, LANE + 1.2, Math.abs(side)); ice[n] = beyond[n]! < 60 ? snow.ice(x, z) : 0;
    trail[n * 4] = half(Math.max(-60, Math.min(60, side))); trail[n * 4 + 1] = half(beyond[n]!); trail[n * 4 + 2] = half(p.tx); trail[n * 4 + 3] = half(p.tz);
    // Against the average of a ring around it.
    const near = (di: number, dj: number) => data[Math.max(0, Math.min(height - 1, j + dj)) * width + Math.max(0, Math.min(width - 1, i + di))]!, ring = (near(4, 0) + near(-4, 0) + near(0, 4) + near(0, -4) + near(3, 3) + near(-3, 3) + near(3, -3) + near(-3, -3)) / 8;
    facts[n * 4] = Math.round(ice[n]! * 255); facts[n * 4 + 1] = Math.max(0, Math.min(255, Math.round(127.5 + (ring - data[n]!) * 160)));
  }
  const map = (from: Uint16Array | Uint8Array, type?: typeof HalfFloatType) => { const t = new DataTexture(from as Uint8Array<ArrayBuffer>, width, height, RGBAFormat, type); t.wrapS = t.wrapT = ClampToEdgeWrapping; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t; };
  const exact = new DataTexture(data as Float32Array<ArrayBuffer>, width, height, RedFormat, FloatType); exact.minFilter = exact.magFilter = NearestFilter; exact.needsUpdate = true;
  return { width, height, beyond, trail: map(trail, HalfFloatType), facts: map(facts), heights: exact,
    at(x, z) { const n = Math.max(0, Math.min(height - 1, Math.round((z - LAND.z) / CELL))) * width + Math.max(0, Math.min(width - 1, Math.round((x - LAND.x) / CELL))); return { loose: loose[n]!, ice: ice[n]! }; } };
}
