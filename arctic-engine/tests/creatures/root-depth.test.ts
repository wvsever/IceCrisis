import { expect, test } from 'vitest';
import { rootDepth } from '../../creatures/simulated-fur.ts';

test('a lock starts just under the skin as it is drawn, so that flat hair does not stay below it', () => {
  // Groomed hair of 47 mm that stands 19 mm high, which is usual on the flank: its roots may not lie as deep as the tips of wet hair rise.
  const length = 0.047, thick = 0.019 * 1.45, depth = rootDepth(thick, length) * length, skin = thick * 0.42;
  expect(depth).toBeGreaterThan(skin); expect(depth - skin).toBeLessThan(0.002);
  expect(0.2 * length - (depth - skin)).toBeGreaterThan(0.005);
});
test('never deeper than three tenths of its length, and sound without any', () => {
  expect(rootDepth(1, 0.01)).toBe(0.3); expect(rootDepth(0, 0)).toBe(0); expect(Number.isFinite(rootDepth(0.02, 0))).toBe(true);
});
