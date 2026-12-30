import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PendingReadings, READING_LIMIT_MS } from '../src/rendering/pending-readings';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
function later() {
  let resolve!: (value: unknown) => void, reject!: (error: Error) => void;
  const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('with nothing open the device goes at once', async () => {
  const readings = new PendingReadings(), destroy = vi.fn(), done = later();
  readings.settle(destroy);
  expect(destroy).toHaveBeenCalledTimes(1);
  readings.add(done.promise);
  done.resolve(1);
  await vi.advanceTimersByTimeAsync(0);
  readings.settle(destroy);
  expect(destroy).toHaveBeenCalledTimes(2);
});

test('the device stays until every reading has arrived or failed', async () => {
  const readings = new PendingReadings(), destroy = vi.fn(), a = later(), b = later();
  readings.add(a.promise);
  readings.add(b.promise);
  readings.settle(destroy);
  a.reject(new Error('lost'));
  await vi.advanceTimersByTimeAsync(0);
  expect(destroy).not.toHaveBeenCalled();
  b.resolve(1);
  await vi.advanceTimersByTimeAsync(0);
  expect(destroy).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2 * READING_LIMIT_MS);
  expect(destroy).toHaveBeenCalledTimes(1);
});

test('a reading that never arrives does not keep the device', async () => {
  const readings = new PendingReadings(), destroy = vi.fn(), never = later();
  readings.add(never.promise);
  readings.settle(destroy);
  await vi.advanceTimersByTimeAsync(READING_LIMIT_MS - 1);
  expect(destroy).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(destroy).toHaveBeenCalledTimes(1);
  never.resolve(1);
  await vi.advanceTimersByTimeAsync(0);
  expect(destroy).toHaveBeenCalledTimes(1);
});
