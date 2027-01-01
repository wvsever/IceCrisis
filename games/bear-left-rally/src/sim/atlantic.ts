/**
 * The Atlantic road near Storseisundet as it was measured: ground, road and bridges, from height data of Kartverket (CC BY 4.0, changed).
 * `atlantic-road.json` is a copy of the file of the Arctic Factory with the same name, byte for byte, so its land and its bridges fit this stage; a test compares them.
 */
import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import data from './atlantic-road.json' with { type: 'json' };

const { ground: G, road, bridges } = data, W = G.width, H = G.height;
/** Metres; points of sea are 0. */
const heights = (() => { const out = new Float32Array(W * H); G.rows.forEach((row, j) => { let i = j * W; for (const v of row) if (v < 0) i -= v; else out[i++] = v / 10; if (i !== (j + 1) * W) throw new RangeError(`Row ${j} of the survey has another length`); }); return out; })();
/** The part of it on which the stage lies. At its border the land goes down to the sea. */
export const SKERRIES = { x: -340, z: -1600, w: 680, h: 3200 } as const;
export const ATTRIBUTION = data.attribution;
/** The middle of the road, and its height there. Its stations lie as far apart as its pieces are long. */
export const POINTS = road.stations.map(([x, z]) => [x!, z!] as const), HEIGHTS = road.stations.map((p) => p[2]!);
/** From and to as parts of the whole road. */
const long = (road.stations.length - 1) * road.step; export const BRIDGES = bridges.map((b) => [b.from / long, b.to / long] as const);

/** Smoothly through four points, from the second to the third. */
const through = (a: number, b: number, c: number, d: number, u: number) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
/** Height of the land over the sea, in metres, without the bridges. */
export function heightOf(x: number, z: number): number {
  const u = (x - G.x) / G.step, v = (z - G.z) / G.step, i = Math.floor(u), j = Math.floor(v), get = (a: number, b: number) => heights[Math.max(0, Math.min(H - 1, b)) * W + Math.max(0, Math.min(W - 1, a))]!;
  const row = (b: number) => through(get(i - 1, b), get(i, b), get(i + 1, b), get(i + 2, b), u - i), { x: x0, z: z0, w, h } = SKERRIES, rim = Math.min(x - x0, x0 + w - x, z - z0, z0 + h - z);
  return rim <= 4 ? 0 : Math.max(0, through(row(j - 1), row(j), row(j + 1), row(j + 2), v - j)) * smooth(4, 70, rim);
}
