/**
 * Gamle Strynefjellsvegen as it was measured: the gravel road along the lakes Vassvendtjønnin, the lakes with their shores, the rows of guard stones, the boulders beside the road, and the mountains around.
 * Heights and lakes from Kartverket (CC BY 4.0, changed); the line of the road and the rows of stones from the road register of Statens vegvesen (NLOD, changed).
 * `strynefjellsvegen.json` is a copy of the file of the Arctic Factory with the same name, byte for byte; a test compares them. Everything lies one to one, x to the east and z to the south; y = 0 is 800 m over the sea.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import data from './strynefjellsvegen.json' with { type: 'json' };
import { gridOf, straight, wallOf, type Grid } from './survey.ts';

export const ATTRIBUTION = data.attribution;
const near = gridOf(data.ground, true);
/** The mountains, with a point every forty-eight metres. The corners of the stage are points of it. */
export const MOUNTAINS = gridOf(data.mountains, true);
const wall = wallOf(near, MOUNTAINS);
export const { LAND, steepAt } = wall;
/** The middle of the road and its height, every five metres. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const), HEIGHTS = data.road.map((p) => p[2]!);
/** Rows of guard stones in the register: from and to in metres along the road, and the side: -1 left, 1 right. */
export const GUARDS = data.guards.map(([from, to, way]) => [from!, to!, way!] as const);
/** Stones that stand out of the land by themselves: x, z, and half their width, from how high they stand. */
export const BOULDERS = data.boulders.map(([x, z, , high]) => [x!, z!, Math.max(0.6, Math.min(2.1, high! * 0.95))] as const);

/** A lake: the height of its water, and the squares between the points of the survey over which it lies, row by row: the row, then from and to along it, again and again. */
export interface Lake { readonly level: number; readonly rows: readonly (readonly number[])[] }
export const LAKES: readonly Lake[] = data.lakes;
/** Metres along a square of a lake. */ export const SQUARE = near.step;
const WIDE = near.width - 1, over = new Float32Array(WIDE * (near.height - 1)).fill(-Infinity);
for (const { level, rows } of LAKES) for (const [j, ...ends] of rows) for (let k = 0; k < ends.length; k += 2) for (let i = ends[k]!; i < ends[k + 1]!; i++) over[j! * WIDE + i] = Math.max(over[j! * WIDE + i]!, level);
/** Height of the water of a lake at a place, which may lie under the land at its shore; far below everything where there is none. */
export function waterAt(x: number, z: number): number { const i = Math.floor((x - near.x) / near.step), j = Math.floor((z - near.z) / near.step); return i < 0 || j < 0 || i >= WIDE || j >= near.height - 1 ? -Infinity : over[j * WIDE + i]!; }

/** How many metres a point of the survey lies under what is around it, eighteen metres off. */
const hollows: Grid = { ...near, at: near.at.map((y, n) => { const { width: W, height: H, at } = near, i = n % W, j = (n - i) / W, get = (a: number, b: number) => at[Math.max(0, Math.min(H - 1, b)) * W + Math.max(0, Math.min(W - 1, a))]!; return (get(i + 3, j) + get(i - 3, j) + get(i, j + 3) + get(i, j - 3)) / 4 - y; }) };
/** How much old snow lies at a place, 0 to 1: the last of the winter in June, in hollows, under steep faces and the more the higher. Where each patch lies is invented. */
export function snowAt(x: number, z: number): number {
  const y = straight(near, x, z); if (y < waterAt(x, z) + 0.5) return 0;
  const patch = rolling(x * 0.021 + 7, z * 0.034, 84) * 0.62 + rolling(x * 0.075, z * 0.11, 85) * 0.3 + rolling(x * 0.3, z * 0.3, 86) * 0.08, hollow = Math.max(-0.16, Math.min(0.22, straight(hollows, x, z) * 0.09)), high = 0.16 * smooth(335, 520, y), face = 0.3 * smooth(0.75, 1.15, steepAt(x, z));
  return smooth(0.6, 0.7, patch + hollow + high - face);
}
/** Low humps, in two sizes that lie turned to each other, so that no rows show. */
const tussocks = (x: number, z: number) => (rolling(x * 0.21 + z * 0.15, z * 0.21 - x * 0.15, 87) - 0.5) * 0.28 + (rolling(x * 0.19 - z * 0.41, z * 0.19 + x * 0.41, 88) - 0.5) * 0.16;
/** Height of the land with its tussocks and the old snow on it. */
export const heightOf = (x: number, z: number) => { const y = wall.heightOf(x, z), rim = smooth(1, 45, Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z)); return rim > 0 ? y + rim * (tussocks(x, z) + 0.45 * snowAt(x, z)) : y; };
