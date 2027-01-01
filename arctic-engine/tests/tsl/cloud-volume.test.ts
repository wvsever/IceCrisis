import { expect, it } from 'vitest';
import { cloudSegment } from './plain.ts';

it('integrates uniform cloud density independently of sample subdivision', () => {
  for (const density of [0, 0.2, 0.7, 1]) {
    const whole = cloudSegment(density, 1200);
    for (const count of [1, 4, 12, 24]) {
      const t = (1 - cloudSegment(density, 1200 / count)) ** count;
      expect(1 - t).toBeCloseTo(whole, 12);
    }
  }
  expect(cloudSegment(0, 1000)).toBe(0);
  expect(cloudSegment(1, 0)).toBe(0);
  expect(cloudSegment(0.5, 1200)).toBeGreaterThan(cloudSegment(0.5, 600));
});
