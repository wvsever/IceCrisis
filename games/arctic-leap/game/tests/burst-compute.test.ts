import { describe, expect, test, vi } from 'vitest';
import type { NativeCompute } from '../../../../arctic-engine/gpu/compute/native-compute.ts';
import { Vector4 } from 'three';
import { floePose, floeTop, toWorld } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { BURSTS, BURST_SECONDS, flakesIn } from '../src/rendering/effects/burst-kinds';
import { ICE_PLANES, icePlanes } from '../src/rendering/effects/ice-planes';
import { makeFloe } from './helpers';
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
    // Powder and mist hang in the air longer than the earlier sprites did.
    expect(pool.busy(0.1 + BURST_SECONDS - 0.01)).toBe(true);
    expect(pool.busy(0.1 + BURST_SECONDS)).toBe(false);
    expect(pool.used).toBe(400);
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
    expect(() => pool.pour(0, 0, 0, 0, 5, 0, 1, NaN)).toThrow(RangeError);
    expect(submitTsl).toHaveBeenCalledTimes(1);
  });

  test('starts at the front again when nothing is left, so that few quads are drawn', () => {
    const pool = createComputeBursts(service().compute, 400);
    pool.splash(0, 0, 1, 110, 0.5, 1);
    pool.breath(0, 1, 0, 1.5, 12, 0, 0);
    expect(pool.used).toBe(122);
    pool.shake(0, 0, 0, 1.5 + BURST_SECONDS, 30, 0, -1);
    expect(pool.used).toBe(30);
    expect(pool.snapshot()).toMatchObject({ next: 30, events: 3, overwritten: 0 });
  });

  test('rejects invalid storage capacity before registration', () => {
    const { compute, registerTsl } = service();
    for (const capacity of [0, -1, 2.5, 1025, NaN, Infinity])
      expect(() => createComputeBursts(compute, capacity)).toThrow(RangeError);
    expect(registerTsl).not.toHaveBeenCalled();
  });
});

test.each(Object.keys(FLOE_SHAPES) as (keyof typeof FLOE_SHAPES)[])('%s: the planes for the graphics card tell ice from water like the outline', (model) => {
  const floe = { ...makeFloe(0, 3, -4, { heading: 0.7 }), model }, pose = floePose(floe, 2), planes = Array.from({ length: ICE_PLANES }, () => new Vector4());
  icePlanes(model, pose, planes);
  expect(floeTop(floe)).toBeGreaterThan(0);
  for (let i = 0; i < 400; i++) {
    const x = (i % 20) * 0.36 - 3.4, z = Math.floor(i / 20) * 0.36 - 3.4, at = toWorld(pose, x, z), { inset } = edgeInfo(FLOE_SHAPES[model].outline, x, z);
    const inside = Math.min(...planes.map((p) => at.x * p.x + at.z * p.y + p.z));
    if (inset > 0.01) expect(inside).toBeGreaterThan(0.1);
    if (inset < -0.2) expect(inside).toBeLessThan(0);
  }
});

test('every quality level gets everything, a stronger one more of it, and clear weather the fewest flakes', () => {
  for (const key of Object.keys(BURSTS.low) as (keyof typeof BURSTS.low)[]) {
    expect(BURSTS.low[key]).toBeGreaterThan(0);
    expect(BURSTS.medium[key]).toBeGreaterThan(BURSTS.low[key]);
    expect(BURSTS.high[key]).toBeGreaterThan(BURSTS.medium[key]);
  }
  for (const quality of ['low', 'medium', 'high'] as const) {
    expect(BURSTS[quality].splash + BURSTS[quality].kick).toBeLessThan(BURSTS[quality].capacity);
    for (const light of ['golden-hour', 'overcast', 'aurora']) expect(flakesIn(quality, light)).toBeGreaterThan(flakesIn(quality, 'daylight'));
    expect(flakesIn(quality, 'something-else')).toBe(flakesIn(quality, 'daylight'));
  }
});
