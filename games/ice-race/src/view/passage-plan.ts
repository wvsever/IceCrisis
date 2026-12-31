/**
 * Where everything around Icebreaker Passage stands, and every lamp there. The tests check that nothing stands in the water, in the way or in something else.
 * The landscape gives each lamp here its body; whoever draws light reads the same two lists.
 */
import { PASSAGE, SHIP } from '../sim/passage.ts';
import { RAMP } from '../sim/track.ts';

/** Half the width, and how far it reaches to its front and to its back, in metres. */
export const SIZES = {
  'house-red': [5.9, 5.8, 5.6], 'house-blue': [5.3, 5.2, 5.1], 'house-yellow': [5.8, 5.6, 5.6], 'house-large': [9.5, 9.7, 6.2], hut: [3.6, 3.4, 3.4],
  containers: [2.7, 3.3, 3.4], container: [1.3, 3.1, 3.1], tanks: [3.4, 3.6, 3.6], mast: [9.5, 10.7, 5.8], rack: [6.3, 3.3, 3.3], skiff: [1.9, 2.7, 2.7], crates: [2.1, 1.6, 1.5], flag: [0.4, 0.4, 0.4], snowmobile: [0.7, 3.7, 3.7],
  'supply-ship': [8.8, 35.3, 35.1], 'rescue-boat': [4.2, 10.5, 10.5], icebreaker: [11.8, 52.1, 54],
} as const satisfies Record<string, readonly [number, number, number]>;
export type Thing = keyof typeof SIZES;
/** `turn` is where the front looks: 0 is +z, a quarter turn is +x. */
export interface Spot { thing: Thing; x: number; z: number; turn: number; /** Height of its own sea, for a ship that is frozen in. Everything else stands on the ground. */ y?: number }

const { bank, LENGTH, pointAt, RAMPS } = PASSAGE;
/** On the bank, `inland` metres from the edge, with the front to the water, turned a little by `turn`. */
const shore = (thing: Thing, part: number, side: 1 | -1, inland: number, turn = 0): Spot => {
  const s = part * LENGTH, p = pointAt(s, side * (bank(s, side).edge + inland));
  return { thing, x: p.x, z: p.z, turn: Math.atan2(p.tz * side, -p.tx * side) + turn };
};
const land = (thing: Thing, x: number, z: number, turn: number, y?: number): Spot => ({ thing, x, z, turn, ...(y === undefined ? {} : { y }) });

/** Parts of the lap with level ground, and the side: the camp right of the start, and the settlement at the far bend. */
export const CAMP = [-0.012, 0.09, 1] as const, SETTLEMENT = [0.718, 0.818, -1] as const;
/** The ice around the boat that lies fast near the lighthouse, and around the supply ship, where it is only a little calmer than elsewhere. */
export const HAVEN = [0.375, 0.485, -1] as const, WINTER = [[0.685, 0.785, 1], [0.855, 0.915, 1]] as const;
/** Old, deep blue ice stands along the narrow bends in the middle of the way back. */
export const OLD_ICE = [0.505, 0.662] as const;
/** The lighthouse on its rock: its middle, the ground there, and the height of the lamp. */
export const LIGHT = { x: 112, z: 58, foot: 1.2, lamp: 14.6 } as const;

export const SPOTS: readonly Spot[] = [
  // The camp of the people whom the icebreaker brought: huts with their doors to the lead, stores behind them, and what they drove up last at the edge.
  land('house-red', -60, -48, Math.PI - 0.12), land('hut', -73, -50.5, Math.PI + 0.25), land('hut', -47.5, -50, Math.PI - 0.3), land('hut', -84, -45, Math.PI + 0.5),
  land('containers', -73, -39, 1.45), land('container', -63.5, -37, 1.75), land('container', -36, -50, 2.6), land('tanks', -40.5, -40, 0.2), land('mast', -88, -28, 0.6),
  land('crates', -66.5, -57, 2.9), land('crates', -52.5, -58.5, 3.5), land('snowmobile', -70, -61.5, 1.9), land('snowmobile', -56.5, -63.5, 1.35), land('skiff', -44, -60, 0.9),
  land('flag', -64, -64.5, 0), land('flag', -61, -64.8, 0), land('flag', -80, -56, 0),
  // Ships that the ice has kept for the winter.
  land('supply-ship', -86, 2, Math.PI - 0.42, 1.15), land('rescue-boat', 104, 21.5, 0.22, 1.05), land('hut', 115, 30.5, -1.6), land('snowmobile', 98.6, 34.5, 0.4),
  // The settlement at the far bend, in two rows.
  shore('house-red', 0.738, -1, 14, 0.1), shore('house-yellow', 0.7575, -1, 13), shore('house-blue', 0.776, -1, 14, -0.12), shore('house-red', 0.797, -1, 16.2, 0.1),
  shore('house-large', 0.7675, -1, 32, 0.05), shore('house-blue', 0.746, -1, 30, 0.1), shore('house-yellow', 0.788, -1, 31, -0.1),
  shore('skiff', 0.747, -1, 4, 1.2), shore('skiff', 0.752, -1, 4.2, 1), shore('crates', 0.768, -1, 3.2), shore('rack', 0.8115, -1, 6, 0), shore('flag', 0.7665, -1, 6), shore('snowmobile', 0.727, -1, 4.2, 1.4),
];

