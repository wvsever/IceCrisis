import { describe, expect, it, vi } from 'vitest';
import { qualifyFirstFrame } from '../src/rendering/first-frame-startup';
import { BackendStartupError, type StartupSelection } from '../src/rendering/backend-selection';
import { environmentFallback } from '../src/rendering/native-environment-startup';

function pending<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const frame = pending<void>(), scope = pending<GPUError | null>(), lost = pending<GPUDeviceLostInfo>();
  const mock = { pushErrorScope: vi.fn(), popErrorScope: vi.fn(() => scope.promise),
    lost: lost.promise, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  return { frame, scope, lost, mock, device: mock as unknown as GPUDevice };
}
describe('first native gameplay frame', () => {
  it('does not activate until render and validation have completed', async () => {
    const f = fixture(), activated = vi.fn();
    const work = qualifyFirstFrame(f.device, () => f.frame.promise, () => true, () => true).then(activated);
    expect(activated).not.toHaveBeenCalled();
    f.frame.resolve(undefined);
    await Promise.resolve();
    expect(activated).not.toHaveBeenCalled();
    f.scope.resolve(null);
    await work;
    expect(activated).toHaveBeenCalledOnce();
    expect(f.mock.popErrorScope).toHaveBeenCalledOnce();
    expect(f.mock.removeEventListener).toHaveBeenCalledOnce();
  });
  it('rejects a resolved render that never presented', async () => {
    const f = fixture();
    f.scope.resolve(null);
    await expect(qualifyFirstFrame(f.device, () => {}, () => true, () => false))
      .rejects.toMatchObject({ reason: 'first-frame-failed' });
  });
  it('classifies settled render and validation failures', async () => {
    const f = fixture();
    f.scope.resolve(null);
    await expect(qualifyFirstFrame(f.device, () => { throw Error('render'); }, () => true, () => true))
      .rejects.toMatchObject({ reason: 'first-frame-failed' });
    const g = fixture();
    g.scope.resolve({ message: 'validation' } as GPUError);
    await expect(qualifyFirstFrame(g.device, () => {}, () => true, () => true))
      .rejects.toMatchObject({ reason: 'first-frame-failed' });
  });
  it('bounds pending compilation and fences late settlement', async () => {
    vi.useFakeTimers();
    try {
      const f = fixture(), activate = vi.fn();
      const work = qualifyFirstFrame(f.device, () => f.frame.promise, () => true, () => true, 10).then(activate);
      const rejected = expect(work).rejects.toMatchObject({ reason: 'first-frame-timed-out' });
      await vi.advanceTimersByTimeAsync(10);
      await rejected;
      f.frame.reject(Error('retired')); f.scope.reject(Error('retired'));
      await Promise.resolve();
      expect(activate).not.toHaveBeenCalled();
      expect(f.mock.popErrorScope).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });
  it('stops waiting on device loss', async () => {
    const f = fixture();
    const work = qualifyFirstFrame(f.device, () => f.frame.promise, () => true, () => true);
    f.lost.resolve({ reason: 'destroyed', message: '' } as GPUDeviceLostInfo);
    await expect(work).rejects.toMatchObject({ reason: 'first-frame-device-lost' });
    f.frame.resolve(undefined); f.scope.resolve(null);
  });
  it('allows only settled first-frame failure to fall back after cleanup', () => {
    const selection: StartupSelection = { requested: 'auto', selected: 'webgpu', reason: 'native-webgpu' };
    const cleanup = vi.fn();
    expect(environmentFallback(selection, new BackendStartupError('first-frame-failed'), cleanup).reason).toBe('first-frame-failed');
    for (const reason of ['first-frame-timed-out', 'first-frame-device-lost'] as const) {
      expect(() => environmentFallback(selection, new BackendStartupError(reason), cleanup)).toThrow();
    }
    expect(() => environmentFallback({ ...selection, requested: 'webgpu' }, new BackendStartupError('first-frame-failed'), cleanup)).toThrow();
    expect(cleanup).toHaveBeenCalledTimes(4);
  });
});
