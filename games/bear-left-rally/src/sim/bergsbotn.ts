/**
 * Fv862 at Bergsbotn on Senja as it was measured: from the lake below the Skaland tunnel down past the viewpoint, around its double bend and along the shore of the Bergsfjord, with the land, the mountains around, the houses and where the birch woods stand. From height data of Kartverket (CC BY 4.0, changed).
 * `bergsbotn.json` is a copy of the file of the Arctic Factory with the same name, byte for byte; a test compares them. Everything lies one to one; the way down the fjord, to the west-north-west, is -z, and y = 0 is the sea.
 */
import data from './bergsbotn.json' with { type: 'json' };
import { housesOf } from './found.ts';
import { gridOf, joined, straight, sunk, wallOf } from './survey.ts';

export const ATTRIBUTION = data.attribution;
/** How deep the fjord is here, and how steeply it gets there. Nobody measured it. */
const DEEP = 9, FALLS_OFF = 0.42;
/** The mountains farther off, up to where the air hides them, with a point every 160 metres, and those around the fjord, every 40. Each lies on the next at its border. */
export const BEYOND = sunk(gridOf(data.beyond, true), DEEP, FALLS_OFF), MOUNTAINS = joined(sunk(gridOf(data.mountains, true), DEEP, FALLS_OFF), BEYOND, 400);
const near = sunk(gridOf(data.ground, true), DEEP, FALLS_OFF), wall = wallOf(near, MOUNTAINS); export const { LAND, steepAt } = wall;
/** Height of the ground, below 0 under water. Who asks for the height of the land and the depth of the water asks twice for the same place. */
const last = { x: NaN, z: NaN, y: 0 }; const ground = (x: number, z: number) => { if (x !== last.x || z !== last.z) Object.assign(last, { x, z, y: wall.heightOf(x, z) }); return last.y; };
export const heightOf = (x: number, z: number) => Math.max(0, ground(x, z)), depthOf = (x: number, z: number) => Math.max(0, -ground(x, z));
/** The middle of the road and its height, every five metres. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const), HEIGHTS = data.road.map((p) => p[2]!);
/** Out on the fjord, away from the shore, the road and the border, its floor is flat and need not be worked out. */
const plain = (() => { const { width: W, height: H, at } = near, out = new Uint8Array(W * H); for (let j = 12; j < H - 12; j++) for (let i = 12; i < W - 12; i++) { let all = true; for (const [a, b] of [[-3, -3], [3, -3], [0, 0], [-3, 3], [3, 3]]) if (at[(j + b!) * W + i + a!]! > -DEEP) all = false; if (all) out[j * W + i] = 1; } return out; })();
export const openSea = (x: number, z: number) => (plain[Math.round((z - near.z) / near.step) * near.width + Math.round((x - near.x) / near.step)] ? DEEP : 0);
/** What shapes the road, from the lake down: the double bend, the bend at the viewpoint and the one below it, the bridge at the head of the fjord, the corner at the foot of the rock, and the rivers in the settlement. */
export const BENDS = data.bends.map(([x, z]) => [x!, z!] as const);
/** The river at the head of the fjord, every ten metres: x, z and height. */ export const RIVER = data.river.map(([x, z, y]) => [x!, z!, y!] as const);
/** The houses that stand on land. What lies in the water there are boats and pontoons. */
export const HOUSES = housesOf(data.houses.filter((h) => h[7]! > 0.4), POINTS, heightOf, true);
/** The deck of the viewpoint, from its free end over the slope to the edge of the road: x, z and the height of its floor. */
export const DECK = data.deck.map(([x, z]) => [x!, z!, 110.1] as const);
const { x, z, step, width, height, cover, tall } = data.woods, woods = (rows: readonly string[], unit: number) => gridOf({ x, z, step, width, height, unit, rows }), share = woods(cover, 0.1), high = woods(tall, 1);
/** The woods: the share of the ground that lies under them, and how high they stand there, in metres. Which trees they are nobody measured. */
export const grown = (x: number, z: number) => ({ share: straight(share, x, z), tall: straight(high, x, z) });
