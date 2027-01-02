/**
 * The stage through the mountain: along the fjord, into a tunnel, around the roundabout in the middle of the mountain and out on its other side. Pure.
 * It follows the roundabout in the Vallavik tunnel in Hardanger by its look: a lit pillar of rock in a blue cavern, with a ring of lamps around it. The road, the mountain and every measure are invented.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';

/** The cavern: its middle, the radius of its floor and its height; the middle of the road around the pillar; the low wall at the foot of the pillar. */
export const CAVE = { x: 60, z: 60, r: 22, high: 9.5, round: 14, foot: 6.3 } as const;
/** A tunnel that goes on but is closed: from the cavern to the east, so many metres. */
export const ARM = { tx: 1, tz: 0, long: 62 } as const;
/** Half the width of a tunnel at the road, the radius of its roof and how high the middle of that lies. */
export const BORE = 5.2, VAULT = { r: 5.3, up: 1.2 } as const;
/** From and to along the road, as shares of the stage, and how long the road is level on both sides of the cavern. */
const FROM = 0.4245, TO = 0.6585;

const ring = (a: number) => [CAVE.x + CAVE.round * Math.cos((a * Math.PI) / 180), CAVE.z + CAVE.round * Math.sin((a * Math.PI) / 180)] as const;
/** One drives on the right, so one goes around to the right of the pillar, three quarters of the way, and out to the north. */
export const POINTS: readonly (readonly [x: number, z: number])[] = [
  [330, 725], [235, 700], [140, 650], [40, 672], [-60, 640], [-150, 668], [-245, 630], [-292, 540], [-262, 440], [-290, 345], [-262, 262], [-190, 205], [-125, 140], [-60, 84], [0, 62], [32, 63.5], [43, 68],
  ring(120), ring(95), ring(70), ring(45), ring(20), ring(-5), ring(-30), [68, 43], [63.5, 32], [62, 0], [78, -70], [60, -145], [0, -205], [-60, -262], [-88, -335], [-150, -402], [-238, -440], [-286, -520], [-240, -605], [-140, -622], [-45, -588], [50, -632], [160, -690],
];
/** Height of the road at places on the stage; between them it goes smoothly. Around the pillar it is level. */
const LEVELS = [[0, 9], [0.06, 12], [0.12, 9], [0.18, 14], [0.24, 10], [0.3, 15], [0.36, 13], [0.42, 15], [0.495, 23], [0.56, 23], [0.66, 16], [0.73, 15], [0.78, 17], [0.83, 11], [0.88, 15], [0.93, 9], [1, 8]] as const;
export const HEIGHTS: readonly number[] = Array.from({ length: 101 }, (_, n) => { const u = n / 100, k = Math.max(1, LEVELS.findIndex(([at]) => at >= u)), [a, y] = LEVELS[k - 1]!, [b, z] = LEVELS[k]!; return y + (z - y) * smooth(a, b, u); });
export const TUNNEL = { from: FROM, to: TO } as const;

/** The mountain that the road goes through: steep at its foot, and wooded hills around it. */
export const heightOf = (x: number, z: number) => {
  const out = Math.hypot((x - 50) / 262, (z - 25) / 330) + 0.12 * (rolling(x * 0.011, z * 0.011, 81) - 0.5);
  return 5 + 11 * rolling(x * 0.007 + 2, z * 0.007, 82) + 46 * smooth(1.0, 0.8, out) + 58 * smooth(0.86, 0.1, out) + 9 * (rolling(x * 0.03, z * 0.03, 83) - 0.5) * smooth(1.05, 0.85, out);
};

/** The smaller of two distances, rounded where they meet, as rock is where two tunnels run into one another. */
export const meet = (a: number, b: number, soft: number) => { const h = Math.max(0, soft - Math.abs(a - b)) / soft; return Math.min(a, b) - (h * h * soft) / 4; };
/** Metres from the middle of the closed tunnel. */
export const armOf = (x: number, z: number) => { const dx = x - CAVE.x, dz = z - CAVE.z, along = dx * ARM.tx + dz * ARM.tz, t = Math.max(0, Math.min(ARM.long, along)); return { along, side: dz * ARM.tx - dx * ARM.tz, far: Math.hypot(dx - ARM.tx * t, dz - ARM.tz * t) }; };
/** Metres outside what was dug out at the height of the road, below zero inside. `far`: metres from the middle of the road, where that lies in the tunnel. */
export const dugOf = (x: number, z: number, far: number) => meet(meet(far - BORE, armOf(x, z).far - BORE, 5), Math.hypot(x - CAVE.x, z - CAVE.z) - CAVE.r, 7);
