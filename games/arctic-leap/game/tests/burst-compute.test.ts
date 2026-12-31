import { describe, expect, test, vi } from 'vitest';
import type { NativeCompute } from '../src/rendering/native-compute';
import { createComputeBursts } from '../src/rendering/effects/burst-compute';

function service() {
  const registerTsl = vi.fn(), submitTsl = vi.fn();
  const compute = {
    capabilities: { maxStorageBufferBindingSize: 65536, maxBufferSize: 65536, maxComputeWorkgroupsPerDimension: 16 },
    registerTsl, submitTsl,
  } as unknown as NativeCompute;
  return { compute, registerTsl, submitTsl };
}

describe('AR-10 native burst ring ownership', () => {
  test('one dispatch per event; bounded ring wrap and deterministic reset', () => {
    const { compute, registerTsl, submitTsl } = service();
    const pool = createComputeBursts(compute, 400);
    expect(registerTsl).toHaveBeenCalledWith('ar10-bursts', expect.anything(), 25600);
    pool.reset();
    expect(pool.busy(0)).toBe(false);
    pool.snow(0, 0.3, 0, 0.1, 40, 0, 0.7);
    expect(pool.snapshot()).toMatchObject({ next: 40, emitted: 40, events: 1, overwritten: 0 });
    for (let i = 0; i < 4; i++) pool.splash(0, 0, 0.1, 110, 0.5, 1);
    expect(pool.snapshot()).toMatchObject({ next: 80, emitted: 480, events: 5, overwritten: 80 });
    expect(pool.busy(0.3)).toBe(true);
    expect(pool.busy(1.4)).toBe(false);
    expect(submitTsl).toHaveBeenCalledTimes(6);
    pool.reset();
    expect(pool.snapshot()).toMatchObject({ next: 0, emitted: 0, events: 0, overwritten: 0 });
    expect(pool.busy(0.3)).toBe(false);
    expect(registerTsl).toHaveBeenCalledTimes(1);
  });

  test('clamps a single oversized event and rejects invalid input', () => {
    const { compute, submitTsl } = service();
    const pool = createComputeBursts(compute, 90);
    pool.splash(0, 0, 0.1, 200, 0.5, 1);
    expect(pool.snapshot()).toMatchObject({ next: 0, emitted: 90, events: 1 });
    pool.snow(0, 0, 0, 0, 0, 0, 0);
    expect(() => pool.splash(0, 0, -1, 5, 0.5, 1)).toThrow(RangeError);
    expect(() => pool.splash(NaN, 0, 0, 5, 0.5, 1)).toThrow(RangeError);
    expect(() => pool.splash(0, 0, 0, 1.5, 0.5, 1)).toThrow(RangeError);
    expect(submitTsl).toHaveBeenCalledTimes(1);
  });
  test('rejects invalid storage capacity before registration', () => {
    const { compute, registerTsl } = service();
    for (const capacity of [0, -1, 2.5, 1025, NaN, Infinity])
      expect(() => createComputeBursts(compute, capacity)).toThrow(RangeError);
    expect(registerTsl).not.toHaveBeenCalled();
  });
});
