/**
 * The walls that a plough leaves when it cuts a road through metres of old snow. Rules and picture read the same numbers, so what is seen is what is hit. Pure.
 * Where they stand and how high they are is invented, with a reason: much snow lies where the land beside the road is higher than the road, and none where the road runs over a hump.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import type { Road } from '../../../../arctic-engine/sim/road.ts';

/** The highest wall; lower than this there is none; metres between two numbers along the road; length of a piece that a car hits, and its radius. */
export const MOST = 3.8, LEAST = 0.45, EVERY = 2, PIECE = 3, THICK = 0.5;
/** How much a wall leans away from the road for each metre of its height. */ export const LEAN = 0.1;
export interface Walls {
  /** Height over the road of the wall to the left (-1) or to the right (1), in metres; 0 where none stands. */ high(s: number, way: number): number;
  /** Metres from the middle of the road to its foot. */ face(s: number, way: number): number;
  /** How wet the asphalt is, 0 to 1: melt water runs out from under the walls. */ wet(s: number, side: number): number;
}
/** `height`: the land; `level`: the road; `open`: how much room there is for a wall at a place, 0 to 1. */
export function wallsOf(road: Road, height: (x: number, z: number) => number, level: (s: number) => number, open: (s: number, way: number) => number): Walls {
  const many = Math.ceil(road.length / EVERY) + 1, made = [-1, 1].map((way) => {
    const raw = Array.from({ length: many }, (_, n) => { const s = n * EVERY; let over = 0; for (const d of [9, 14, 20]) { const p = road.pointAt(s, way * d); over += (height(p.x, p.z) - level(s)) / 3; } return 2.05 + 0.42 * Math.max(-3, Math.min(2, over)) + (rolling(s * 0.011, way * 9 + 20, 103) - 0.5) * 4.4; });
    // Even over some twelve metres; then the small ups and downs of its edge.
    const calm = raw.map((_, n) => { let sum = 0, all = 0; for (let k = -4; k <= 4; k++) { const v = raw[n + k]; if (v !== undefined) { sum += v * (5 - Math.abs(k)); all += 5 - Math.abs(k); } } return sum / all; });
    return calm.map((v, n) => { const s = n * EVERY, h = Math.min(MOST - 0.3, v) * smooth(0.7, 1.5, v) * smooth(0, 1, open(s, way)), y = h + Math.min(1, h) * 0.55 * (rolling(s * 0.17, way * 5 + 40, 104) - 0.5); return y < LEAST ? 0 : y; });
  });
  const high = (s: number, way: number) => { const list = made[way < 0 ? 0 : 1]!, u = Math.max(0, Math.min(many - 1.001, s / EVERY)), n = Math.floor(u); return list[n]! + (list[n + 1]! - list[n]!) * (u - n); };
  return { high, face: (s, way) => 5.05 + 0.6 * rolling(s * 0.035, way * 3 + 60, 105),
    wet(s, side) { const way = side < 0 ? -1 : 1, h = high(s, way); return smooth(0.56, 0.68, 0.52 * rolling(s * 0.03, 7, 106) + 0.4 * rolling(s * 0.16 + 9, side * 0.55 + 50, 107) + 0.2 * smooth(1, 3, h) * smooth(1.2, 4, Math.abs(side)) + 0.03); } };
}
