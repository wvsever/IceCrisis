import { expect, test } from 'vitest';
import { swellAt } from '../src/rendering/ocean';

test('the swell stays below the lip of the ice and moves without jumps', () => {
  let highest = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (i * 7.31) % 60, z = (i * 3.77) % 90, t = i * 0.13, height = swellAt(x, z, t);
    highest = Math.max(highest, Math.abs(height));
    expect(Math.abs(swellAt(x, z, t + 1 / 60) - height)).toBeLessThan(0.006);
  }
  expect(highest).toBeGreaterThan(0.05);
  expect(highest).toBeLessThan(0.18);
});
