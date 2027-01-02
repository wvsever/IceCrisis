/**
 * Trollstigen as it was measured: the eleven hairpins of Rv63, the wall that they climb, the bridge before the waterfall Stigfossen, the river, and the mountains around. From height data of Kartverket (CC BY 4.0, changed).
 * `trollstigen.json` is a copy of the file of the Arctic Factory with the same name, byte for byte; a test compares them. Everything lies one to one, x to the east and z to the south; y = 0 is 150 m over the sea.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import data from './trollstigen.json' with { type: 'json' };
import { smoothly, straight, type Grid } from './survey.ts';

/** The rows hold the steps from one point to the next. */
const grid = ({ x, z, step, unit, width, height, rows }: typeof data.ground): Grid => { const at = new Float32Array(width * height); rows.forEach((row, j) => { if (row.length !== width) throw new RangeError(`Row ${j} of the survey has another length`); let y = 0; row.forEach((v, i) => { at[j * width + i] = (y += v) * unit; }); }); return { x, z, step, width, height, at }; };
const near = grid(data.ground), { bridge } = data, long = (data.road.length - 1) * 5;
export const ATTRIBUTION = data.attribution;
/** The mountains, with a point every thirty metres. The corners of the stage are points of it. */
export const MOUNTAINS = grid(data.mountains);
export const LAND = { x: near.x, z: near.z, w: (near.width - 1) * near.step, h: (near.height - 1) * near.step } as const;
/** The middle of the road and its height, every five metres. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const), HEIGHTS = data.road.map((p) => p[2]!);
export const BRIDGE = [bridge[0]! / long, bridge[1]! / long] as const;
/** The outermost place of each bend. */ export const BENDS = data.bends.map(([x, z]) => [x!, z!] as const);
/** The river from above the bridge to the floor of the valley, every ten metres: x, z and height. */
export const RIVER = data.river.map(([x, z, y]) => [x!, z!, y!] as const);
/** How much the land rises for each metre, at the points of the survey. */
const steep: Grid = { ...near, at: near.at.map((_, n) => { const W = near.width, H = near.height, i = n % W, j = (n - i) / W, get = (a: number, b: number) => near.at[Math.max(0, Math.min(H - 1, b)) * W + Math.max(0, Math.min(W - 1, a))]!; return Math.hypot(get(i + 1, j) - get(i - 1, j), get(i, j + 1) - get(i, j - 1)) / (2 * near.step); }) };
export const steepAt = (x: number, z: number) => straight(steep, x, z);
/** Height of the land. What is finer than the survey is invented: steep rock is broken into ribs and ledges. At the border it lies on the mountains around. */
export function heightOf(x: number, z: number): number {
  const rim = Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z), own = smooth(1, 45, rim); if (own <= 0) return straight(MOUNTAINS, x, z);
  const s = smooth(0.55, 1.3, steepAt(x, z)), rock = s > 0 ? s * ((rolling(x * 0.16, z * 0.16, 91) - 0.5) * 4 + (rolling(x * 0.41, z * 0.41, 92) - 0.5) * 1.7) : 0, high = smoothly(near, x, z) + rock * own;
  return own < 1 ? high * own + straight(MOUNTAINS, x, z) * (1 - own) : high;
}
