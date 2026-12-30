/** Where everything in the harbour stands. The tests check that nothing stands in the water, in the way or in something else. */
import { HARBOUR } from '../sim/harbour.ts';

/** Half the width, and how far it reaches to its front and to its back, in metres. */
export const SIZES = {
  'house-red': [5, 5.5, 5], 'house-blue': [5, 5.2, 4.5], 'house-yellow': [5.3, 5, 5.6], 'house-green': [5, 8.3, 4.5], 'house-large': [9.2, 9.6, 6.2], farmhouse: [6.2, 7.4, 7.2],
  cabin: [3.5, 7.4, 8.8], church: [4.4, 10.2, 9.2], hut: [2.9, 3.4, 2.9], boathouse: [3, 7.5, 4.5],
  containers: [2.7, 3.3, 3.4], container: [1.3, 3.1, 3.1], tank: [7, 7.9, 7], tanks: [3.4, 3.6, 3.6], mast: [9.5, 10.7, 5.8], rack: [6.3, 3.3, 3.3], skiff: [1.9, 2.7, 2.7], crates: [2.1, 1.6, 1.5], flag: [0.4, 0.4, 0.4], snowmobile: [0.7, 3.7, 3.7],
  jetty: [6.4, 12.3, 12.2], pier: [4.8, 15.4, 15], boat: [2.6, 6.3, 6.3], trawler: [5.7, 21.1, 21.1], buoy: [1.4, 1.4, 1.4],
} as const satisfies Record<string, readonly [number, number, number]>;
export type Thing = keyof typeof SIZES;
/** `turn` is where the front looks: 0 is +z, a quarter turn is +x. */
export interface Spot { thing: Thing; x: number; z: number; turn: number; /** Stands in the water, at the height of the sea. */ afloat: boolean }

const { bank, LENGTH, pointAt, OBSTACLES } = HARBOUR;
/** On the bank, `inland` metres from the edge, with the front to the water, turned a little by `turn`. */
const shore = (thing: Thing, part: number, side: 1 | -1, inland: number, turn = 0): Spot => {
  const s = part * LENGTH, p = pointAt(s, side * (bank(s, side).edge + inland));
  return { thing, x: p.x, z: p.z, turn: Math.atan2(p.tz * side, -p.tx * side) + turn, afloat: false };
};
const land = (thing: Thing, x: number, z: number, turn: number): Spot => ({ thing, x, z, turn, afloat: false });

/** What a boat can hit stands exactly where the rules say. */
const water: Spot[] = OBSTACLES.filter((o) => o.kind !== 'growler').map((o) => {
  const p = pointAt(o.s), way = Math.sign(o.side), thing = o.kind as Thing;
  if (thing !== 'jetty' && thing !== 'pier') return { thing, x: o.x, z: o.z, turn: Math.atan2(o.ax, o.az), afloat: true };
  const at = pointAt(o.s, o.side + way * (SIZES[thing][1] - o.radius)); return { thing, x: at.x, z: at.z, turn: Math.atan2(p.tz * way, -p.tx * way), afloat: true };
});

export const SPOTS: readonly Spot[] = [
  ...water,
  // The village on the slope to the right of the start, in three rows with the church above them.
  shore('house-red', 0.893, 1, 14, 0.1), shore('house-blue', 0.94, 1, 10, -0.1), shore('house-yellow', 0.965, 1, 11, 0.15), shore('house-green', 0.99, 1, 13), shore('house-red', 0.016, 1, 10, -0.12), shore('farmhouse', 0.045, 1, 13, 0.08), shore('house-blue', 0.155, 1, 12, 0.1),
  shore('house-yellow', 0.95, 1, 27, -0.1), shore('church', 0.003, 1, 33), shore('house-large', 0.036, 1, 33, 0.1), shore('house-red', 0.075, 1, 24, -0.2), shore('house-green', 0.105, 1, 22, 0.1), shore('house-blue', 0.135, 1, 25),
  shore('crates', 0.05, 1, 2.6), shore('skiff', 0.923, 1, 3.6, 1.3), shore('crates', 0.069, 1, 3.4), shore('flag', 0.004, 1, 4),
  // The freight quay to the left of the start.
  shore('containers', 0.03, -1, 5.5, Math.PI / 2), shore('containers', 0.045, -1, 5.5, Math.PI / 2), shore('container', 0.058, -1, 4.2, Math.PI / 2), shore('containers', 0.0375, -1, 12, Math.PI / 2), shore('tank', 0.096, -1, 12), shore('tanks', 0.119, -1, 6.5), shore('containers', 0.142, -1, 5.5), shore('container', 0.15, -1, 6),
  shore('boathouse', 0.978, -1, 15), shore('boathouse', 0.965, -1, 15), shore('rack', 0.94, -1, 8), shore('mast', 0.005, -1, 17),
  // Behind the first corner.
  shore('cabin', 0.225, 1, 9.5), shore('cabin', 0.243, 1, 9.5, 0.1), shore('house-yellow', 0.275, 1, 14), shore('crates', 0.288, 1, 3), land('rack', 84, -35, 0.2),
  // Between the quays in the middle.
  land('house-red', 67, -39, -0.9), shore('hut', 0.44, 1, 9), shore('skiff', 0.43, 1, 4, 0.9),
  shore('house-blue', 0.405, -1, 11), shore('house-green', 0.432, -1, 10.5, 0.1), shore('snowmobile', 0.418, -1, 2.4, 1.5), shore('farmhouse', 0.62, -1, 10.5), shore('hut', 0.645, -1, 9),
  // The quiet side, with fish drying in the wind.
  shore('rack', 0.732, 1, 5.5), shore('house-red', 0.73, 1, 18), shore('cabin', 0.775, 1, 10), shore('house-yellow', 0.784, 1, 12), shore('boathouse', 0.828, 1, 9), shore('house-blue', 0.86, 1, 15),
  land('house-large', -82, 29, 0.05), land('house-green', -51, 13, -0.4), shore('skiff', 0.66, -1, 4, 1),
];
