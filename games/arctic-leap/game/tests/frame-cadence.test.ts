import { expect, test } from 'vitest';
import { FrameCadence } from '../src/rendering/frame-cadence';

test('reports relative slowdowns separately from ordinary frame percentiles', () => {
  const c = new FrameCadence();
  for (const t of [0, 10, 20, 40, 60, 65, 75]) c.observe(t, true);
  expect(c.spread()).toEqual({ samples: 6, p50: 10, p95: 20, p99: 20 });
  expect(c.report()).toEqual({ intervals: 6, activeIntervalMs: 75, longestIntervalMs: 20,
    relativeSlowdowns: 2, comparablePairs: 5, invalidObservations: 0 });
});

test('pauses and invalid observations break both kinds of continuity', () => {
  const c = new FrameCadence();
  c.observe(0, true); c.observe(10, true); c.observe(1000, false);
  c.observe(2000, true); c.observe(2100, true);
  c.observe(NaN, true); c.observe(3000, true); c.observe(3000, true);
  c.observe(4000, true); c.observe(3999, true);
  c.observe(5000, true); c.observe(5005, true);
  expect(c.report()).toEqual({ intervals: 3, activeIntervalMs: 115, longestIntervalMs: 100,
    relativeSlowdowns: 0, comparablePairs: 0, invalidObservations: 3 });
});

test('rolling window evicts old stalls without losing lifetime evidence', () => {
  const c = new FrameCadence();
  expect(c.report().longestIntervalMs).toBeNull();
  c.observe(0, true); c.observe(1000, true);
  for (let i = 1; i <= 700; i++) c.observe(1000 + i * 10, true);
  expect(c.spread()).toEqual({ samples: 600, p50: 10, p95: 10, p99: 10 });
  expect(c.report()).toMatchObject({ intervals: 701, activeIntervalMs: 8000, longestIntervalMs: 1000,
    relativeSlowdowns: 0, comparablePairs: 700 });
});
