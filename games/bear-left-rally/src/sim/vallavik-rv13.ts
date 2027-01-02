/**
 * The real Vallavik: Fv572 along the Hardangerfjord, the tunnel with the roundabout inside the mountain, and the Hardanger Bridge (Rv13). Roads, kerbs, islands and the walls of the cavern come from the road register of Statens vegvesen (NLOD, changed); land, fjord and mountains from height data of Kartverket (CC BY 4.0, changed).
 * `vallavik-rv13.json` is a copy of `vallavik.json` of the Arctic Factory, byte for byte; a test compares them. Everything lies one to one, x to the east and z to the south; y = 0 is the sea. How high the cavern is nobody has published: that, the pillar and the ring of lamps were read from a photograph, with the measured island as the scale.
 */
import { distances } from '../../../../arctic-engine/core/distance.ts';
import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import type { Cavern } from './cavern.ts';
import { gridOf, sunk, wallOf } from './survey.ts';
import data from './vallavik-rv13.json' with { type: 'json' };

export const ATTRIBUTION = data.attribution;
/** How deep the fjord is here, and how steeply it gets there. The real one is hundreds of metres deep; nothing in the game goes down there. */
const DEEP = 9, FALLS_OFF = 0.42;
/** The mountains, with a point every 45 metres, and the fjord between them below 0. */ export const MOUNTAINS = sunk(gridOf(data.mountains, true), DEEP, FALLS_OFF);
const near = gridOf(data.ground, true), wall = wallOf(sunk(near, DEEP, FALLS_OFF), MOUNTAINS); export const { LAND, steepAt } = wall;
const last = { x: NaN, z: NaN, y: 0 }; const ground = (x: number, z: number) => { if (x !== last.x || z !== last.z) Object.assign(last, { x, z, y: wall.heightOf(x, z) }); return last.y; };
export const heightOf = (x: number, z: number) => Math.max(0, ground(x, z)), depthOf = (x: number, z: number) => Math.max(0, -ground(x, z));
/** Out on the fjord the water is as deep as anywhere. */
const offshore = distances(near.width, near.height, (i, j) => near.at[j * near.width + i]! > 0);
export const openFjord = (x: number, z: number) => { const i = Math.round((x - near.x) / near.step), j = Math.round((z - near.z) / near.step); return i > 9 && j > 9 && i < near.width - 10 && j < near.height - 10 && offshore[j * near.width + i]! * near.step > 45 ? DEEP : 0; };

const [cx, cz] = data.cavern.middle as [number, number], FLOOR = data.cavern.floor, long = (data.road.length - 1) * 5;
/** The middle of the road, every five metres: in on the shore road, past the small island by the lane on the right, around the pillar against the clock, and out to the bridge. */
export const POINTS = data.road.map(([x, z]) => [x!, z!] as const);
/** Its height. Around the pillar the floor of the game is level, so the last metres of the tunnels are too; the real ones lie up to 0.7 m higher or lower there. */
export const HEIGHTS = data.road.map(([x, z, y]) => FLOOR + (y! - FLOOR) * smooth(44, 110, Math.hypot(x! - cx, z! - cz)));
export const TUNNEL = { from: data.tunnel[0]! / long, to: data.tunnel[1]! / long } as const, BRIDGE = [data.bridge[0]! / long, data.bridge[1]! / long] as const;
/** The clock stops on the bridge, so that a car comes to a stand before the next tunnel, which the game does not have. */
export const REST = long - data.bridge[1]! + 150, SPLITS = [(data.tunnel[0]! - 45) / long, (data.bridge[0]! + 230) / long] as const;
/** A way for the ferries through the fjord and under the bridge. The real ones stopped when the bridge was opened in 2013. */
export const FERRY = [[6400, 300], [5600, 500], [4000, 500], [2600, 300], [1600, 100], [700, 200], [-168, 420], [-900, 700], [-1500, 1080], [-2600, 1750], [-3500, 2800], [-5000, 4200], [-5900, 4700]] as const;

