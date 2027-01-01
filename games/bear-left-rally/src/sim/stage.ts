/**
 * The first stage: a road ploughed over the frozen fjord, from the settlement to the glacier end. It is as much data as it can be.
 * The origin lies in the middle of the land; in the fjord of the Arctic Factory that is the point FJORD. North, up the fjord, is -z.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { groundOf, type Ground } from '../../../../arctic-engine/sim/ground.ts';
import { between, DEEP, ICE, LOOSE, PACKED, type Surface } from '../../../../arctic-engine/sim/car.ts';
import { notesOf, type Note } from '../../../../arctic-engine/sim/pace-notes.ts';
import { roadOf, type Road } from '../../../../arctic-engine/sim/road.ts';
import { solidOf, type Solid } from './solid.ts';

/** Where the origin of the stage lies in the landscape that the README names, in metres. */
export const FJORD = [35, -3740] as const;
export const LAND = { x: -360, z: -720, w: 720, h: 1440 } as const;
/** Metres between the points of the heights. */ export const CELL = 1;
/** Half the width of the ploughed road, and metres from its middle to the foot of the snow bank. */
export const LANE = 3.6, EDGE = 5;
/** Height of the sea ice over the water. */ const SHEET = 0.45;
/** The way the wind blows, down the fjord, and its speed. */
export const WIND = { x: 0.28, z: 0.96, speed: 4.2 } as const;
/** The icebreaker that lies frozen in beside the road: nothing is piled up there. */
export const SHIP = { x: 170, z: 410, clear: 62 } as const;

const POINTS = [
  [300, 690], [262, 655], [190, 630], [95, 612], [10, 618], [-80, 585], [-180, 596], [-268, 560], [-300, 480], [-262, 405], [-180, 392], [-110, 420], [-40, 385], [-5, 310], [70, 262], [165, 270], [255, 292], [312, 250], [305, 180], [235, 140],
  [150, 168], [70, 130], [-20, 152], [-105, 190], [-205, 182], [-298, 128], [-292, 62], [-215, 34], [-130, 62], [-52, 20], [30, -12], [125, 18], [220, -6], [305, -62], [300, -148], [222, -186], [140, -150], [60, -172], [-15, -142], [-100, -158],
  [-190, -142], [-286, -196], [-306, -280], [-236, -336], [-150, -300], [-72, -342], [20, -318], [112, -352], [206, -330], [298, -392], [292, -478], [205, -520], [110, -488], [25, -536], [-66, -508], [-150, -560], [-232, -600], [-288, -668],
] as const;
/** Rises of the road: place on the stage (0 to 1), half its length in metres, and height. Short steep ones are jumps. */
const RISES = [[0.062, 40, 1.9], [0.125, 26, 1.9], [0.19, 55, 3.2], [0.262, 20, 1.5], [0.335, 46, 3], [0.402, 24, 1.9], [0.47, 60, 3.8], [0.536, 20, 1.55], [0.6, 42, 2.8], [0.655, 30, 2.3], [0.72, 55, 3.6], [0.79, 21, 1.6], [0.85, 36, 2.6], [0.905, 24, 1.85]] as const;
/** Where the wind has swept the road down to the ice: from and to on the stage. */
const SWEPT = [[0.03, 0.052], [0.145, 0.172], [0.3, 0.32], [0.435, 0.455], [0.565, 0.59], [0.69, 0.706], [0.815, 0.838], [0.925, 0.945]] as const;

export interface Stage {
  readonly name: string; readonly road: Road; readonly ground: Ground; readonly notes: readonly Note[];
  /** Metres along the road: where the clock starts, where a time is taken on the way, and where it stops. */ readonly start: number; readonly splits: readonly number[]; readonly finish: number;
  /** The slowest times for gold, silver and bronze, in ticks of the rules. */ readonly medals: readonly [number, number, number];
  /** Share of bare ice at a place. */ ice(x: number, z: number): number;
  /** What stands beside the road. */ readonly solid: Solid;
  /** What a wheel stands on. */ surface(x: number, z: number): Surface;
}

