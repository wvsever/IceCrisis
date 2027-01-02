/**
 * Trollstigen as it was measured: the eleven hairpins of Rv63, the wall that they climb, the bridge before the waterfall Stigfossen, the river, and the mountains around. From height data of Kartverket (CC BY 4.0, changed).
 * `trollstigen.json` is a copy of the file of the Arctic Factory with the same name, byte for byte; a test compares them. Everything lies one to one, x to the east and z to the south; y = 0 is 150 m over the sea.
 */
import data from './trollstigen.json' with { type: 'json' };
import { gridOf, wallOf } from './survey.ts';

const { bridge } = data, long = (data.road.length - 1) * 5;
export const ATTRIBUTION = data.attribution;
/** The mountains, with a point every thirty metres. The corners of the stage are points of it. */
export const MOUNTAINS = gridOf(data.mountains);
export const { LAND, steepAt, heightOf } = wallOf(gridOf(data.ground), MOUNTAINS);
/** The middle of the road and its height, every five metres. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const), HEIGHTS = data.road.map((p) => p[2]!);
export const BRIDGE = [bridge[0]! / long, bridge[1]! / long] as const;
/** The outermost place of each bend. */ export const BENDS = data.bends.map(([x, z]) => [x!, z!] as const);
/** The river from above the bridge to the floor of the valley, every ten metres: x, z and height. */
export const RIVER = data.river.map(([x, z, y]) => [x!, z!, y!] as const);