// ---- The cavern ----
type Line = readonly (readonly [x: number, z: number])[];
const places = (all: readonly (readonly number[][])[]) => all.map((l) => l.map(([x, z]) => [x!, z!] as const)), turn = ([x, z]: readonly [number, number]) => Math.atan2(z - cz, x - cx);
/** Each piece of a wall lies between two tunnels. They run around the middle the same way, one after another, and the lines between their ends close the mouths of the tunnels. */
const around = (all: readonly Line[]): Line[] => all.map((l) => { const d = turn(l.at(-1)!) - turn(l[0]!); return Math.atan2(Math.sin(d), Math.cos(d)) < 0 ? [...l].reverse() : l; }).sort((a, b) => turn(a[a.length >> 1]!) - turn(b[b.length >> 1]!));
const WALLS = around(places(data.walls)), KERBS = around(places(data.kerbs)), ISLANDS = places(data.islands), MIDDLES = places(data.middles);
/** The nearest place of a line, and how far it is. */
function nearest(l: Line, x: number, z: number, closed = false) {
  let far = Infinity, px = 0, pz = 0; for (let k = closed ? 0 : 1; k < l.length; k++) { const [ax, az] = l[k ? k - 1 : l.length - 1]!, [bx, bz] = l[k]!, dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), qx = ax + dx * t, qz = az + dz * t, d = (x - qx) ** 2 + (z - qz) ** 2; if (d < far) { far = d; px = qx; pz = qz; } }
  return { far: Math.sqrt(far), x: px, z: pz };
}
const within = (l: Line, x: number, z: number) => { let on = false; for (let k = 0, m = l.length - 1; k < l.length; m = k++) { const [ax, az] = l[k]!, [bx, bz] = l[m]!; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on; } return on; };
const signed = (lines: readonly Line[], whole: Line, x: number, z: number) => { let far = Infinity; for (const l of lines) far = Math.min(far, nearest(l, x, z).far); return within(whole, x, z) ? -far : far; };
const ROOM = WALLS.flat(), ROAD = KERBS.flat(), KERB = { high: 0.12, wide: 0.16, road: 4, ring: 20.3, island: 12, low: 40, gone: 45 } as const, VAULT = { r: 5.3, up: 1.2 } as const, BORE = 5.2, HIGH = 10;
const off = (x: number, z: number) => Math.hypot(x - cx, z - cz);
/** The closed tunnel runs on to Granvin, for seven kilometres in reality. */
const ARM = (() => { const [x, z] = MIDDLES.find((l) => l.every((p) => p[0] < cx && p[1] < cz))!.at(-1)!, l = off(x, z); return { tx: (x - cx) / l, tz: (z - cz) / l, long: 96, bar: 47 }; })();
const armOf = (x: number, z: number) => { const dx = x - cx, dz = z - cz, along = dx * ARM.tx + dz * ARM.tz, t = Math.max(0, Math.min(ARM.long, along)); return { along, side: dz * ARM.tx - dx * ARM.tz, far: Math.hypot(dx - ARM.tx * t, dz - ARM.tz * t) }; };
/** The measured walls near the middle, and farther out a tunnel of the same width everywhere. */
const dugOf = (x: number, z: number, far: number) => { const r = off(x, z), u = smooth(51, 60, r), bore = Math.min(far, armOf(x, z).far) - BORE; return u >= 1 ? bore : signed(WALLS, ROOM, x, z) * (1 - u) + bore * u; };
/** The island in the middle, the small ones before it, and the kerbs along the walls. */
const islands = (x: number, z: number) => { let most = KERB.island - off(x, z); for (const l of ISLANDS) { const d = nearest(l, x, z, true).far; most = Math.max(most, within(l, x, z) ? d : -d); } return most; };
const behindKerb = (x: number, z: number, far: number) => (off(x, z) > KERB.gone + 8 ? Math.min(far, armOf(x, z).far) - KERB.road : Math.max(islands(x, z), signed(KERBS, ROAD, x, z)));
/** The island around the pillar rises towards it, by so many metres. */ const MOUND = 0.65;
const kerbOf = (x: number, z: number, far: number) => { const r = off(x, z); return r > KERB.gone ? 0 : KERB.high * smooth(0, KERB.wide, behindKerb(x, z, far)) * smooth(KERB.gone, KERB.low, r) + (r < KERB.island ? MOUND * smooth(KERB.island, 4.5, r) : 0); };
/** Where the signs stand: on the small island before the roundabout, and behind the kerb on the right. */
const POSTS = (() => { const l = ISLANDS.reduce((a, b) => (turn(a[0]!) > -0.2 && turn(a[0]!) < 1 ? a : b)), x = l.reduce((a, p) => a + p[0], 0) / l.length, z = l.reduce((a, p) => a + p[1], 0) / l.length, u = Math.atan2(z - cz, x - cx), at = off(x, z); let a = u - 0.1; while (signed(KERBS, ROAD, cx + Math.cos(a) * at, cz + Math.sin(a) * at) < 0.5) a -= 0.01; return [[x, z], [cx + Math.cos(a) * at, cz + Math.sin(a) * at]] as const; })();
export const CAVERN: Cavern = {
  x: cx, z: cz, r: 22, high: HIGH, round: 16, foot: 3.8, arm: ARM, bore: BORE, vault: VAULT, hood: { deep: 20, top: 9, wide: 7.1, narrow: 4.4, high: 23, thick: 0.9 }, rise: 100, kerb: KERB, block: 62, fade: [24, 48],
  lamps: { every: 6, up: 5.45, clear: 18, ring: { r: 12.2, up: 6.4, many: 32 }, foot: { r: 4.1, up: 1.1 } }, posts: POSTS, span: { end: 33, every: 20 },
  pillar: (h) => 3.5 + 7.5 * (Math.max(0, h - 2) / 8) ** 2.1, armOf, dugOf, behindKerb, kerbOf,
  open(h, _far, _arm, r, dug) {
    // A roof that springs from the walls: as in a tunnel far from the middle, and wider and higher in the cavern.
    const u = smooth(50, 22, r), W = VAULT.r + (11 - VAULT.r) * u, H = VAULT.r + (HIGH - VAULT.up - VAULT.r) * u, e = 2 + 0.6 * u, a = Math.max(0, 1 + dug / W) ** e, b = (Math.max(0, h - VAULT.up) / H) ** e, all = Math.max(1e-6, a + b); return (all ** (1 / e) - 1) * (H + (W - H) * (a / all));
  },
  measured: { middle(x, z) { if (off(x, z) > 74) return null; let best: ReturnType<typeof nearest> | null = null; for (const l of MIDDLES) { const q = nearest(l, x, z); if (!best || q.far < best.far) best = q; } return best; }, island: (x, z) => islands(x, z) > signed(KERBS, ROAD, x, z) },
};
/** For the tests: what was measured. */ export const MEASURED = { WALLS, KERBS, ISLANDS, MIDDLES, FLOOR, heights: data.road.map((p) => p[2]!), tunnel: data.tunnel, bridge: data.bridge } as const;
