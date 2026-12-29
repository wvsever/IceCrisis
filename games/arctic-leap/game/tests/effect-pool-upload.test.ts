import type { InstancedBufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { EFFECT_ORIGIN_ATTRIBUTE, Pool } from '../src/rendering/effects/pool';

const names = ['from', 'go', 'look'] as const;
const attribute = (pool: Pool, name: string) => pool.geometry.getAttribute(name) as InstancedBufferAttribute;
const rows = (pool: Pool) => names.map(name => attribute(pool, name));
const consume = (pool: Pool) => rows(pool).forEach(row => row.clearUpdateRanges());

test('a single particle dirties only its four components in each written row', () => {
  const pool = new Pool(128, names);
  consume(pool);
  const versions = rows(pool).map(row => row.version);
  const slot = pool.add(1, 2);
  expect(slot).toBe(0);
  expect(attribute(pool, 'from').updateRanges).toEqual([{ start: 0, count: 4 }]);
  expect(attribute(pool, 'go').updateRanges).toEqual([{ start: 0, count: 4 }]);
  expect(attribute(pool, 'look').updateRanges).toEqual([]);
  expect(attribute(pool, 'look').version).toBe(versions[2]);
  pool.set(slot, 0, 3, 4, 5);
  pool.set(slot, 2, 6, 7, 8, 9);
  expect(pool.read(slot, 0)).toEqual([3, 4, 5, 1]);
  expect(pool.read(slot, 2)).toEqual([6, 7, 8, 9]);
  expect(rows(pool).map(row => row.updateRanges)).toEqual(names.map(() => [{ start: 0, count: 4 }]));
  expect(attribute(pool, EFFECT_ORIGIN_ATTRIBUTE)).toBe(attribute(pool, 'from'));
  expect(pool.geometry.instanceCount).toBe(128);
  pool.geometry.dispose();
});

test('adjacent bursts coalesce but ordinary and reserved wake slots remain disjoint', () => {
  const pool = new Pool(16, names, 4);
  consume(pool);
  for (let i = 0; i < 3; i++) pool.add(i, 10);
  expect(pool.addReserved(3, 10)).toBe(12);
  for (const name of ['from', 'go']) expect(attribute(pool, name).updateRanges).toEqual([
    { start: 0, count: 12 }, { start: 48, count: 4 },
  ]);
  expect(attribute(pool, 'look').updateRanges).toEqual([]);
  consume(pool);
  // Advance ordinary and reserved rings through wrap, without rendering.
  for (let i = 0; i < 10; i++) pool.add(4 + i, 20);
  for (let i = 0; i < 4; i++) pool.addReserved(4 + i, 20);
  expect(attribute(pool, 'from').updateRanges).toEqual([
    { start: 0, count: 4 }, { start: 12, count: 52 },
  ]);
  expect(pool.read(0, 0)[3]).toBe(13);
  expect(pool.read(12, 0)[3]).toBe(7);
  pool.geometry.dispose();
});

test('sparse changes remain bounded and retain every pending write until consumption', () => {
  const pool = new Pool(64, names);
  consume(pool);
  const row = attribute(pool, 'look');
  const gpu = new Float32Array(row.array.length);
  for (let slot = 0; slot < 64; slot += 2) {
    pool.set(slot, 2, slot + 1, 2, 3, 4);
    expect(row.updateRanges.length).toBeLessThanOrEqual(8);
  }
  for (const { start, count } of row.updateRanges)
    gpu.set(row.array.subarray(start, start + count), start);
  expect(gpu).toEqual(new Float32Array(row.array));
  consume(pool);
  const version = row.version;
  pool.set(62, 2, 9, 8, 7, 6);
  expect(row.version).toBeGreaterThan(version);
  expect(row.updateRanges).toEqual([{ start: 248, count: 4 }]);
  for (const { start, count } of row.updateRanges)
    gpu.set(row.array.subarray(start, start + count), start);
  expect(gpu).toEqual(new Float32Array(row.array));
  pool.geometry.dispose();
});

test('reset supersedes unconsumed ranges and later births cannot lose the reset', () => {
  const pool = new Pool(16, names, 4);
  const gpu = rows(pool).map(row => new Float32Array(row.array.length));
  const upload = () => {
    rows(pool).forEach((row, i) => {
      for (const { start, count } of row.updateRanges)
        gpu[i]!.set(row.array.subarray(start, start + count), start);
      row.clearUpdateRanges();
      expect(gpu[i]).toEqual(new Float32Array(row.array));
    });
  };
  upload();
  const slot = pool.addReserved(2, 10);
  pool.set(slot, 2, 1, 2, 3, 4);
  upload();
  pool.add(3, 10);
  pool.clear();
  expect(pool.alive(4)).toBe(0);
  pool.add(5, 2);
  rows(pool).forEach(row => expect(row.updateRanges).toEqual([{ start: 0, count: 64 }]));
  upload();
  expect(pool.alive(6)).toBe(1);
  expect(pool.read(slot, 2)).toEqual([0, 0, 0, 0]);
  pool.geometry.dispose();
});
