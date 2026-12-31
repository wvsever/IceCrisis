/** Where everything on the platform course stands or floats. */
import { PLATFORMS, SLALOM } from '../sim/slalom.ts';

/** Half the length along z and half the width of each thing at the water, in metres. */
export const SIZES = { gravity: [29, 41], jackup: [29, 30], wellhead: [8.5, 10], supply: [35.3, 8.8], icebreaker: [54, 11.8], trawler: [21.1, 5.7], boat: [6.3, 2.6], rescue: [10.4, 3.8], buoy: [1.4, 1.4] } as const satisfies Record<string, readonly [number, number]>;
export type Thing = keyof typeof SIZES;
export interface Spot { thing: Thing; x: number; z: number; /** Where the front looks: 0 is +z, a quarter turn is +x. */ turn: number }

const { LENGTH, OBSTACLES, pointAt } = SLALOM;
/** Beside the course, looking along it. */
const along = (thing: Thing, part: number, side: number, turn = 0): Spot => { const p = pointAt(part * LENGTH, side); return { thing, x: p.x, z: p.z, turn: Math.atan2(p.tx, p.tz) + turn }; };
export const FIXED: readonly Spot[] = [
  ...PLATFORMS.map(({ kind, x, z, turn }) => ({ thing: kind, x, z, turn })),
  { thing: 'supply', x: 44, z: 63, turn: 1.42 }, { thing: 'icebreaker', x: 6, z: 0, turn: 0.9 },
];
/** These ride the waves. The two rescue boats hold the banner over the start between them. */
export const GATE: readonly [Spot, Spot] = [along('rescue', 0, -27.5), along('rescue', 0, 27.5)];
export const AFLOAT: readonly Spot[] = [
  ...OBSTACLES.filter((o) => o.kind === 'buoy').map(({ x, z }, n): Spot => ({ thing: 'buoy', x, z, turn: n * 1.3 })), ...GATE,
  along('boat', 0.985, -31, 0.4), along('boat', 0.05, -29, 2.6), along('trawler', 0.71, 41, 0.5), along('boat', 0.44, -34, 1), along('boat', 0.87, -33, -0.6),
];
