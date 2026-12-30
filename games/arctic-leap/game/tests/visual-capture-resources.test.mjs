import { expect, test } from 'vitest';
import { captureWorkerResources } from '../e2e/visual-capture-io.mjs';

test('worker resource observations are nonnegative and cumulative counters do not regress', () => {
  const before = captureWorkerResources();
  const after = captureWorkerResources();
  for (const sample of [before, after]) {
    expect(Object.keys(sample).sort()).toEqual(['lifetimePeakRssBytes', 'rssBytes', 'systemCpuMicros', 'userCpuMicros']);
    for (const value of Object.values(sample)) {
      expect(Number.isSafeInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
    }
    expect(sample.rssBytes).toBeGreaterThan(0);
    expect(sample.lifetimePeakRssBytes).toBeGreaterThan(0);
  }
  expect(after.lifetimePeakRssBytes).toBeGreaterThanOrEqual(before.lifetimePeakRssBytes);
  expect(after.userCpuMicros).toBeGreaterThanOrEqual(before.userCpuMicros);
  expect(after.systemCpuMicros).toBeGreaterThanOrEqual(before.systemCpuMicros);
});
