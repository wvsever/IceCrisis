/**
 * E10 over the islands at Hamnøy, Toppøya, Olenilsøya, Sakrisøya and Andøya to Reine in Lofoten, as it was measured: road, ground, shores, bridges, where the houses, the racks of cod and the trees stand, and the peaks around. From height data of Kartverket (CC BY 4.0, changed).
 * `hamnoy.json` is a copy of the file of the Arctic Factory with the same name, byte for byte; a test compares them. Everything lies one to one; the way from Hamnøy to Reine, to the south-west, is -z, and y = 0 is the sea.
 */
import { distances } from '../../../../arctic-engine/core/distance.ts';
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import data from './hamnoy.json' with { type: 'json' };
import { onMesh, smoothly, straight, type Grid } from './survey.ts';

/** How deep the sea gets beside the road, in metres, and how much it falls for each metre from the shore. Nobody measured it. */
const DEEP = 9, FALLS = 0.42;
/** The rows hold pieces of land: where one begins, its first height, and the steps to the next points. All else is sea, which goes down from the shore below zero. */
function grid({ x, z, step, unit, width, height, rows }: typeof data.ground) {
  const at = new Float32Array(width * height); rows.forEach((row, j) => { for (const [from, first, ...steps] of row) { let n = j * width + from!, y = first!; at[n] = y * unit; for (const v of steps) at[++n] = (y += v) * unit; if (n >= (j + 1) * width) throw new RangeError(`Row ${j} of the survey is too long`); } });
  const off = distances(width, height, (i, j) => at[j * width + i]! > 0), land: Grid = { x, z, step, width, height, at: at.slice() }; for (let n = 0; n < at.length; n++) if (off[n]! > 0) at[n] = -Math.min(DEEP, off[n]! * step * FALLS);
  return { land, all: { x, z, step, width, height, at } as Grid, off };
}
const near = grid(data.ground), long = (data.road.length - 1) * 5, { off } = near;
export const ATTRIBUTION = data.attribution;
/** The peaks, with a point every twenty-five metres, below zero in the sea. The corners of the stage are points of it. */
export const PEAKS = grid(data.peaks).all;
export const LAND = { x: near.all.x, z: near.all.z, w: (near.all.width - 1) * near.all.step, h: (near.all.height - 1) * near.all.step } as const;
/** The middle of the road and its height, every five metres. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const), HEIGHTS = data.road.map((p) => p[2]!);
export const BRIDGES = data.bridges.map(([a, b]) => [a! / long, b! / long] as const);
/** The same land as it was measured, without the border of the stage. */
export const measured = (x: number, z: number) => straight(near.land, x, z);
const get = (i: number, j: number) => near.land.at[Math.max(0, Math.min(near.land.height - 1, j)) * near.land.width + Math.max(0, Math.min(near.land.width - 1, i))]!;
/** How much the land rises for each metre, at the points of the survey. */
const steep: Grid = { ...near.land, at: near.land.at.map((_, n) => { const i = n % near.land.width, j = (n - i) / near.land.width; return Math.hypot(get(i + 1, j) - get(i - 1, j), get(i, j + 1) - get(i, j - 1)) / (2 * near.land.step); }) };
export const steepAt = (x: number, z: number) => straight(steep, x, z);

/** Metres to the line where the land of the stage gives way to the peaks around: below zero beyond it. Over low land and the sea that is the border. High up it winds as much as a hundred and forty metres farther in, as a straight edge on a mountainside is seen from kilometres away. */
export function joint(x: number, z: number): number { const rim = Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z); return rim > 190 ? rim : rim - smooth(18, 60, straight(PEAKS, x, z)) * (18 + 125 * smooth(0.25, 0.75, rolling(x * 0.011, z * 0.011, 93) * 0.65 + rolling(x * 0.034, z * 0.034, 94) * 0.35)); }
/** Land above zero and the floor of the sea below it. What is finer than the survey is invented: steep rock is broken into ribs. Towards the line where the peaks take over it lies on them, and beyond it just under them. */
function high(x: number, z: number): number {
  const far = joint(x, z), own = smooth(1, 45, far); if (own <= 0) return onMesh(PEAKS, x, z) - Math.min(2.5, Math.max(0, -far) * 0.12);
  const y = smoothly(near.all, x, z), s = y > 0 ? smooth(0.5, 1.2, steepAt(x, z)) * smooth(0, 3, y) : 0, here = y + (s > 0 ? s * ((rolling(x * 0.16, z * 0.16, 91) - 0.5) * 3 + (rolling(x * 0.41, z * 0.41, 92) - 0.5) * 1.5) : 0); return own < 1 ? here * own + onMesh(PEAKS, x, z) * (1 - own) : here;
}
export const heightOf = (x: number, z: number) => Math.max(0, high(x, z));
/** How deep the sea is, in metres; 0 on land. */
export const depthOf = (x: number, z: number) => Math.max(0, -high(x, z));

