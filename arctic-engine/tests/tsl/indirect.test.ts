import { expect, it } from 'vitest';
import { diffuseBounce } from './plain.ts';

it('does not amplify incident diffuse irradiance and never darkens more than single-bounce visibility', () => {
  for (let i = 0; i <= 100; i++) for (let j = -20; j <= 120; j++) {
    const v = i / 100, result = diffuseBounce(v, j / 100);
    expect(result).toBeGreaterThanOrEqual(v);
    expect(result).toBeLessThanOrEqual(1);
  }
  expect(diffuseBounce(-1, 0.8)).toBe(0);
  expect(diffuseBounce(2, 0.8)).toBe(1);
});

it('preserves more diffuse bounce for bright snow than dark surfaces', () => {
  expect(diffuseBounce(0.4, 0.85)).toBeGreaterThan(diffuseBounce(0.4, 0.1));
  expect(diffuseBounce(0.4, 0.85)).toBeGreaterThan(0.4);
  expect(diffuseBounce(0.4, 2)).toBe(diffuseBounce(0.4, 1));
  expect(diffuseBounce(0.4, -1)).toBe(diffuseBounce(0.4, 0));
});
