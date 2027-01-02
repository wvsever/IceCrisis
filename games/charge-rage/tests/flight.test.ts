import { expect, it } from 'vitest';
import { flightAt, roofFor, type Spot } from '../src/flight.ts';
import { EGG, LEVEL, level, startOf } from '../src/sim/yard.ts';
import { HELPERS, meal, ROUND } from '../src/sim/meal.ts';

/** Where the yard camera stands behind a truck that waits. */
const behind = (x: number, z: number, yaw: number): Spot => [x - Math.sin(yaw) * 8.4, level(x, z) + 3.6, z - Math.cos(yaw) * 8.4];
const starts = [...new Map(Array.from({ length: 40 }, (_, seed) => startOf(seed)).map((s) => [s[0], s])).values()];
it('flies from the roof to the truck, clear of the cook, the railing and the ground', () => {
  expect(starts.length).toBe(4); const cook = Array.from({ length: Math.ceil(ROUND) }, (_, t) => meal(t) as { x: number; z: number }); for (const [x, z] of Object.values(HELPERS)) cook.push({ x, z });
  for (const [x, z, yaw] of starts) {
    const { from } = roofFor(x), end = behind(x, z, yaw); expect(flightAt(0, from, end, yaw)).toEqual([...from]); flightAt(1, from, end, yaw).forEach((v, n) => expect(v).toBeCloseTo(end[n]!)); let over = false;
    for (let n = 0; n <= 200; n++) {
      const [px, py, pz] = flightAt(n / 200, from, end, yaw); expect(py).toBeGreaterThan(level(px, pz) + 2.5);
      if (pz > 21.6 && pz < 29) { over = true; expect(py).toBeGreaterThan(LEVEL + 4.6 + 1.1 + 0.8); for (const c of cook) expect(Math.hypot(px - c.x, py - EGG[1] - 1.4, pz - c.z)).toBeGreaterThan(1.5); }
    }
    expect(over).toBe(true);
  }
});