type Way = readonly [number, number, number];
/** One lamp. Places are in metres, x and z in the world and y over the sea; on the ship they are in its own room, see SHIP_LAMPS. */
export interface Lamp {
  /** `flood` lights a place, `search` is a narrow beam, `beacon` turns (the lighthouse); the others are small lights that are meant to be seen. */
  kind: 'flood' | 'search' | 'beacon' | 'marker' | 'ramp' | 'sign';
  x: number; y: number; z: number; /** sRGB. */ colour: number;
  /** Light in candela, as three.js counts it: this much falls on a surface one metre away. */ strength: number;
  /** Metres after which nothing of it is left. */ reach: number;
  /** Where it shines, one long, and half the angle of its cone in radians. Without them it shines all around. */ to?: Way; cone?: number;
  /** Width of its glass, in metres. */ size: number;
  /** It stands on a pole of its own, which goes down to the ground. */ pole?: true; /** Its housing is part of something else. */ bare?: true;
}
const WARM = 0xffc27a, WHITE = 0xfff0d6, AMBER = 0xffa94d, RED = 0xff3b1f, GREEN = 0x2dff7a;
const towards = (from: Way, to: Way): Way => { const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const, l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l]; };
const flood = (at: Way, to: Way, strength: number, reach: number, colour = WARM, more: Partial<Lamp> = {}): Lamp => ({ kind: 'flood', x: at[0], y: at[1], z: at[2], colour, strength, reach, to: towards(at, to), cone: 0.85, size: 0.46, ...more });
const small = (kind: Lamp['kind'], x: number, y: number, z: number, colour: number, strength: number, reach: number, size: number): Lamp => ({ kind, x, y, z, colour, strength, reach, size });

/** Marker lights on the edge of the ice: in pairs along the lead, and one on each headland of the way back. */
const MARKS: readonly (readonly [number, 1 | -1])[] = [
  ...[0.034, 0.078, 0.12, 0.163, 0.206, 0.247].flatMap((part) => [[part, 1], [part, -1]] as const), [0.292, -1], [0.335, -1], [0.385, 1], [0.45, -1], [0.505, -1], [0.55, -1], [0.6, -1], [0.645, 1], [0.72, 1], [0.8, -1], [0.855, -1], [0.9, 1], [0.965, -1],
];
const start = pointAt(0);
/** The lamps under the gantry, as places on it: metres to the right, and which way they look along the race. */
const GANTRY = [-14.5, -8.6, 8.6, 14.5].flatMap((x) => [1, -1].map((way) => [x, way] as const));

