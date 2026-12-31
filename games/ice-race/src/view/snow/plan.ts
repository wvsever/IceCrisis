/** Where everything along the snow scooter course stands. The tests check that nothing stands in the way, in something else, or on ground that falls away under it. */
import { FJELL } from '../../sim/fjell.ts';
import { KICKER } from '../../sim/snow-course.ts';
import { SIZES as HARBOUR, type Thing as Stock } from '../harbour-plan.ts';

/** What this course has of its own: half its width, and how far it reaches to its front and back, in metres. */
const OWN = { icehut: [1.5, 1.7, 1.5], cairn: [1.5, 1.5, 1.5], varde: [2.6, 2.6, 2.6], sled: [0.7, 1.7, 1.7], weather: [1.7, 1.7, 1.7], wind: [1.6, 1.6, 1.6], signpost: [1.2, 0.6, 0.6] } as const satisfies Record<string, readonly [number, number, number]>;
export type Own = keyof typeof OWN;
export type Thing = Stock | Own;
export const SIZES: Record<Thing, readonly [number, number, number]> = { ...HARBOUR, ...OWN };
export const isOwn = (thing: Thing): thing is Own => thing in OWN;

/** How much the ground may rise and fall under a thing, in metres. Houses have walls and posts down to the ground. For what lies on the slope it is how far the ground may bulge. */
export const HOLDS: Partial<Record<Thing, number>> = {
  'house-red': 2.6, 'house-blue': 2.6, 'house-yellow': 2.6, 'house-green': 2.6, farmhouse: 2.8, cabin: 2.8, church: 1.7, hut: 1.8, boathouse: 1.6,
  mast: 3.6, rack: 1.5, tanks: 0.9, trawler: 0.5, boat: 0.4, flag: 0.5, cairn: 1.2, varde: 1.6, weather: 1.6, wind: 1, signpost: 1.2, skiff: 0.3, crates: 0.4, snowmobile: 0.4, sled: 0.3, icehut: 0.25,
};
/** These lie on the snow as it slopes. The others stand upright. */
export const LIES: ReadonlySet<Thing> = new Set<Thing>(['skiff', 'crates', 'snowmobile', 'sled', 'icehut']);

/** `turn` is where the front looks: 0 is +z, a quarter turn is +x. `sunk`: metres it stands lower than the ground, and `list` how far it leans over, for ships in the ice. */
export interface Spot { thing: Thing; x: number; z: number; turn: number; sunk?: number; list?: number }
const { bank, between, LENGTH, nearest, pointAt, RAMPS } = FJELL, Q = Math.PI / 2;
const land = (thing: Thing, x: number, z: number, turn = 0, more: Partial<Spot> = {}): Spot => ({ thing, x, z, turn, ...more });
/** `inland` metres behind the edge of the trail, with the front towards it. */
const beside = (thing: Thing, part: number, side: 1 | -1, inland: number, turn = 0): Spot => { const s = part * LENGTH, p = pointAt(s, side * (bank(s, side).edge + inland)); return { thing, x: p.x, z: p.z, turn: Math.atan2(p.tz * side, -p.tx * side) + turn }; };

