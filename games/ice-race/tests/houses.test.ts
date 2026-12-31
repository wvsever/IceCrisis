import { describe, expect, it } from 'vitest';
import { SIZES } from '../src/view/harbour-plan.ts';
import { isHouse, measured } from '../src/view/houses.ts';

const kinds = Object.keys(SIZES).filter(isHouse);
/** Level ground, and the slope of the village. */
const lands = [['level', () => 0], ['slope', (_: number, z: number) => -z * 0.22]] as const;

describe.each(lands)('houses on a %s', (_, land) => {
  it.each(kinds)('%s stays inside the place it has in the plan', (kind) => {
    const [half, front, back] = SIZES[kind];
    for (let n = 0; n < 6; n++) {
      const { corners, triangles } = measured(kind, n, land), x = Math.max(...corners.map((p) => Math.abs(p.x))), z = corners.map((p) => p.z), name = `${kind} ${n}`;
      expect(corners.every((p) => Number.isFinite(p.x + p.y + p.z)), name).toBe(true);
      // Snow drifts may lie a little further out.
      expect(x, name).toBeLessThan(half + 0.1); expect(Math.max(...z), name).toBeLessThan(front + 0.1); expect(-Math.min(...z), name).toBeLessThan(back + 0.1);
      expect(triangles, name).toBeLessThan(16_000);
    }
  });
});
