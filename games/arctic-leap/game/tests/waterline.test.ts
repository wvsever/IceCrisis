import { expect, test } from 'vitest';
import { waterPlane } from '../src/rendering/fur';
import { swellAt } from '../src/rendering/water-surface';

test('the water that darkens the coat is the water one sees, along the whole bear and all through the swell', () => {
  let still = 0;
  for (let time = 0; time < 12; time += 0.7) for (const [x, z] of [[0, 0], [31, 80], [-12, 140]] as const) {
    const [level, sx, sz] = waterPlane((a, b) => swellAt(a, b, time), x, z);
    for (let turn = 0; turn < 6.28; turn += 0.5) {
      const px = x + Math.sin(turn) * 0.7, pz = z + Math.cos(turn) * 0.7, seen = swellAt(px, pz, time);
      expect(Math.abs(level + sx * px + sz * pz - seen)).toBeLessThan(0.02);
      still = Math.max(still, Math.abs(seen));
    }
  }
  // Still water, used before, was off by far more.
  expect(still).toBeGreaterThan(0.04);
});