function make(): Stage {
  const road = roadOf(POINTS), { length } = road;
  const swept = (s: number) => { let most = 0; for (const [a, b] of SWEPT) most = Math.max(most, smooth(a * length - 8, a * length + 8, s) * (1 - smooth(b * length - 8, b * length + 8, s))); return most; };
  const level = (s: number) => { let y = SHEET + 0.5; for (const [part, half, high] of RISES) { const d = Math.abs(s - part * length) / half; if (d < 1) y += high * (1 - smooth(0, 1, d)); } return y + (rolling(s * 0.06, 3, 21) - 0.5) * 0.24; };
  const ice = (x: number, z: number) => {
    const { s, far } = road.locate(x, z);
    if (far < EDGE + 1) return swept(s) * (0.35 + 0.65 * smooth(0.28, 0.5, rolling(x * 0.13, z * 0.05, 31))) * (1 - smooth(LANE - 0.2, LANE + 1, far));
    // Clear ice between the drifts, farther out.
    return smooth(0.68, 0.76, rolling(x * 0.022, z * 0.014, 32)) * smooth(EDGE + 14, EDGE + 26, far);
  };
  const ground = groundOf(LAND, CELL, (x, z) => {
    const { s, side, far } = road.locate(x, z), way = side < 0 ? -1 : 1, along = x * WIND.x + z * WIND.z, across = z * WIND.x - x * WIND.z;
    // The land: drifts that lie along the wind, and ridges where the ice was pressed together under the snow.
    const ridge = 1 - Math.abs(rolling(across * 0.011 + 7, along * 0.006, 41) * 2 - 1), open = smooth(EDGE + 3, EDGE + 30, far), ship = smooth(SHIP.clear - 12, SHIP.clear + 20, Math.hypot(x - SHIP.x, (z - SHIP.z))), rim = smooth(4, 46, Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z));
    const wild = SHEET + ((rolling(across * 0.045, along * 0.016, 42) * 1.5 + rolling(across * 0.16, along * 0.05, 43) * 0.45) * (0.45 + 0.55 * open) + smooth(0.8, 0.97, ridge) * 3 * open * rolling(x * 0.07, z * 0.07, 44)) * (0.2 + 0.8 * ship) * rim;
    if (far > EDGE + 26) return wild;
    // Bends lean inwards a little. The sides are loose, and the plough has thrown up a wall.
    const turned = road.bend(s), own = level(s) - Math.max(-0.05, Math.min(0.05, turned * 1.6)) * Math.max(-7, Math.min(7, side)), rough = (rolling(x * 0.45, z * 0.45, 45) - 0.5) * (0.03 + 0.12 * smooth(LANE - 0.6, LANE + 1, far));
    const wall = smooth(EDGE - 1, EDGE + 1.4, far) * (0.95 + (rolling(s * 0.1, way * 9, 46) - 0.4) * 0.9) * (1 - smooth(EDGE + 2, EDGE + 7, far)) * smooth(0, 24, s) * (1 - smooth(length - 20, length, s));
    return own + rough + wall + (wild - own) * smooth(EDGE + 1.5, EDGE + 24, far);
  });
  const surface = (x: number, z: number) => {
    const far = road.locate(x, z).far, on = between(between(PACKED, LOOSE, smooth(LANE - 0.7, LANE + 0.5, far)), DEEP, smooth(EDGE - 0.4, EDGE + 1.2, far)); return between(on, ICE, far > EDGE + 12 ? 0 : ice(x, z));
  };
  const start = 20, finish = length - 70, clock = finish - start;
  // The notes read the smooth height, or every lump would be a crest.
  const notes = notesOf(road, { height: level, speed: 27 }), splits = [start + clock / 3, start + (clock * 2) / 3];
  return { name: 'Frozen Fjord', medals: [253 * 60, 264 * 60, 285 * 60], road, ground, notes, start, splits, finish, ice, surface, solid: solidOf({ road, ground, notes, edge: EDGE, start, splits, finish }) };
}
let made: Stage | null = null;
export const stage = (): Stage => (made ??= make());
