/**
 * The stage through the mountain: along the fjord, into a tunnel, around the roundabout in the middle of the mountain, and out on its other side straight onto a bridge that hangs over the fjord. Pure.
 * It follows the roundabout in the Vallavik tunnel in Hardanger by its look: a lit pillar of rock in a blue cavern, with a ring of lamps around it. The bridge is of the kind of the Hardanger Bridge, to which that tunnel leads, but a third as long. The road, the mountain and every measure are invented.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';

/** The cavern: its middle, the radius of its floor and its height; the middle of the road around the pillar; the low wall at the foot of the pillar. */
export const CAVE = { x: 60, z: 60, r: 22, high: 9.5, round: 14, foot: 6.3 } as const;
/** A tunnel that goes on but is closed: from the cavern to the east, so many metres. */
export const ARM = { tx: 1, tz: 0, long: 62 } as const;
/** Half the width of a tunnel at the road, the radius of its roof and how high the middle of that lies. */
export const BORE = 5.2, VAULT = { r: 5.3, up: 1.2 } as const;
/** From and to along the road, as shares of the stage: the tunnel, and the bridge that begins where it ends. */
export const TUNNEL = { from: 0.3955, to: 0.6277 } as const, BRIDGE = [0.6342, 0.784] as const;
/** The fjord behind the mountain: where its middle lies, and half its width. */
const FJORD = { z: -570, half: 196 } as const;
/** The land of the stage. */ export const LAND = { x: -500, z: -1270, w: 1000, h: 2090 } as const;

const ring = (a: number) => [CAVE.x + CAVE.round * Math.cos((a * Math.PI) / 180), CAVE.z + CAVE.round * Math.sin((a * Math.PI) / 180)] as const;
/** One drives on the right, so one goes around to the right of the pillar, three quarters of the way, and out to the north. */
export const POINTS: readonly (readonly [x: number, z: number])[] = [
  [330, 725], [235, 700], [140, 650], [40, 672], [-60, 640], [-150, 668], [-245, 630], [-292, 540], [-262, 440], [-290, 345], [-262, 262], [-190, 205], [-125, 140], [-60, 84], [0, 62], [32, 63.5], [43, 68],
  ring(120), ring(95), ring(70), ring(45), ring(20), ring(-5), ring(-30), [68, 43], [63.5, 32], [62, 0], [74, -70], [64, -140], [40, -205], [24, -270], [20, -340], [20, -450], [20, -560], [20, -670], [20, -780], [34, -850], [92, -905], [170, -915], [238, -955], [252, -1030], [205, -1095], [120, -1120], [30, -1130],
];
/** Height of the road at places on the stage; between them it goes smoothly. Around the pillar it is level. */
const LEVELS = [[0, 9], [0.06, 12], [0.12, 9], [0.18, 14], [0.24, 10], [0.3, 15], [0.36, 13], [0.395, 15], [0.475, 29], [0.545, 29], [0.63, 34], [0.709, 38], [0.788, 34], [0.83, 31], [0.865, 32], [0.94, 25], [1, 23]] as const;
export const HEIGHTS: readonly number[] = Array.from({ length: 101 }, (_, n) => { const u = n / 100, k = Math.max(1, LEVELS.findIndex(([at]) => at >= u)), [a, y] = LEVELS[k - 1]!, [b, z] = LEVELS[k]!; return y + (z - y) * smooth(a, b, u); });

/** Metres over the sea, below zero under it. The mountain that the road goes through is steep at its foot and falls into the fjord; wooded hills lie around it and on the other shore. */
function land(x: number, z: number) {
  const out = Math.hypot((x - 50) / 262, (z - 25) / (z < 25 ? 420 : 330)) + 0.12 * (rolling(x * 0.011, z * 0.011, 81) - 0.5), over = smooth(-700, -900, z);
  const high = 5 + 11 * rolling(x * 0.007 + 2, z * 0.007, 82) + 46 * smooth(1.0, 0.8, out) + 58 * smooth(0.86, 0.1, out) + 9 * (rolling(x * 0.03, z * 0.03, 83) - 0.5) * smooth(1.05, 0.85, out) + over * (20 + 34 * smooth(-880, -1010, z) * smooth(330, 80, Math.abs(x + 90)));
  // The shores: gentle around the land, and steep along the fjord.
  const rim = Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z) - 34, side = Math.abs(z - FJORD.z) - FJORD.half + 26 * (rolling(x * 0.013, z < FJORD.z ? 3 : 9, 84) - 0.5) * smooth(20, 90, Math.abs(x - 20));
  return Math.min(high, rim * 0.5, side * 1.5);
}
export const heightOf = (x: number, z: number) => Math.max(0, land(x, z));
/** Metres of water, and 0 on land. */ export const depthOf = (x: number, z: number) => Math.min(9, Math.max(0, -land(x, z)));

/** The smaller of two distances, rounded where they meet, as rock is where two tunnels run into one another. */
export const meet = (a: number, b: number, soft: number) => { const h = Math.max(0, soft - Math.abs(a - b)) / soft; return Math.min(a, b) - (h * h * soft) / 4; };
/** Metres from the middle of the closed tunnel. */
export const armOf = (x: number, z: number) => { const dx = x - CAVE.x, dz = z - CAVE.z, along = dx * ARM.tx + dz * ARM.tz, t = Math.max(0, Math.min(ARM.long, along)); return { along, side: dz * ARM.tx - dx * ARM.tz, far: Math.hypot(dx - ARM.tx * t, dz - ARM.tz * t) }; };
/** Metres outside what was dug out at the height of the road, below zero inside. `far`: metres from the middle of the road, where that lies in the tunnel. */
export const dugOf = (x: number, z: number, far: number) => meet(meet(far - BORE, armOf(x, z).far - BORE, 5), Math.hypot(x - CAVE.x, z - CAVE.z) - CAVE.r, 7);