export const SPOTS: readonly Spot[] = [
  // The village between the start and the lake: three rows on the slope, and the church on the rise at its end.
  land('house-red', -15.5, 73.2, 0.08), land('house-yellow', -3, 74, -0.1), land('house-blue', 11, 73.4, 0.06), land('house-yellow', 25, 73, -0.05), land('house-red', 39, 72.4, 0.1),
  land('house-blue', 3.5, 58.2, 0.15), land('farmhouse', 18, 57.7, -0.06), land('house-yellow', 32.4, 57.2, 0.1), land('house-red', 44.6, 54.6, -0.12),
  land('house-green', 3, 40.2, 0.1), land('house-blue', 27.6, 45.2, -0.05), land('church', -28.1, 51.4, -0.13),
  land('rack', 58, 75.7, 0.04), land('tanks', 76, 73.1, 0.05), land('skiff', 47.2, 74.9, 0.2), land('crates', -24, 79.6, -0.4), land('flag', -9.6, 79.4, 0.3), land('snowmobile', 25, 80.2, 1.6), land('sled', 4.4, 80.4, 1.3),
  // The start: the hut of those who take the times, and what the onlookers came with.
  land('hut', -61, 118.4, Math.PI + 0.06), land('crates', -54.6, 116.6, Math.PI), land('snowmobile', -41.9, 120.6, 3.3), land('snowmobile', -46.9, 120.5, 3.25), land('snowmobile', -43.9, 120, 3.3), land('flag', -66.6, 116.4, 2.6), land('sled', -57.4, 77, 1.9), land('snowmobile', -50, 77.2, 1.45), land('crates', -43.6, 77, 0.1), land('sled', -37.4, 78, 1.1),
  // The low shore behind it.
  land('farmhouse', -60.5, 130.5, Math.PI - 0.1), land('boathouse', -45, 129, 0.1), land('rack', -33.5, 129, 0.1), land('rack', -112, 126, 0.05), land('skiff', -97.5, 126, 0.5), land('skiff', -91.4, 126.4, 0.9), land('house-yellow', -154.4, 112, 1.9),
  // Inside the last bend.
  land('house-blue', -111.5, 80, 0.1), land('house-red', -98.9, 81.4, -0.05), land('crates', -91, 83, 0.1),
  // On the lake: a trawler and a small boat that the ice has caught, and huts for fishing.
  land('trawler', 62, 126, Q + 0.07, { sunk: 0.15, list: 0.05 }), land('boat', 29, 122.6, 2.5, { sunk: 0.1, list: -0.1 }), land('icehut', 0, 119.6, 2.6), land('icehut', 8.6, 122, -2.4), land('icehut', 19.4, 119.4, 3), land('icehut', 101, 116.4, 2.5), land('icehut', 109.6, 120.4, -2.9), land('snowmobile', 14.4, 123.4, 2), land('sled', 104.8, 118.4, 1), land('sled', 4, 123, 0.7),
  // The far shore, straight ahead when one comes over the ice.
  land('house-red', 143, 111.6, -Q - 0.1), land('house-yellow', 157, 105, -Q + 0.1), land('cabin', 157, 122.6, -Q - 0.1), land('boathouse', 137.6, 126, -Q), land('flag', 136, 104.4, -Q), land('skiff', 126.6, 120.9, 1), land('hut', 146.4, 95.6, -Q - 0.4),
  // A lookout on the hill inside the first bends.
  land('hut', 83.6, 51.4, 0.3), land('flag', 88.4, 48.4, 0.4), land('cairn', 77.6, 47, 0),
  // The climb: a hut that was left behind, inside the hairpin.
  land('hut', 27.8, -12.5, -1.15), land('sled', 37.6, -21.9, 0.6), beside('cairn', 0.272, -1, 7), beside('signpost', 0.322, -1, 5.6, 0.5), beside('cairn', 0.372, -1, 6.5),
  // The valley, and the way up from it.
  land('cabin', 98.9, -78, 1.1), land('snowmobile', 91.4, -67.6, 0.8), beside('signpost', 0.497, -1, 5.2, 0.5), beside('cairn', 0.552, -1, 6),
  // The top: the mast, a hut, instruments and the great cairn. All of the course can be seen from here, and they from all of it.
  land('mast', -50, -107.4, 0.35), land('cabin', -28.4, -111.3, 0.31), land('weather', -36, -108.6, 0.2), land('wind', -20.4, -110.6, 0), land('varde', -8.1, -127.5, 0.25), land('snowmobile', -34.1, -103.5, 1.8), land('crates', -61.6, -101, 0.2), beside('signpost', 0.602, -1, 5.7, 0.6), beside('cairn', 0.632, -1, 6),
  land('cabin', -61, -51.2, 1.5), land('sled', -49, -53.4, 2.2),
  // The way down.
  beside('cairn', 0.692, -1, 7.4), beside('signpost', 0.758, 1, 5.2, 0.5), land('hut', -78.6, 16, 0.4), beside('cairn', 0.836, 1, 6),
  land('hut', -165.4, 74, 1.4), land('snowmobile', -164.4, 81.4, 0.4),
];

