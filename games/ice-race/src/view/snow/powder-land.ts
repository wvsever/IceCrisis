/** What flying snow has to know about the land and the light, for all of its parts. */
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, type Texture } from 'three';
import type { Node } from 'three/webgpu';
import { cameraPosition, cameraWorldMatrix, dot, float, length, max, mix, normalize, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { CELL, LAND, type SnowCourse } from '../../sim/snow-course.ts';
import { hazed, shownOf, SUN } from '../../../../../arctic-engine/picture/film.ts';

export type Float = Node<'float'>; export type Vec2 = Node<'vec2'>; export type Vec3 = Node<'vec3'>; export type Vec4 = Node<'vec4'>;
/** The way the wind blows, along the drifts in the snow (see frozen.ts), and its speed two metres over the ground. */
export const WIND = { x: 0.83, z: 0.558, speed: 3.4 } as const;

/**
 * A point for each point of the grid. R: height of the ground. G: how high one has to be there to see the sun over the hills.
 * B: bare ice. A: how much the wind can take away, most on crests.
 */
export function landOf({ snow }: SnowCourse): Texture {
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
export function reader(map: Texture) {
  const { width, height } = map.image as { width: number; height: number };
  return (at: Vec2) => texture(map, at.sub(vec2(LAND.x, LAND.z)).div(CELL).add(0.5).div(vec2(width, height))).level(float(0)) as unknown as Vec4;
}
/** How much sun gets to a height over a place that was read from the map. */
export const sunny = (land: Vec4, y: Float) => smoothstep(-0.7, 0.35, y.sub(land.y)) as unknown as Float;

const S = vec3(SUN.x, SUN.y, SUN.z);
/** Finished colours of fine snow in the air: what the sun lights, and what only the sky lights. Small crystals throw light on ahead, so a cloud shines when the sun stands behind it. */
export function dusted(at: Vec3, sun: Float) {
  const ahead = dot(normalize(at.sub(cameraPosition)), S).toVar(), on = max(ahead, 0).toVar(), a2 = on.mul(on).toVar(), a8 = a2.mul(a2).mul(a2).mul(a2);
  const sky = mix(vec3(0.33, 0.44, 0.6), vec3(0.47, 0.5, 0.56), a2), direct = mix(vec3(0.86, 0.77, 0.66), vec3(1.25, 0.98, 0.72), a2).mul(a2.mul(0.7).add(a8.mul(1.9)).add(0.95));
  return { bright: hazed(shownOf(sky.mul(0.8).add(direct.mul(sun).mul(1.12)) as unknown as Vec3)), dark: hazed(shownOf(sky.mul(sun.mul(0.3).add(0.82)).add(direct.mul(sun).mul(0.14)) as unknown as Vec3)) };
}
/** The way to the right and up in the picture. */
const side = (n: number) => (cameraWorldMatrix as unknown as { element(n: number): Vec4 }).element(n).xyz as unknown as Vec3;
export const RIGHT = side(0), UP = side(1), BACK = side(2);
export { S as SUNWAY };
/** How far away a place is, straight ahead. */
export const depthOf = (at: Vec3) => dot(cameraPosition.sub(at), BACK) as unknown as Float;
/** Fog that thins out with distance, for things that end somewhere. */
export const within = (from: number, to: number) => smoothstep(from, to, length(positionWorld.sub(cameraPosition)) as unknown as Float).oneMinus() as unknown as Float;
