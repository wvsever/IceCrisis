import { LinearMipmapLinearFilter } from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { NativeCompute } from '../../../../arctic-engine/gpu/compute/native-compute.ts';
import { ReliefPrints, touching, TRACK_SPAN, type PawMark } from '../../../../arctic-engine/ice/relief-prints.ts';
import { FLOE_SHAPES, ICE_EDGE } from '../src/simulation/shapes';
import { COMPUTE_BYTES, TRACK_SIZE } from '../src/rendering/compute-bytes';

const mark = (born: number, x = 0, z = 0, floe = 0): PawMark => ({ floe, x, z, turn: 0.4, left: true, hind: false, force: 1, born });
const fake = () => {
  const submitted: string[] = [], reserved: number[] = [];
  const compute = { registerTsl: vi.fn((_: string, __: unknown, bytes: number) => { reserved.push(bytes); }), submitTsl: vi.fn((id: string) => { submitted.push(id); }) };
  return { submitted, reserved, compute: compute as unknown as NativeCompute };
};
let tracks: ReliefPrints | undefined;
afterEach(() => { tracks?.dispose(); tracks = undefined; });

describe('tracks in the snow', () => {
  test('the map covers every place where a bear can leave a print', () => {
    for (const { outline } of Object.values(FLOE_SHAPES)) for (const p of outline) expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(TRACK_SPAN / 2 - 0.24);
    expect(Object.keys(ICE_EDGE).length).toBeGreaterThan(0);
  });

  test('a print shows from its game time on, once, and a pause adds nothing', () => {
    const { compute, submitted } = fake();
    tracks = new ReliefPrints(compute, 3, TRACK_SIZE.low);
    tracks.add(mark(1));
    tracks.update(0.99);
    expect(submitted).toEqual([]);
    expect(tracks.trodden[0]!.value).toBe(0);
    tracks.update(1);
    tracks.update(1);
    expect(submitted).toEqual(['snow-tracks-blank', 'snow-tracks']);
    expect(tracks.trodden.map((t) => t.value)).toEqual([1, 0, 0]);
    tracks.add(mark(2, 0.5));
    tracks.update(3);
    expect(submitted).toEqual(['snow-tracks-blank', 'snow-tracks', 'snow-tracks']);
  });

  test('few and many pictures press the same prints in the same order', () => {
    const orders = [[0.4, 0.7, 1.1, 5], [5]].map((times) => {
      const { compute } = fake(), each = new ReliefPrints(compute, 1, TRACK_SIZE.low);
      for (const m of [mark(0.66), mark(0.5, 0.1), mark(1, 0.2)]) each.add(m);
      for (const t of times) each.update(t);
      const order = each.snapshot().map((m) => m.born);
      each.dispose();
      return order;
    });
    expect(orders[0]).toEqual([0.5, 0.66, 1]);
    expect(orders[1]).toEqual(orders[0]);
  });

  test('level snow is filtered like the maps that replace it, because the shader is made with it', () => {
    tracks = new ReliefPrints(fake().compute, 1, TRACK_SIZE.low);
    const { minFilter, magFilter } = tracks.maps[0]!.value;
    tracks.add(mark(0)); tracks.update(0);
    expect({ minFilter, magFilter }).toEqual({ minFilter: tracks.maps[0]!.value.minFilter, magFilter: tracks.maps[0]!.value.magFilter });
    expect(minFilter).toBe(LinearMipmapLinearFilter);
  });

  test('a new run starts on fresh snow and reuses the texture', () => {
    const { compute, submitted } = fake();
    tracks = new ReliefPrints(compute, 2, TRACK_SIZE.low);
    const level = tracks.maps[0]!.value;
    tracks.add(mark(0)); tracks.update(0);
    const used = tracks.maps[0]!.value;
    expect(used).not.toBe(level);
    tracks.add(mark(9));
    tracks.reset();
    tracks.update(10);
    expect(tracks.maps[0]!.value).toBe(level);
    expect(tracks.trodden[0]!.value).toBe(0);
    expect(tracks.snapshot()).toEqual([]);
    submitted.length = 0;
    tracks.add(mark(0, 0, 0, 1)); tracks.update(0);
    expect(tracks.maps[1]!.value).toBe(used);
    // Cleared before it is used again.
    expect(submitted[0]).toBe('snow-tracks-blank');
  });

  test('another renderer can take the prints over', () => {
    const first = new ReliefPrints(fake().compute, 2, TRACK_SIZE.low);
    first.add(mark(0)); first.add(mark(4, 1)); first.update(1);
    const kept = first.snapshot();
    first.dispose();
    const { compute, submitted } = fake();
    tracks = new ReliefPrints(compute, 2, TRACK_SIZE.low);
    tracks.restore(kept);
    tracks.update(1);
    expect(submitted).toEqual(['snow-tracks-blank', 'snow-tracks']);
    expect(tracks.snapshot()).toEqual(kept);
  });

  test('only prints that reach the square are worked out again, the latest if there are too many', () => {
    const here = mark(0), marks = [mark(0, 2), ...Array.from({ length: 40 }, (_, i) => mark(i, i * 0.001)), here];
    const near = touching(marks, here);
    expect(near).toHaveLength(24);
    expect(near.at(-1)).toBe(here);
    expect(near.every((m) => m.x < 0.5)).toBe(true);
  });

  test('refuses broken places and stays far inside the memory of the session', () => {
    const { compute, reserved } = fake();
    tracks = new ReliefPrints(compute, 10, TRACK_SIZE.high);
    expect(() => tracks!.add(mark(0, NaN))).toThrow(RangeError);
    expect(() => tracks!.add(mark(0, 0, 0, 10))).toThrow(RangeError);
    expect(TRACK_SIZE.high).toBe(512);
    expect(reserved.reduce((a, b) => a + b)).toBeLessThan(COMPUTE_BYTES / 2);
  });
});