/** Metres from a place to the road, and the way there. */
function toRoad(x: number, z: number) { let far = Infinity, tx = 0, tz = 0; for (let k = 0; k + 1 < POINTS.length; k++) { const [a, b] = POINTS[k]!, [c, d] = POINTS[k + 1]!, u = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))), ex = x - a - (c - a) * u, ez = z - b - (d - b) * u, l = Math.hypot(ex, ez); if (l < far) { far = l; tx = ex / l; tz = ez / l; } } return { far, tx, tz }; }
/** Where the sea lies farther than this from every shore and from the road, its floor is flat: most of the land of the stage, which need not be worked out. */
const plain = (() => { const { width: W, height: H, step, x: X, z: Z } = near.all, out = new Uint8Array(W * H); for (let j = 10; j < H - 10; j++) for (let i = 10; i < W - 10; i++) if (off[j * W + i]! * step > 32) out[j * W + i] = 1; for (const [x, z] of POINTS) { const i0 = Math.round((x - X) / step), j0 = Math.round((z - Z) / step); for (let j = Math.max(0, j0 - 14); j <= Math.min(H - 1, j0 + 14); j++) out.fill(0, j * W + Math.max(0, i0 - 14), j * W + Math.min(W, i0 + 15)); } return out; })();
export const openSea = (x: number, z: number) => (plain[Math.round((z - near.all.z) / near.all.step) * near.all.width + Math.round((x - near.all.x) / near.all.step)] ? DEEP : 0);

/** Metres that the planks of a quay lie over the level of the survey, so that they cover the ground where that is as high. */ const OVER = 0.07;
/** A quay as it was measured: the height of its planks over the sea, and its corners. What it is built of is invented. */
export interface Quay { readonly y: number; readonly ring: readonly (readonly [x: number, z: number])[] }
export const QUAYS: readonly Quay[] = data.quays.map(([y, ...at]) => ({ y: y! + OVER, ring: Array.from({ length: at.length / 2 }, (_, n) => [at[n * 2]!, at[n * 2 + 1]!] as const) }));
/** Narrow bridges and jetties for people on foot: both ends and the height. */
export const FOOTBRIDGES = data.footbridges.map(([x0, z0, x1, z1, y]) => ({ from: [x0!, z0!] as const, to: [x1!, z1!] as const, y: y! }));
/** Quays that float, with boats on both sides: both ends. */
export const FLOATS = data.floats.map(([x0, z0, x1, z1]) => ({ from: [x0!, z0!] as const, to: [x1!, z1!] as const }));
/** Height of the planks at a place, or 0 where there are none. */
const within = (all: readonly Quay[]) => { const boxes = all.map(({ y, ring }) => ({ y, ring, x0: Math.min(...ring.map((p) => p[0])), x1: Math.max(...ring.map((p) => p[0])), z0: Math.min(...ring.map((p) => p[1])), z1: Math.max(...ring.map((p) => p[1])) })); return (x: number, z: number): number => { for (const { y, ring, x0, x1, z0, z1 } of boxes) { if (x < x0 || x > x1 || z < z0 || z > z1) continue; let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i]!, [c, d] = ring[j]!; if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) on = !on; } if (on) return y; } return 0; }; };
export const quayAt = within(QUAYS);