/** The corners of what a thing takes up, and points between them. */
export function around({ thing, x, z, turn }: Spot, more = 0, steps = 1) {
  const [w, f, b] = SIZES[thing], c = Math.cos(turn), s = Math.sin(turn), out: { x: number; z: number }[] = [], at = (u: number, v: number) => out.push({ x: x + u * c + v * s, z: z - u * s + v * c });
  for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) at((w + more) * ((2 * i) / steps - 1), -b - more + ((f + b + 2 * more) * j) / steps); return out;
}
/** Metres from the edge of the trail to a place, below zero on the trail. */
export const inland = (x: number, z: number) => { const p = nearest(x, z); return p.far - bank(p.s, p.side < 0 ? -1 : 1).edge; };
/** Whether a place is at least `room` metres away from everything in the plan. */
export const free = (x: number, z: number, room: number) => SPOTS.every(({ thing, x: a, z: b, turn }) => { const [w, f, k] = SIZES[thing], c = Math.cos(turn), s = Math.sin(turn), dx = x - a, dz = z - b, u = dx * c - dz * s, v = dx * s + dz * c; return Math.hypot(Math.max(0, Math.abs(u) - w), Math.max(0, v - f, -k - v)) >= room; });

/** Outcrops of rock: part of the lap, side, metres behind the edge where they begin, their length along the trail, depth and height. */
export const CRAGS: readonly (readonly [part: number, side: 1 | -1, inland: number, long: number, deep: number, high: number])[] = [
  [0.243, 1, 6, 16, 8, 5], [0.33, -1, 5, 12, 5, 3], [0.36, -1, 6, 22, 9, 6], [0.375, 1, 4.6, 12, 4.5, 3], [0.405, -1, 7, 22, 8, 5.5],
  [0.482, 1, 6.5, 26, 10, 6.5], [0.53, -1, 4.6, 14, 5, 3.4], [0.585, 1, 9, 24, 8, 5], [0.668, -1, 5, 13, 5, 3.4], [0.683, 1, 5, 24, 8, 6], [0.705, 1, 4.6, 16, 6, 4.4], [0.728, -1, 5, 18, 7, 5], [0.744, -1, 6, 16, 7, 4.5],
  [0.79, -1, 5.5, 16, 6, 4], [0.812, -1, 5, 9, 5, 2.6], [0.865, 1, 6.5, 14, 6, 4], [0.88, -1, 4.6, 13, 5, 3.6], [0.893, 1, 7, 20, 9, 5.5],
];
/** Fences that catch the drifting snow: from and to. */
export const FENCES: readonly (readonly [number, number, number, number])[] = [[86, -87, 100, -88], [-88, -101, -73, -105], [-93, -37, -92, -51], [62, 38, 73, 33], [-169, 87, -168, 103], [-45, -47, -31, -52]];
/** The poles of the power line, from the last bend through the village to the lookout. */
export const POWER: readonly (readonly [number, number])[] = [[-118, 74.6], [-95, 72.4], [-70, 71.2], [-46.5, 68.4], [-20, 66.4], [4, 66.2], [29, 64.8], [52, 65], [70, 61], [79, 55]];
/** Places on the lake with holes for fishing. */
export const HOLES: readonly (readonly [number, number])[] = [[-1.4, 115.6], [5.6, 119.4], [11.4, 116], [20.8, 115], [16.6, 114.6], [98.6, 114.6], [106, 116.2], [112.8, 117.4]];

