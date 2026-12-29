import { expect, test, vi } from 'vitest';
import { classifyDeviceLoss, RecoveryLifecycle } from '../src/rendering/recovery-lifecycle';

const bounds = { maxAttempts: 2, milliseconds: 1000 };
function candidate() { return { dispose: vi.fn() }; }
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test('classifies native destruction separately from unknown loss', () => {
  expect(classifyDeviceLoss({ reason: 'destroyed', message: 'test loss' })).toEqual({ reason: 'destroyed', message: 'test loss' });
  expect(classifyDeviceLoss({ reason: 'unknown', message: 'driver' })).toEqual({ reason: 'unknown', message: 'driver' });
});

test('retries a rejected preparation and transfers exactly one verified candidate', async () => {
  const life = new RecoveryLifecycle<ReturnType<typeof candidate>>();
  const next = candidate(), publish = vi.fn();
  const prepare = vi.fn().mockRejectedValueOnce(Error('adapter unavailable')).mockResolvedValueOnce(next);
  expect(await life.recover(0, prepare, publish, bounds)).toBe('recovered');
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(publish).toHaveBeenCalledExactlyOnceWith(next);
  expect(next.dispose).not.toHaveBeenCalled();
  expect(life.diagnostics()).toEqual({ phase: 'recovered', generation: 1, attempts: 2, failure: null });
});

test('duplicate and stale generations cannot publish or start another incident', async () => {
  const life = new RecoveryLifecycle<ReturnType<typeof candidate>>();
  const pending = deferred<ReturnType<typeof candidate>>();
  const publish = vi.fn();
  const first = life.recover(0, () => pending.promise, publish, bounds);
  const duplicate = vi.fn();
  expect(await life.recover(0, duplicate, publish, bounds)).toBe('ignored');
  expect(await life.recover(1, duplicate, publish, bounds)).toBe('ignored');
  pending.resolve(candidate());
  expect(await first).toBe('recovered');
  expect(await life.recover(0, duplicate, publish, bounds)).toBe('ignored');
  expect(duplicate).not.toHaveBeenCalled();
  expect(await life.recover(1, async () => candidate(), publish, bounds)).toBe('recovered');
  expect(life.diagnostics().generation).toBe(2);
});

test('retry budget exhausts and cannot be restarted by a stale callback', async () => {
  const life = new RecoveryLifecycle<ReturnType<typeof candidate>>();
  const prepare = vi.fn().mockRejectedValue(Error('failed'));
  const publish = vi.fn();
  expect(await life.recover(0, prepare, publish, bounds)).toBe('failed');
  expect(life.diagnostics()).toEqual({ phase: 'failed', generation: 1, attempts: 2, failure: 'Error: failed' });
  expect(await life.recover(1, prepare, publish, bounds)).toBe('ignored');
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(publish).not.toHaveBeenCalled();
});

test('timeout fences an uninterruptible preparation and releases its late candidate', async () => {
  vi.useFakeTimers();
  try {
    const life = new RecoveryLifecycle<ReturnType<typeof candidate>>();
    const late = candidate(), pending = deferred<typeof late>(), publish = vi.fn();
    const prepare = vi.fn((_signal: AbortSignal) => pending.promise);
    const recovery = life.recover(0, prepare, publish, { ...bounds, milliseconds: 20 });
    await vi.advanceTimersByTimeAsync(20);
    expect(await recovery).toBe('timed-out');
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(prepare.mock.calls[0]![0].aborted).toBe(true);
    pending.resolve(late);
    await vi.advanceTimersByTimeAsync(0);
    expect(late.dispose).toHaveBeenCalledTimes(1);
    expect(publish).not.toHaveBeenCalled();
    expect(life.diagnostics().phase).toBe('timed-out');
  } finally { vi.useRealTimers(); }
});

test('external cancellation fences immediately, including late candidate disposal', async () => {
  const life = new RecoveryLifecycle<ReturnType<typeof candidate>>();
  const late = candidate(), pending = deferred<typeof late>(), publish = vi.fn();
  const abort = new AbortController();
  const result = life.recover(0, () => pending.promise, publish, { ...bounds, signal: abort.signal });
  await Promise.resolve();
  abort.abort();
  life.cancel();
  expect(await result).toBe('cancelled');
  pending.resolve(late);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(late.dispose).toHaveBeenCalledTimes(1);
  expect(publish).not.toHaveBeenCalled();
  expect(life.diagnostics().phase).toBe('cancelled');
});

test('a failed synchronous publication releases the unpublished candidate', async () => {
  const life = new RecoveryLifecycle<ReturnType<typeof candidate>>();
  const next = candidate();
  expect(await life.recover(0, async () => next, () => { throw Error('validation'); },
    { ...bounds, maxAttempts: 1 })).toBe('failed');
  expect(next.dispose).toHaveBeenCalledTimes(1);
  expect(life.diagnostics().failure).toBe('Error: validation');
});
