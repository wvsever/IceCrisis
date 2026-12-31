import { describe, expect, test, vi } from 'vitest';
import type { NativeCompute } from '../../../../arctic-engine/gpu/compute/native-compute.ts';
import { createSpindrift } from '../src/rendering/effects/spindrift-compute';
import { spindriftRadius } from '../src/rendering/effects/spindrift-support';
import { edgeInfo, FLOE_MODELS, FLOE_SHAPES } from '../src/simulation/shapes';

function service() {
  const registerTsl = vi.fn(), submitTsl = vi.fn();
  const compute = {
    capabilities: { maxStorageBufferBindingSize: 16384, maxBufferSize: 16384, maxComputeWorkgroupsPerDimension: 16 },
    registerTsl, submitTsl,
  } as unknown as NativeCompute;
  return { compute, registerTsl, submitTsl };
}

describe('AR-10 spindrift', () => {
  test.each(FLOE_MODELS)('support disk remains inside %s with sprite margin', model => {
    const radius = spindriftRadius(model);
    expect(radius).toBeGreaterThan(0);
    for (let i = 0; i < 128; i++) {
      const angle = i * Math.PI / 64;
      expect(edgeInfo(FLOE_SHAPES[model].outline, radius * Math.cos(angle), radius * Math.sin(angle)).inset)
        .toBeGreaterThanOrEqual(0.299999);
    }
  });
  test('dispatches only when absolute time or support changes; clears on reset', () => {
    const { compute, registerTsl, submitTsl } = service();
    const drift = createSpindrift(compute, 240);
    expect(registerTsl).toHaveBeenCalledWith('ar10-spindrift', expect.anything(), 3840);
    drift.prepare(0);
    drift.prepare(0);
    drift.prepare(1, 2, 0.25, 3, 1);
    drift.prepare(1, 2, 0.25, 3, 1);
    drift.prepare(1, 3, 0.25, 3, 1);
    drift.prepare(0);
    expect(submitTsl).toHaveBeenCalledTimes(4);
    expect(() => drift.prepare(-1)).toThrow(RangeError);
    expect(() => drift.prepare(1, 0, 0, 0, -1)).toThrow(RangeError);
    expect(() => drift.prepare(1, Infinity)).toThrow(RangeError);
    expect(submitTsl).toHaveBeenCalledTimes(4);
  });
  test('rejects invalid storage capacity before registration', () => {
    const { compute, registerTsl } = service();
    for (const n of [0, -1, 1.5, 1025, Infinity, NaN])
      expect(() => createSpindrift(compute, n)).toThrow(RangeError);
    expect(registerTsl).not.toHaveBeenCalled();
  });
});
