/** What the snow has to know about the land and the way over it, worked out once for each point of the grid of heights, so no shader needs the line of the way. */
import { ClampToEdgeWrapping, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RedFormat, RGBAFormat, type Texture } from 'three';
import { smooth } from '../core/rolling.ts';
import type { SnowLand } from './snow-land.ts';

export interface Lay {
  /** Points of the grid. */ readonly width: number; readonly height: number;
  /** Metres to the right of the middle of the trail; how far beyond the edge of the bank; the direction of the way. Halves. */ readonly trail: Texture;
  /** Bare ice; how much the ground is a hollow (above a half) or a hump; how much old snow is left, where the land has thawed, or how much heath the wind has laid open. */ readonly facts: Texture;
  /** The heights with all their digits, for reading single points. */ readonly heights: Texture;
  /** Metres beyond the bank, for each point. */ readonly beyond: Float32Array;
  /** How loose the snow is here (1 beside the trail), and how much of it is bare ice. */ at(x: number, z: number): { loose: number; ice: number };
}

export function layOf(land: SnowLand): Lay {
  const { lane: LANE, ground: { area: LAND, cell: CELL, grid: { data, width, height } } } = land, count = width * height, half = DataUtils.toHalfFloat, trail = new Uint16Array(count * 4), facts = new Uint8Array(count * 4), beyond = new Float32Array(count), loose = new Float32Array(count), ice = new Float32Array(count);
  for (let j = 0, n = 0; j < height; j++) for (let i = 0; i < width; i++, n++) {
    const x = LAND.x + i * CELL, z = LAND.z + j * CELL, p = land.lay(x, z), { side } = p; beyond[n] = p.beyond; loose[n] = smooth(LANE - 1.2, LANE + 1.2, Math.abs(side)); ice[n] = beyond[n]! < 60 ? land.ice(x, z) : 0;
    trail[n * 4] = half(Math.max(-60, Math.min(60, side))); trail[n * 4 + 1] = half(beyond[n]!); trail[n * 4 + 2] = half(p.tx); trail[n * 4 + 3] = half(p.tz);
    // Against the average of a ring around it.
    const near = (di: number, dj: number) => data[Math.max(0, Math.min(height - 1, j + dj)) * width + Math.max(0, Math.min(width - 1, i + di))]!, ring = (near(4, 0) + near(-4, 0) + near(0, 4) + near(0, -4) + near(3, 3) + near(-3, 3) + near(3, -3) + near(-3, -3)) / 8;
    facts[n * 4] = Math.round(ice[n]! * 255); facts[n * 4 + 1] = Math.max(0, Math.min(255, Math.round(127.5 + (ring - data[n]!) * 160))); if (land.cleared) facts[n * 4 + 2] = Math.round(land.cleared(x, z) * 255); if (land.thawed) facts[n * 4 + 2] = Math.round(land.thawed(x, z) * 255);
  }
  const map = (from: Uint16Array | Uint8Array, type?: typeof HalfFloatType) => { const t = new DataTexture(from as Uint8Array<ArrayBuffer>, width, height, RGBAFormat, type); t.wrapS = t.wrapT = ClampToEdgeWrapping; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
    // Once the card has it, nothing on the processor reads it again.
    t.onUpdate = () => { t.onUpdate = null; t.image = { ...t.image, data: new (from.constructor as Uint8ArrayConstructor)(0) }; }; return t; };
  const exact = new DataTexture(data as Float32Array<ArrayBuffer>, width, height, RedFormat, FloatType); exact.minFilter = exact.magFilter = NearestFilter; exact.needsUpdate = true;
  return { width, height, beyond, trail: map(trail, HalfFloatType), facts: map(facts), heights: exact,
    at(x, z) { const n = Math.max(0, Math.min(height - 1, Math.round((z - LAND.z) / CELL))) * width + Math.max(0, Math.min(width - 1, Math.round((x - LAND.x) / CELL))); return { loose: loose[n]!, ice: ice[n]! }; } };
}
