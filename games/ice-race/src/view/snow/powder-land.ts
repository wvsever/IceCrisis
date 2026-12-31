/** What flying snow has to know about the land and the light, on a course of Ice Race. */
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, type Texture } from 'three';
import { float, texture, vec2 } from 'three/tsl';
import type { Snowfield, Vec2, Vec4 } from '../../../../../arctic-engine/effects/snowfield.ts';
import { CELL, LAND, type SnowCourse } from '../../sim/snow-course.ts';
import { hazed, shownOf, SUN } from '../../../../../arctic-engine/picture/film.ts';

/** The way the wind blows, along the drifts in the snow (see frozen.ts), and its speed two metres over the ground. */
const WIND = { x: 0.83, z: 0.558, speed: 3.4 } as const;

/**
 * A point for each point of the grid. R: height of the ground. G: how high one has to be there to see the sun over the hills.
 * B: bare ice. A: how much the wind can take away, most on crests.
 */
function landOf({ snow }: SnowCourse): Texture {
  const { data, width: W, height: H } = snow.grid, sun = new Float32Array(W * H), out = new Uint16Array(W * H * 4), half = (v: number) => DataUtils.toHalfFloat(v);
  // Shadow falls from column to column, away from the sun: it sinks as it goes. So one pass is enough.
  const way = SUN.x < 0 ? 1 : -1, slant = -SUN.z / Math.abs(SUN.x), drop = (Math.hypot(1, slant) * CELL * SUN.y) / Math.hypot(SUN.x, SUN.z);
  for (let k = 0, i = way > 0 ? 0 : W - 1; k < W; k++, i += way) for (let j = 0; j < H; j++) {
    const from = Math.max(0, Math.min(H - 1.001, j - slant)), a = Math.floor(from), b = from - a, own = data[j * W + i]!;
    sun[j * W + i] = k ? Math.max(own, sun[a * W + i - way]! * (1 - b) + sun[(a + 1) * W + i - way]! * b - drop) : own;
  }
  const at = (i: number, j: number) => data[Math.max(0, Math.min(H - 1, Math.round(j))) * W + Math.max(0, Math.min(W - 1, Math.round(i)))]!;
  for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) {
    const y = data[n]!; let bare = 0;
    for (const far of [4, 9]) { const a = (WIND.x * far) / CELL, b = (WIND.z * far) / CELL; bare = Math.max(bare, (y - (at(i - a, j - b) + at(i + a, j + b)) / 2) / (0.35 + far * 0.09)); }
    out[n * 4] = half(y); out[n * 4 + 1] = half(sun[n]!); out[n * 4 + 2] = half(snow.ice(LAND.x + i * CELL, LAND.z + j * CELL)); out[n * 4 + 3] = half(Math.max(0, Math.min(1, bare)));
  }
  const map = new DataTexture(out, W, H, RGBAFormat, HalfFloatType); map.wrapS = map.wrapT = ClampToEdgeWrapping; map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true; return map;
}
/** Reads that map at a place (x, z), in any kind of program. */
function reader(map: Texture) {
  const { width, height } = map.image as { width: number; height: number };
  return (at: Vec2) => texture(map, at.sub(vec2(LAND.x, LAND.z)).div(CELL).add(0.5).div(vec2(width, height))).level(float(0)) as unknown as Vec4;
}
/** This course as the snow in the air sees it. */
export const snowfieldOf = (course: SnowCourse): Snowfield => ({ land: reader(landOf(course)), sun: SUN, wind: WIND, shown: shownOf, hazed });
