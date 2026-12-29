import { describe, expect, it, vi } from 'vitest';
import { BackendStartupError, type StartupSelection } from '../src/rendering/backend-selection';
import { environmentFallback, initializeNativeEnvironment } from '../src/rendering/native-environment-startup';

function pending<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const submitted = pending<void>(), scope = pending<GPUError | null>(), lost = pending<GPUDeviceLostInfo>();
  const device = { pushErrorScope: vi.fn(), popErrorScope: vi.fn(() => scope.promise),
    queue: { onSubmittedWorkDone: vi.fn(() => submitted.promise) }, lost: lost.promise };
  return { device: device as unknown as GPUDevice, mock: device, submitted, scope, lost };
}
describe('bounded environment startup', () => {
  it('requires both the submission and scope receipt', async () => {
    const f = fixture(), build = vi.fn(), complete = vi.fn();
    const run = initializeNativeEnvironment(f.device, build, () => true).then(complete);
    expect(build).toHaveBeenCalledOnce();
    expect(f.mock.popErrorScope).toHaveBeenCalledOnce();
    f.submitted.resolve(undefined);
    await Promise.resolve();
    expect(complete).not.toHaveBeenCalled();
    f.scope.resolve(null);
    await run;
    expect(complete).toHaveBeenCalledOnce();
  });
  it('classifies a validation error and a device loss', async () => {
    const f = fixture();
    const run = initializeNativeEnvironment(f.device, () => {}, () => true);
    f.submitted.resolve(undefined);
    f.scope.resolve({ message: 'invalid' } as GPUError);
    await expect(run).rejects.toMatchObject({ reason: 'scene-validation-failed' });
    const g = fixture(), other = initializeNativeEnvironment(g.device, () => {}, () => false);
    g.lost.resolve({ reason: 'destroyed', message: '' } as GPUDeviceLostInfo);
    await expect(other).rejects.toMatchObject({ reason: 'scene-device-lost' });
    g.submitted.reject(Error('late submission'));
    g.scope.reject(Error('late scope'));
  });
  it('bounds a hung receipt and observes late rejection without resuming startup', async () => {
    vi.useFakeTimers();
    try {
      const f = fixture(), run = initializeNativeEnvironment(f.device, () => {}, () => true, 10);
      const rejected = expect(run).rejects.toMatchObject({ reason: 'scene-initialization-timed-out' });
      await vi.advanceTimersByTimeAsync(10);
      await rejected;
      f.submitted.reject(Error('late work'));
      f.scope.reject(Error('late receipt'));
      await Promise.resolve();
      expect(f.mock.popErrorScope).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });
  it('closes the scope even if construction throws', async () => {
    const f = fixture();
    await expect(initializeNativeEnvironment(f.device, () => { throw Error('constructor'); }, () => true))
      .rejects.toMatchObject({ reason: 'scene-construction-failed' });
    expect(f.mock.popErrorScope).toHaveBeenCalledOnce();
    f.scope.reject(Error('late receipt'));
  });
});
describe('pre-play fallback policy', () => {
  const auto: StartupSelection = { requested: 'auto', selected: 'webgpu', reason: 'native-webgpu' };
  const error = new BackendStartupError('scene-initialization-timed-out');
  it('requires completed rollback before returning WebGL2', () => {
    const rollback = vi.fn();
    expect(environmentFallback(auto, error, rollback)).toEqual({ requested: 'auto', selected: 'webgl2', reason: error.reason });
    expect(rollback).toHaveBeenCalledOnce();
  });
  it('never retries a forced request or a partial constructor', () => {
    const rollback = vi.fn();
    expect(() => environmentFallback({ ...auto, requested: 'webgpu' }, error, rollback)).toThrow(error);
    expect(rollback).toHaveBeenCalledOnce();
    expect(() => environmentFallback(auto, error, undefined)).toThrow(error);
    expect(() => environmentFallback(auto, new BackendStartupError('scene-construction-failed'), rollback)).toThrow();
  });
  it('fails closed if disposal throws', () => {
    expect(() => environmentFallback(auto, error, () => { throw Error('cleanup'); })).toThrow('cleanup');
  });
});
