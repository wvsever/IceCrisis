/**
 * Ørnevegen as it was measured: Fv63 from above Ørnesvingen down its eleven hairpins to the shore of the Geirangerfjord, the land around it, the mountains, the streams that fall into the fjord, and the houses of Geiranger. From height data of Kartverket (CC BY 4.0, changed).
 * `ornevegen.json` is a copy of the file of the Arctic Factory with the same name, byte for byte; a test compares them. Everything lies one to one, x to the east and z to the south; y = 0 is the sea.
 */
import data from './ornevegen.json' with { type: 'json' };
import { gridOf, sunk, wallOf } from './survey.ts';

export const ATTRIBUTION = data.attribution;
/** How deep the fjord is here, and how steeply it gets there. The real one is hundreds of metres deep; nothing in the game goes down there. */
const DEEP = 9, FALLS_OFF = 0.42;
/** The mountains, with a point every 45 metres, and the fjord between them below 0. The corners of the stage are points of it. */
export const MOUNTAINS = sunk(gridOf(data.mountains, true), DEEP, FALLS_OFF);
const wall = wallOf(sunk(gridOf(data.ground, true), DEEP, FALLS_OFF), MOUNTAINS); export const { LAND, steepAt } = wall;
/** Height of the ground, below 0 under water. Who asks for the height of the land and the depth of the water asks twice for the same place. */
const last = { x: NaN, z: NaN, y: 0 }; const ground = (x: number, z: number) => { if (x !== last.x || z !== last.z) Object.assign(last, { x, z, y: wall.heightOf(x, z) }); return last.y; };
export const heightOf = (x: number, z: number) => Math.max(0, ground(x, z)), depthOf = (x: number, z: number) => Math.max(0, -ground(x, z));
/** The middle of the road and its height, every five metres. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const), HEIGHTS = data.road.map((p) => p[2]!);
/** The outermost place of each bend, from Ørnesvingen down to Seljesvingen. */ export const BENDS = data.bends.map(([x, z]) => [x!, z!] as const);
/** The platforms of the viewpoint at Ørnesvingen: middle and height of the floor, half the length and half the depth, and the way they are turned. They hang over the edge outside of the bend, farther from the road than a car gets before it is put back. Where the edge lies was measured; the platforms follow photographs. */
export const VIEWPOINT = { x: -594.5, z: -598, y: 516.6, long: 8, deep: 5, turn: 0 } as const;
/** The Grandeelva in its gorge beside the hairpins, every ten metres: x, z and height. */
export const RIVER = data.river.map(([x, z, y]) => [x!, z!, y!] as const);
/** Where streams fall into the fjord, each from above, every twenty metres: x, z and height; and how large the land is that drains through it, in square kilometres. The last seven are the Seven Sisters. */
export const FALLS = data.falls.map(({ water, way }) => ({ water, way: way.map(([x, z, y]) => [x!, z!, y!] as const) }));
/** The houses of Geiranger: middle, height of the ground, half the length and the width, height, and the way of the length from x to z, in degrees. */
export const HOUSES = data.houses.map(([x, z, y, long, wide, high, turn]) => ({ x: x!, z: z!, y: y!, long: long!, wide: wide!, high: high!, turn: turn! }));