/** A house as it was measured. */
export interface House { readonly x: number; readonly z: number; /** From x to z, the way its ridge runs. */ readonly turn: number; /** Along the ridge and across it. */ readonly w: number; readonly d: number; /** Heights over the sea. */ readonly ridge: number; readonly eaves: number; /** It stands on posts, with a deck around it at this height; 0 on land. */ readonly deck: number; /** Metres from its middle to the road. */ readonly far: number; /** What it is used for, as a number of the register of buildings, where that is known. */ readonly kind?: number }
/** Metres that a deck goes out beyond the walls, and the least from a wall to the middle of the road. */
export const APRON = 1.1, CLEAR = 6.4;
/** Those few that reach too close to the road for a car at speed are moved back from it, by some metres at most. What has its middle or two of its corners over the water stands on posts; where only one corner reaches over it, or a quay is there, the house stands on that ground with a wall below it. */
export const HOUSES: readonly House[] = data.houses.map(([x, z, deg, w, d, ridge, eaves]) => {
  const turn = (deg! * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn), way = toRoad(x!, z!), out = Math.abs(way.tx * c + way.tz * s) * (w! / 2) + Math.abs(way.tz * c - way.tx * s) * (d! / 2), over = (x: number, z: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, 0]].filter(([a, b]) => { const px = x + (c * a! * w! - s * b! * d!) / 2, pz = z + (s * a! * w! + c * b! * d!) / 2; return Math.max(heightOf(px, pz), quayAt(px, pz)) < 0.9; }).length;
  const wet = over(x!, z!) > 1, room = CLEAR + (wet ? APRON : 0) + out, back = Math.max(0, room - way.far), px = x! + way.tx * back, pz = z! + way.tz * back, floor = eaves! - (eaves! > 7.6 ? 5.3 : 2.9);
  return { x: px, z: pz, turn, w: w!, d: d!, ridge: ridge!, eaves: eaves!, deck: wet ? Math.max(1.7, Math.min(4.5, floor)) : 0, far: way.far + back };
});
/** Houses on land that end where the water begins stand at the edge of a quay, which the survey cannot see under them. So along such a wall there is a quay of a few planks, as on photographs; its height is that of the ground under the house. */
const WALK = 1.7;
export const FRONTS: readonly Quay[] = HOUSES.flatMap((h, n) => {
  const y = data.houses[n]![7]!, c = Math.cos(h.turn), s = Math.sin(h.turn), at = (a: number, b: number) => [h.x + c * a - s * b, h.z + s * a + c * b] as const; if (h.deck || y < 1.6 || y > 4.5 || h.far < 30) return [];
  return ([[h.w / 2, h.d / 2, 0, 1], [h.w / 2, h.d / 2, 0, -1], [h.d / 2, h.w / 2, 1, 1], [h.d / 2, h.w / 2, 1, -1]] as const).flatMap(([half, out, ends, way]) => {
    const on = (u: number, o: number) => (ends ? at((out + o) * way, u) : at(u, (out + o) * way)), many = Math.ceil((2 * half) / 2), wet = Array.from({ length: many }, (_, i) => heightOf(...on(-half + ((i + 0.5) * 2 * half) / many, 5)) <= 0), from = wet.indexOf(true), to = wet.lastIndexOf(true) + 1; if (half < 4 || wet.filter(Boolean).length < 0.6 * (to - from) || (to - from) * 2 < 8) return [];
    const a = -half + (from * 2 * half) / many, b = -half + (to * 2 * half) / many; if (quayAt(...on((a + b) / 2, 1))) return []; return [{ y: y + OVER, ring: [on(a, -0.5), on(b, -0.5), on(b, WALK), on(a, WALK)] }];
  });
});
/** What a car stands on: the planks of all quays. */
export const planks = within([...QUAYS, ...FRONTS]);
/** Trees: x, z and height. Which kind they are nobody measured. */
export const TREES = data.trees.map(([x, z, h]) => [x!, z!, h!] as const).filter(([x, z]) => heightOf(x, z) > 0.4);
/** Racks in their fields: x, z and the way the rows run. The fields were measured; the racks in them are of one size, which is invented. */
export const RACKS = data.racks.flatMap(([x, z, deg, w, d]) => {
  const turn = (deg! * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn), many = Math.max(1, Math.floor(w! / 8.3)), rows = Math.max(1, Math.floor(d! / 4.4)), out: (readonly [number, number, number])[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < many; i++) { const a = (i - (many - 1) / 2) * 8.3, b = (j - (rows - 1) / 2) * 4.4, px = x! + c * a - s * b, pz = z! + s * a + c * b; if (heightOf(px, pz) > 0.9 && HOUSES.every((h) => Math.hypot(h.x - px, h.z - pz) > Math.max(h.w, h.d) / 2 + 4)) out.push([px, pz, turn]); } return out;
});
