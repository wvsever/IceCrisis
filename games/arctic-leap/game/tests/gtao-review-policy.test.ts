import { expect, test } from 'vitest';
import { gtaoGameplayPolicy, gtaoReviewPolicy } from '../src/rendering/gtao-review-policy';

test('AR-08 AO candidate is native, review-only and excludes isolated anatomy', () => {
  for (const q of ['low', 'medium', 'high'] as const) {
    expect(gtaoReviewPolicy(q, 'webgl2', false)).toBeNull();
    expect(gtaoReviewPolicy(q, 'webgpu', true)).toBeNull();
  }
  expect(gtaoReviewPolicy('low', 'webgpu', false)).toBeNull();
  const medium = gtaoReviewPolicy('medium', 'webgpu', false)!;
  const high = gtaoReviewPolicy('high', 'webgpu', false)!;
  expect(medium.samples).toBe(16);
  expect(high.samples).toBe(32);
  for (const p of [medium, high]) {
    expect(p.thickness).toBeLessThan(p.radius);
    expect(p.strength).toBeGreaterThan(0);
    expect(p.strength).toBeLessThan(1);
    expect(p.resolutionScale).toBe(1);
    expect(p.temporal).toBe(false);
  }
});

test('playable comparison is explicit and native, without anatomical capture changes', () => {
  expect(gtaoGameplayPolicy(false, 'high', 'webgpu', false)).toBeNull();
  expect(gtaoGameplayPolicy(true, 'high', 'webgl2', false)).toBeNull();
  expect(gtaoGameplayPolicy(true, 'high', 'webgpu', true)).toBeNull();
  expect(gtaoGameplayPolicy(true, 'medium', 'webgpu', false)).toEqual(gtaoReviewPolicy('medium', 'webgpu', false));
});
