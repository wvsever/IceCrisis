import { describe, expect, it } from 'vitest';
import { ComputeBudget, checkDispatch, computeAvailable } from '../../gpu/compute/native-compute.ts';

describe('AR-01 compute contracts', () => {
  it('reserves aligned bytes, rejects overcommit and preserves high-water mark', () => {
    const b = new ComputeBudget(32);
    b.reserve(16); b.reserve(12);
    expect(() => b.reserve(8)).toThrow();
    expect(() => b.reserve(3)).toThrow();
    expect(() => b.release(32)).toThrow();
    b.release(16);
    expect(b.snapshot()).toEqual({ limit: 32, reservedBytes: 12, peakReservedBytes: 28 });
    b.release(12);
    expect(b.snapshot().reservedBytes).toBe(0);
    expect(b.activity()).toEqual({ reservations: 2, releases: 2, cumulativeReservedBytes: 28, cumulativeReleasedBytes: 28 });
  });
  it('checks dispatch limits and rejects fallback as native compute', () => {
    expect(() => checkDispatch([1, 2, 4], 4)).not.toThrow();
    for (const dims of [[0, 1, 1], [1, 1, 5], [1, 1], [1, 1, 1.5]])
      expect(() => checkDispatch(dims, 4)).toThrow();
    expect(computeAvailable({ isWebGPUBackend: true })).toBe(true);
    expect(computeAvailable({ isWebGLBackend: true })).toBe(false);
    expect(computeAvailable({ isWebGPUBackend: true, isWebGLBackend: true })).toBe(false);
  });
});
