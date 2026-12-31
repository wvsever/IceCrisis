import { makeSea } from '../../../../arctic-engine/sim/sea.ts';
import { flowing, makeCourse, type Block } from './track.ts';

/** Where the platforms stand, as seen from above: `turn` is where the front looks, 0 is +z and a quarter turn is +x. */
export interface Platform { kind: 'gravity' | 'jackup' | 'wellhead'; x: number; z: number; turn: number }
export const PLATFORMS: readonly Platform[] = [
  { kind: 'jackup', x: 139, z: 2, turn: -Math.PI / 2 },
  { kind: 'wellhead', x: 37, z: -106.5, turn: 0.3 }, { kind: 'wellhead', x: -13, z: -91.5, turn: -0.2 }, { kind: 'wellhead', x: -63, z: -104.5, turn: 0.1 },
  { kind: 'gravity', x: -129, z: -9, turn: 0 },
];
/** What of each platform stands in the water: x and z from its middle, and the radius. A wellhead platform has braces all around, so nobody gets through it. */
const LEGS: Record<Platform['kind'], readonly (readonly [number, number, number])[]> = {
  gravity: [[-22, -13, 6.9], [22, -13, 6.9], [-22, 13, 6.9], [22, 13, 6.9]],
  jackup: [[0, 17.5, 5.2], [21, -15.5, 5.2], [-21, -15.5, 5.2]],
  wellhead: [[0, 0, 8.6]],
};
export const LEG_PLACES = PLATFORMS.flatMap((p) => LEGS[p.kind].map(([a, b, radius]) => { const s = Math.sin(p.turn), c = Math.cos(p.turn); return { platform: p, x: p.x + a * c + b * s, z: p.z - a * s + b * c, radius }; }));

/** A few points as one easy line: corners are worn off over some metres, so no bend is sharper than a boat can take. */
function easy(points: readonly (readonly [number, number])[]) {
  let line = flowing(points).filter((_, n) => n % 10 === 0); const reach = 12;
  for (let pass = 0; pass < 3; pass++) line = line.map((_, n, all) => { let x = 0, z = 0; for (let k = -reach; k <= reach; k++) { const p = all[(n + k + all.length) % all.length]!; x += p[0]; z += p[1]; } return [x / (2 * reach + 1), z / (2 * reach + 1)]; });
  return line;
}
const plan = {
  id: 'slalom', name: 'Platform Slalom', lane: 20.5, shore: 22, calves: false, headlands: [], ramps: [],
  line: easy([[-70, 112], [-20, 117], [34, 118], [88, 112], [130, 88], [146, 48], [137, 4], [146, -40], [134, -84], [102, -110], [66, -103], [37, -82], [12, -98], [-13, -117], [-38, -98], [-63, -79], [-92, -98], [-128, -98], [-152, -64], [-136, -28], [-122, 4], [-134, 44], [-140, 80], [-114, 106]]),
  // Old ice that has drifted in, and in the first bend and on the way home a buoy on each side of the best line.
  growlers: [[0.075, 12.5, 1.5], [0.083, 14.6, 1], [0.415, -13, 1.6], [0.72, 12, 1.4], [0.728, 14.4, 1], [0.925, -13.5, 1.5]] as const,
  fish: [0.05, 0.125, 0.2, 0.265, 0.36, 0.44, 0.495, 0.555, 0.615, 0.69, 0.765, 0.87, 0.95], apart: 4,
  /** Wind and waves come from the left of the start and run against the boats on the far side: with them you surf, against them you jump. Trains of nearly the same length add up and cancel in turn, so high waves come in sets, as at sea. */
  sea: makeSea([
    { long: 52, high: 0.72, way: 0.45 }, { long: 57.5, high: 0.48, way: 0.6 }, { long: 74, high: 0.55, way: 0.2 }, { long: 83, high: 0.3, way: 0.05 }, { long: 38, high: 0.5, way: 0.95 },
    { long: 27, high: 0.13, way: -0.15 }, { long: 19, high: 0.07, way: 0.75 }, { long: 13, high: 0.04, way: -0.5 },
  ]),
};
/** The legs lie where the platforms stand, so their places on the lap are looked up on the bare course. */
const bare = makeCourse(plan), legs = LEG_PLACES.map(({ platform, x, z, radius }): Block => { const p = bare.locate(x, z, bare.nearest(x, z).s); return { kind: platform.kind, part: p.s / bare.LENGTH, side: p.side, half: 0, radius, high: 99 }; });
const buoy = (part: number, side: number): Block => ({ kind: 'buoy', part, side, half: 0, radius: 1.1, high: 3.4 });

/** Three laps over the open sea between the legs of oil platforms. */
export const SLALOM = makeCourse({ ...plan, blocks: [...legs, buoy(0.17, 9.5), buoy(0.225, -9), buoy(0.39, 9), buoy(0.475, -9), buoy(0.745, -9), buoy(0.885, 9)] });
