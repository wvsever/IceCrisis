/** What flying snow has to know about the land and the light, from a piece of snowy land: see `effects/snowfield.ts`. */
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, type Texture } from 'three';
import type { Node } from 'three/webgpu';
import { float, texture, vec2 } from 'three/tsl';
import type { Ground } from '../sim/ground.ts';
import type { SnowLand, SnowSun } from './snow-land.ts';

type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;

/**
 * A point for each point of the grid. R: height of the ground. G: how high one has to be there to see the sun over the hills.
 * B: bare ice. A: how much the wind can take away, most on crests.
 */
function landOf({ ground, ice, wind: WIND }: SnowLand, SUN: SnowSun['still']): Texture {
  const { area: LAND, cell: CELL, grid: { data, width: W, height: H } } = ground, sun = new Float32Array(W * H), out = new Uint16Array(W * H * 4), half = (v: number) => DataUtils.toHalfFloat(v);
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
    out[n * 4] = half(y); out[n * 4 + 1] = half(sun[n]!); out[n * 4 + 2] = half(ice(LAND.x + i * CELL, LAND.z + j * CELL)); out[n * 4 + 3] = half(Math.max(0, Math.min(1, bare)));
  }
  const map = new DataTexture(out, W, H, RGBAFormat, HalfFloatType); map.wrapS = map.wrapT = ClampToEdgeWrapping; map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true; return map;
}
/** Reads that map at a place (x, z), in any kind of program. */
function reader(map: Texture, { area: LAND, cell: CELL }: Ground) {
  const { width, height } = map.image as { width: number; height: number };
  return (at: Vec2) => texture(map, at.sub(vec2(LAND.x, LAND.z)).div(CELL).add(0.5).div(vec2(width, height))).level(float(0)) as unknown as Vec4;
}
/** This land as the snow in the air sees it. `shown` and `hazed` are those of the picture of the game. */
export const snowfieldOf = (land: SnowLand, sun: SnowSun['still'], look: { shown(light: Vec3): Vec3; hazed(shown: Vec3): Vec3; readonly dust?: readonly [number, number, number] }) => ({ land: reader(landOf(land, sun), land.ground), sun, wind: land.wind, ...look });
