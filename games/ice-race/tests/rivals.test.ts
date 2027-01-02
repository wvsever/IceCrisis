import { expect, it } from 'vitest';
import { rivals } from '../src/rivals.ts';
import { HARBOUR } from '../src/sim/harbour.ts';
import { newRace } from '../src/sim/race.ts';

const place = (...at: [x: number, z: number, vz?: number][]) => { const { boats } = newRace(HARBOUR, at.length); boats.forEach((b, n) => { const [x, z, vz = 0] = at[n]!; Object.assign(b, { x, z, vx: 0, vz }); }); return boats; };
it('a boat is heard on its side, louder when it is near, and your own not at all', () => {
  // Looking along -z, +x is right.
  const [own, right, left, far] = rivals(place([0, 0], [8, 0], [-20, 0], [0, 80]), 0, 0, Math.PI);
  expect(own!.loud).toBe(0); expect(right!.side).toBeCloseTo(1); expect(left!.side).toBeCloseTo(-1); expect(right!.loud).toBeGreaterThan(left!.loud); expect(left!.loud).toBeGreaterThan(0); expect(far!.loud).toBe(0);
});
it('one that comes nearer sounds higher, and lower once it is past', () => { const h = rivals(place([0, 0, -20], [3, 20, -30], [3, -20, -30]), 0, 0, Math.PI); expect(h[1]!.shift).toBeGreaterThan(1.01); expect(h[2]!.shift).toBeLessThan(0.99); });
it('who only watches hears the boat that is watched, straight ahead', () => { const h = rivals(place([0, 0], [30, 0]), 0, -1, 1); expect(h[0]!.loud).toBeGreaterThan(h[1]!.loud); expect(h[0]!.side).toBeCloseTo(0); });
it('a full start is not louder than a few boats', () => { const h = rivals(place(...Array.from({ length: 8 }, (_, n): [number, number] => [n, 0])), 0, 0, 0); expect(h.reduce((a, b) => a + b.loud, 0)).toBeCloseTo(1.5); });