/** Bends that need a sign: from where to where on the lap, the way it goes (1 is right), and its tightest radius. */
export interface Bend { from: number; to: number; way: 1 | -1; radius: number; mid: number }
export const BENDS: readonly Bend[] = (() => {
  const step = 3, n = Math.floor(LENGTH / step), out: Bend[] = []; let now = null as Bend | null;
  for (let i = 0; i <= n; i++) {
    const s = i * step, a = pointAt(s - 7), b = pointAt(s + 7), k = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) / 14, way = k > 0 ? 1 as const : -1 as const, r = 1 / Math.max(1e-6, Math.abs(k));
    if (r < 40 && i < n) { if (now?.way !== way) { if (now) out.push(now); now = { from: s, to: s, way, radius: r, mid: s }; } now.to = s; if (r < now.radius) { now.radius = r; now.mid = s; } } else if (now) { out.push(now); now = null; }
  }
  return out.filter((b) => b.radius < 36);
})();
/** Boards with arrows, on the outside of a bend, and the nets where a scooter would fly far. */
export const BOARDS = BENDS.flatMap(({ from, to, way }) => { const side = -way as 1 | -1, n = Math.max(2, Math.min(5, Math.round((to - from + 14) / 11))); return Array.from({ length: n }, (_, k) => { const s = from - 4 + ((to - from + 8) * k) / (n - 1), at = side * (bank(s, side).edge + 2.7), p = pointAt(s, at), q = pointAt(s - 24, side * 3); return { s, x: p.x, z: p.z, way, turn: Math.atan2(q.x - p.x, q.z - p.z) }; }); });
export const NETS = BENDS.filter((b) => b.radius < 25).map(({ from, to, way }) => ({ from: from + 1, to: to + 9, side: -way as 1 | -1 }));
/** Metres behind the edge where a net stands. */
export const NET = 1.35;

/** Poles that show the way, about every twelve metres on both sides. */
export const MARKERS = (() => { const n = Math.round(LENGTH / 12); return Array.from({ length: n * 2 }, (_, k) => { const side = k % 2 ? 1 as const : -1 as const, s = ((Math.floor(k / 2) + 0.5) * LENGTH) / n, p = pointAt(s, side * (bank(s, side).edge + 0.75)); return { x: p.x, z: p.z, s, side }; }); })();
/** Two flags at the lip of every kicker, just beside its slope. */
export const LIPS = RAMPS.flatMap((r) => [-1, 1].map((k) => { const p = pointAt(r.s - 0.6, r.side + k * (KICKER.wide + KICKER.soft + 0.45)); return { x: p.x, z: p.z }; }));
/** Small flags that show the trail over the ice. */
export const ICEFLAGS = Array.from({ length: 14 }, (_, k) => { const side = k % 2 ? 1 as const : -1 as const, s = (0.05 + 0.0155 * Math.floor(k / 2)) * LENGTH, p = pointAt(s, side * (bank(s, side).edge + 0.5)); return { x: p.x, z: p.z }; });

/** Half the width of the gate over the start, to the middle of its legs. */
export const GATE = 15.2;
/** The line with the fish at one place of the course: its two poles, and the two knots from which they hang, all as [x, y, z]. */
export interface Hang { feet: readonly [Point, Point]; tops: readonly [Point, Point]; knots: readonly [Point, Point]; /** Height of the ground under each fish. */ ground: readonly [number, number] }
type Point = readonly [number, number, number];
/** A fish hangs this high over the ground, from its middle. */
export const FISH_AT = 2.05;
let hangs: readonly Hang[] | null = null;
/** Worked out when it is first asked for, as it needs the heights of the land. */
export const HANGS = () => hangs ??= Array.from({ length: FJELL.FISH.length / 2 }, (_, n): Hang => {
  const { height } = FJELL.snow, pair = [FJELL.FISH[n * 2]!, FJELL.FISH[n * 2 + 1]!] as const, s = pair[0].s, ground = [height(pair[0].a.x, pair[0].a.z), height(pair[1].a.x, pair[1].a.z)] as const, knot = Math.max(...ground) + 5.5;
  const feet = ([-1, 1] as const).map((side): Point => { const p = pointAt(s, side * (bank(s, side).edge + 2.2)); return [p.x, height(p.x, p.z), p.z]; }) as [Point, Point];
  return { feet, tops: feet.map(([x, y, z]): Point => [x, Math.max(knot + 1.15, y + 4.4), z]) as [Point, Point], knots: pair.map(({ a }): Point => [a.x, knot, a.z]) as [Point, Point], ground };
});
export { between };
