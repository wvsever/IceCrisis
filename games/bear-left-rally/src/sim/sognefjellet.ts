/**
 * The top of Sognefjellsvegen (Fv55) as it was measured: from west of Prestesteinsvatnet to the lodge Sognefjellshytta, the land beside it, and the mountains around with Smørstabbtindane. From height data of Kartverket (CC BY 4.0, changed).
 * `sognefjellet.json` is a copy of the file of the Arctic Factory with the same name, byte for byte; a test compares them. Everything lies one to one; the way from west to east is -z, and y = 0 is 1300 m over the sea.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import data from './sognefjellet.json' with { type: 'json' };
import { gridOf, onMesh, straight, wallOf, type Grid } from './survey.ts';

export const ATTRIBUTION = data.attribution;
/** The mountains, with a point every eighty metres. The corners of the stage are points of it, and those of PEAKS. */
export const MOUNTAINS = gridOf(data.mountains, true);
const near = gridOf(data.ground, true);
export const { LAND, steepAt, heightOf } = wallOf(near, MOUNTAINS);
/** Smørstabbtindane once more, with a point every 25 metres. At its border it lies on the mountains. */
export const PEAKS: Grid = (() => { const g = gridOf(data.peaks, true); return { ...g, at: g.at.map((y, n) => { const i = n % g.width, j = (n - i) / g.width, own = smooth(0, 8, Math.min(i, j, g.width - 1 - i, g.height - 1 - j)); return own < 1 ? y * own + onMesh(MOUNTAINS, g.x + i * g.step, g.z + j * g.step) * (1 - own) : y; }) }; })();
/** The middle of the road and its height, every five metres. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const), HEIGHTS = data.road.map((p) => p[2]!);
/** The two wings of the lodge and the hall between them: middle, the way of the length from x to z, length and width, and the heights of the ridge and the ground. */
export const LODGE = data.lodge.map(([x, z, deg, w, d, ridge, foot]) => ({ x: x!, z: z!, turn: (deg! * Math.PI) / 180, w: w!, d: d!, ridge: ridge!, foot: foot! }));

/** How far each place stands over the mean of the land within some 30 metres. */
const humps: Grid = { ...near, at: near.at.map((y, n) => { const W = near.width, H = near.height, i = n % W, j = (n - i) / W; let sum = 0, many = 0; for (let b = -4; b <= 4; b += 2) for (let a = -4; a <= 4; a += 2) { sum += near.at[Math.max(0, Math.min(H - 1, j + b)) * W + Math.max(0, Math.min(W - 1, i + a))]!; many++; } return y - sum / many; }) };
/** Where the wind and the sun have left no snow: brown heath and rock on humps and on steep ground, 0 to 1. The land is measured, how much snow lies where is not. */
export const heathAt = (x: number, z: number) => smooth(0.42, 0.62, 0.17 * straight(humps, x, z) + 0.75 * Math.min(0.6, steepAt(x, z)) + 0.5 * (rolling(x * 0.03, z * 0.045, 101) - 0.5) + 0.42 * (rolling(x * 0.11, z * 0.13, 102) - 0.5) + 0.26 * (rolling(x * 0.37, z * 0.33, 108) - 0.5) + 0.04);
