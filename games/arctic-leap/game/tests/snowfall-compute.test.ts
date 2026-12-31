import { describe, expect, test, vi } from 'vitest';
import type { NativeCompute } from '../../../../arctic-engine/gpu/compute/native-compute.ts';
import { createComputeSnowfall } from '../src/rendering/effects/snowfall-compute';

function service() {
  const registerTsl = vi.fn(), submitTsl = vi.fn();
  const compute = {
    capabilities: { maxStorageBufferBindingSize: 16384, maxComputeWorkgroupsPerDimension: 16 },
    registerTsl, submitTsl,
  } as unknown as NativeCompute;
  return { compute, registerTsl, submitTsl };
}

describe('AR-10 native snowfall workload ownership', () => {
  test('registers once and dispatches only for distinct absolute float32 times', () => {
    const { compute, registerTsl, submitTsl } = service();
    const snow = createComputeSnowfall(compute, 600);
    expect(snow.capacity).toBe(600);
    expect(snow.bytes).toBe(9600);
    expect(registerTsl).toHaveBeenCalledTimes(1);
    expect(registerTsl).toHaveBeenCalledWith('ar10-snowfall', expect.anything(), 9600);
    expect(snow.sample).toBeTruthy();
    for (const t of [0, 0, 1, 1 + Number.EPSILON, 4, 0, 1]) snow.prepare(t);
    expect(submitTsl).toHaveBeenCalledTimes(5);
    expect(submitTsl.mock.calls.every(args => args[0] === 'ar10-snowfall')).toBe(true);
    for (const t of [-1, NaN, Infinity]) expect(() => snow.prepare(t)).toThrow(RangeError);
    expect(submitTsl).toHaveBeenCalledTimes(5);
  });
  test('storm severity invalidates the paused checkpoint only when changed', () => {
    const { compute, submitTsl } = service();
    const snow = createComputeSnowfall(compute, 600);
    snow.prepare(1);
    snow.setStorm(0);
    snow.prepare(1);
    expect(submitTsl).toHaveBeenCalledTimes(1);
    snow.setStorm(1);
    snow.prepare(1);
    snow.setStorm(1);
    snow.prepare(1);
    expect(submitTsl).toHaveBeenCalledTimes(2);
    expect(() => snow.setStorm(-0.1)).toThrow(RangeError);
    expect(() => snow.setStorm(1.1)).toThrow(RangeError);
    expect(() => snow.setStorm(NaN)).toThrow(RangeError);
  });

  test('rejects invalid or oversized storage capacity before registration', () => {
    const { compute, registerTsl } = service();
    for (const capacity of [0, -1, 2.5, 1025, NaN, Infinity])
      expect(() => createComputeSnowfall(compute, capacity)).toThrow(RangeError);
    expect(registerTsl).not.toHaveBeenCalled();
  });
});