/** Every lamp that stands still. */
export const LAMPS: readonly Lamp[] = [
  // The gantry lights the water under it.
  ...GANTRY.map(([side, way]): Lamp => { const at: Way = [start.x + start.tx * way * 1.09 - start.tz * side, 8.53, start.z + start.tz * way * 1.09 + start.tx * side]; return flood(at, [at[0] + start.tx * way * 9.1, 0, at[2] + start.tz * way * 9.1], 120, 26, WARM, { size: 0.4, bare: true }); }),
  // Four masts in the camp and two in the settlement.
  flood([-67.5, 7.4, -60], [-60, 2, -51], 170, 34, WARM, { pole: true }), flood([-50, 7.2, -56], [-55, 1.5, -64], 170, 34, WARM, { pole: true }), flood([-80, 7.6, -51], [-74, 2, -58], 150, 32, WARM, { pole: true }), flood([-55, 7.6, -40.5], [-65, 2, -42], 150, 30, WHITE, { pole: true }),
  ...([[0.7565, 5.4, -4], [0.7805, 11.5, 5]] as const).map(([part, inland, way]): Lamp => { const s = part * LENGTH, p = pointAt(s, -(bank(s, -1).edge + inland)), q = pointAt(s + way, -(bank(s, -1).edge + inland + 6)); return flood([p.x, 7.6, p.z], [q.x, 2.4, q.z], 130, 30, WARM, { pole: true }); }),
  // On the ships that are frozen in: over the cargo deck, and on the arch of the boat.
  ...SPOTS.flatMap(({ thing, x, z, turn, y = 0 }): Lamp[] => {
    const c = Math.cos(turn), i = Math.sin(turn), on = (a: number, up: number, b: number): Way => [x + a * c + b * i, y + up, z - a * i + b * c];
    if (thing === 'supply-ship') return [flood(on(3.4, 18.9, 16.4), on(2, 3, -6), 260, 48), flood(on(-3.4, 18.9, 16.4), on(-2, 3, -12), 260, 48), flood(on(0, 18.9, 25.6), on(0, 0, 46), 200, 40)];
    return thing === 'rescue-boat' ? [flood(on(1.1, 5.9, -2.2), on(3, 0, -12), 90, 26, WHITE, { size: 0.3 }), flood(on(-1.1, 5.9, -0.6), on(-5, 0, 12), 90, 26, WHITE, { size: 0.3 })] : [];
  }),
  { ...small('beacon', LIGHT.x, LIGHT.lamp, LIGHT.z, 0xffe2a4, 900, 110, 1.24) },
  ...MARKS.map(([part, side]) => { const s = part * LENGTH, p = pointAt(s, side * (bank(s, side).edge + 2.5)); return { ...small('marker', p.x, 3.1, p.z, AMBER, 9, 9, 0.24), pole: true as const }; }),
  // On top of the flags of each ramp.
  ...RAMPS.flatMap((r) => [-1, 1].map((side) => { const along = RAMP.half - 0.35, across = side * (RAMP.wide - 0.05); return small('ramp', r.x + r.tx * along - r.tz * across, 3.36, r.z + r.tz * along + r.tx * across, 0xff5a26, 5, 7, 0.17); })),
];

/** The lamps of the icebreaker, in its own room: the bow looks along +z, starboard is -x, and the sea stands at 0. The ship lies where the mover `icebreaker` is, turned by atan2(ax, az). */
export const SHIP_LAMPS: readonly Lamp[] = [
  // Over the landing deck and the wash behind it.
  ...[-4.2, 4.2].map((x) => flood([x, 15.35, -23.7], [x * 1.3, 0, -72], 700, 80, WARM, { cone: 0.7, size: 0.6 })), ...[-9.1, 9.1].map((x) => flood([x, 11.9, -51.9], [x * 0.8, 0, -64], 320, 44, WARM, { cone: 0.8, size: 0.46 })),
  // From the roof of the bridge over the decks aft, and from the ends of the wings down its sides.
  ...[-7.2, 7.2].map((x) => flood([x, 22.75, 7.6], [x * 1.1, 8, -14], 380, 46)), ...[-1, 1].map((k) => flood([k * 11, 21.7, 11.6], [k * 17, 0, 6], 260, 36)),
  // Two beams that look for a way through the ice.
  ...[-1, 1].map((k): Lamp => ({ kind: 'search', x: k * 8.6, y: 23.2, z: 18.6, colour: 0xfff6e6, strength: 9000, reach: 190, to: towards([k * 8.6, 23.2, 18.6], [k * 7, 0, 112]), cone: 0.085, size: 0.8 })),
  // Port red, starboard green, white on both masts and at the stern.
  small('sign', 11.45, 22.45, 12.2, RED, 14, 12, 0.34), small('sign', -11.45, 22.45, 12.2, GREEN, 14, 12, 0.34), small('sign', 0, 36.5, 11.4, WHITE, 26, 16, 0.34), small('sign', 0, 18.6, 48.1, WHITE, 18, 14, 0.3), small('sign', 0, 9.3, -52.15, WHITE, 12, 12, 0.3),
];
/** The mover that is the ship, and those that are floes. */
export const isShip = (o: { kind: string }) => o.kind === 'icebreaker', isFloe = (o: { kind: string }) => o.kind === 'floe';
/** Outline of the hull in the rules: half the length and half the width. */
export const HULL = { long: SHIP.long, wide: SHIP.wide } as const;
