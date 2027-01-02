/**
 * The Atlantic road near Storseisundet as it was measured: ground, road and bridges, from height data of Kartverket (CC BY 4.0, changed).
 * Around it lie the other islands, the mountains, the houses and the trees, from the same data and from the register of buildings.
 * `atlantic-road.json` and `atlantic-surroundings.json` are copies of the files of the Arctic Factory with the same names, byte for byte, so its land and its bridges fit this stage; a test compares them.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { distances } from '../../../../arctic-engine/core/distance.ts';
import type { House } from './hamnoy.ts';
import { piecesOf, smoothly, straight, sunk, type Grid } from './survey.ts';
import data from './atlantic-road.json' with { type: 'json' };
import beyond from './atlantic-surroundings.json' with { type: 'json' };

const { ground: G, road, bridges } = data, W = G.width, H = G.height;
/** Metres; points of sea are 0. */
const heights = (() => { const out = new Float32Array(W * H); G.rows.forEach((row, j) => { let i = j * W; for (const v of row) if (v < 0) i -= v; else out[i++] = v / 10; if (i !== (j + 1) * W) throw new RangeError(`Row ${j} of the survey has another length`); }); return out; })();
/** The part of it on which the stage lies. At its border it joins the islands around. */
export const SKERRIES = { x: -340, z: -1600, w: 680, h: 3200 } as const;
export const ATTRIBUTION = beyond.attribution;
/** Deepest place of the sea beside the road, in metres, and how much it falls for each metre from the shore. Nobody measured it: the rock goes down from the shore as it does above it. */
const DEEP = 9, FALLS = 0.42;
/** The islands around the stage, with a point every twelve metres, and the mountains of the mainland and of Averøya, every sixty. Below zero in the sea. */
export const ISLANDS = sunk(piecesOf(beyond.islands), DEEP, FALLS), MOUNTAINS = sunk(piecesOf(beyond.mountains), 40, 0.1);
/** Everything that was measured, also beyond the stage. */
export const SURVEY = { x: G.x, z: G.z, w: (W - 1) * G.step, h: (H - 1) * G.step } as const;
/** Metres from every point to the nearest land. */
let offshore: Float32Array | null = null;
/** The middle of the road, and its height there. Its stations lie as far apart as its pieces are long. */
export const POINTS = road.stations.map(([x, z]) => [x!, z!] as const), HEIGHTS = road.stations.map((p) => p[2]!);
/** From and to as parts of the whole road. */
const long = (road.stations.length - 1) * road.step; export const BRIDGES = bridges.map((b) => [b.from / long, b.to / long] as const);

const all: Grid = { x: G.x, z: G.z, step: G.step, width: W, height: H, at: heights };
/** Height of the land over the sea, in metres, without the bridges. */
export function heightOf(x: number, z: number): number {
  const own = inside(x, z), y = own > 0 ? Math.max(0, smoothly(all, x, z)) : 0; return own >= 1 ? y : y * own + Math.max(0, straight(ISLANDS, x, z)) * (1 - own);
}
/** 1 on the land of the stage, 0 at its border. */
const inside = (x: number, z: number) => smooth(1, 45, Math.min(x - SKERRIES.x, SKERRIES.x + SKERRIES.w - x, z - SKERRIES.z, SKERRIES.z + SKERRIES.h - z));
/** Height as it was measured, without the border of the stage. */
export const measured = (x: number, z: number) => straight(all, x, z);
/** How deep the sea is, in metres; 0 on land. */
export function depthOf(x: number, z: number): number {
  offshore ??= distances(W, H, (i, j) => heights[j * W + i]! > 0.05);
  const u = Math.max(0, Math.min(W - 1.001, (x - G.x) / G.step)), v = Math.max(0, Math.min(H - 1.001, (z - G.z) / G.step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = j * W + i, d = offshore;
  const far = ((d[n]! * (1 - a) + d[n + 1]! * a) * (1 - b) + (d[n + W]! * (1 - a) + d[n + W + 1]! * a) * b) * G.step, own = inside(x, z), deep = Math.min(DEEP, far * FALLS);
  return own >= 1 ? deep : deep * own + Math.max(0, -straight(ISLANDS, x, z)) * (1 - own);
}

/** How many metres a point of the survey lies under what is around it, twelve metres off. */
const hollows: Grid = { ...all, at: heights.map((y, n) => { const i = n % W, j = (n - i) / W, get = (a: number, b: number) => heights[Math.max(0, Math.min(H - 1, b)) * W + Math.max(0, Math.min(W - 1, a))]!; return (get(i + 3, j) + get(i - 3, j) + get(i, j + 3) + get(i, j - 3)) / 4 - y; }) };
/** How much snow lies at a place, 0 to 1. Close to this sea it never stays long: late in the winter some is left in hollows, and none where the spray gets. Where each patch lies is invented. */
export function snowAt(x: number, z: number): number {
  const y = straight(all, x, z); if (y < 2) return 0;
  const patch = rolling(x * 0.027 + 3, z * 0.019, 84) * 0.6 + rolling(x * 0.085, z * 0.07, 85) * 0.3 + rolling(x * 0.31, z * 0.31, 86) * 0.1, hollow = Math.max(-0.2, Math.min(0.24, straight(hollows, x, z) * 0.16));
  return smooth(0.64, 0.74, patch + hollow) * smooth(2, 4.5, y);
}
/** Metres from a place to the road. */
const toRoad = (x: number, z: number) => { let far = Infinity; for (let k = 0; k + 1 < POINTS.length; k++) { const [a, b] = POINTS[k]!, [c, d] = POINTS[k + 1]!, u = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); far = Math.min(far, Math.hypot(x - a - (c - a) * u, z - b - (d - b) * u)); } return far; };
/** The houses as they were measured: those beside the road, the fishing village on Håholmen, and the farms on the islands beyond. What each is used for comes from the register. Those at the very border are left out. */
export const HOUSES: readonly House[] = beyond.houses.filter(([x, z]) => x! > ISLANDS.x + 30 && x! < ISLANDS.x + (ISLANDS.width - 1) * ISLANDS.step - 30 && z! > ISLANDS.z + 30 && z! < ISLANDS.z + (ISLANDS.height - 1) * ISLANDS.step - 30).map(([x, z, deg, w, d, ridge, eaves, , kind]) => ({ x: x!, z: z!, turn: (deg! * Math.PI) / 180, w: w!, d: d!, ridge: ridge!, eaves: eaves!, deck: 0, far: toRoad(x!, z!), kind: kind! }));
/** Beside a bridge what stands up is no tree. */
const atBridge = (x: number, z: number) => POINTS.some(([a, b], k) => Math.hypot(a - x, b - z) < 20 && BRIDGES.some(([from, to]) => k * road.step > from * long - 12 && k * road.step < to * long + 12));
/** Trees and bushes: x, z and height. Which kind they are nobody measured. */
export const TREES = beyond.trees.map(([x, z, h]) => [x!, z!, h!] as const).filter(([x, z]) => heightOf(x, z) > 0.8 && !atBridge(x, z));
