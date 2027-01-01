/** A driver for the menu and for tests: goes round and round, and lets its circle drift from one charger to the next. Pure. */
import { turn } from '../../../../arctic-engine/core/angles.ts';
import { PICKUP, speedOf } from '../../../../arctic-engine/sim/car.ts';
import { IDLE, type Keys, type Run } from './run.ts';
import type { Yard } from './yard.ts';

const ROUND = PICKUP.drift!.radius;
/** Where the middle of a circle may be: x0, z0, x1, z1. */ const SAFE = [-21.5, -16, 21.5, 10.5] as const;
/** `way`: 1 turns to the left all the time, -1 to the right. */
export function autopilot(yard: Yard, run: Run, way = 1): Keys {
  const { car } = run, goes = speedOf(car) > 1.5 ? Math.atan2(car.vx, car.vz) : car.yaw, mx = car.x + Math.cos(goes) * ROUND * way, mz = car.z - Math.sin(goes) * ROUND * way;
  // The middle of its circle wants to come as near to a charger as the circle is wide, but never so near to the edge that the tail hits it; with none left, to the middle of the yard.
  let tx = 0, tz = -3, most = Infinity; yard.chargers.forEach((b, n) => {
    if (run.chargers[n]!.state === 'down') return; const far = Math.hypot(b.x - mx, b.z - mz) || 1; let x = b.x, z = b.z;
    for (let k = 0; k < 3; k++) { const [ox, oz] = k ? [x - b.x, z - b.z] : [mx - b.x, mz - b.z], l = Math.hypot(ox, oz) || 1; x = Math.max(SAFE[0], Math.min(SAFE[2], b.x + (ox / l) * (ROUND - 0.4))); z = Math.max(SAFE[1], Math.min(SAFE[3], b.z + (oz / l) * (ROUND - 0.4))); }
    if (far < most) { most = far; tx = x; tz = z; }
  });
  const off = Math.hypot(tx - mx, tz - mz), toward = Math.abs(turn(Math.atan2(tx - mx, tz - mz) - goes)) < 0.8;
  const loose = toward && off > 0.5 && run.drift.angle > 1;
  // Against a wall: out of it backwards for a while, and if that does not help, from the start.
  if (run.tick > 120 && speedOf(car) < 2.2) return { ...IDLE, gas: run.tick % 200 < 90 ? 0 : 1, brake: run.tick % 200 < 90 ? 1 : 0, wheel: run.tick % 200 < 90 ? way : -way, back: run.tick % 600 === 599 };
  return { ...IDLE, gas: 1, wheel: -way * (loose ? 0.42 : 1) };
}
