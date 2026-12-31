import { BufferAttribute, BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { groomAttributes } from '../../../../arctic-engine/creatures/fur-base.ts';
import { measureLocks } from '../src/rendering/fur-locks';

test('shell simplification preserves regional clumping and standing height without adding runtime attributes', () => {
  const n = [0, 1, 0], short = [0.003, 0.004, 0], long = [0.03, 0.025, 0];
  const a = groomAttributes(n, short, 0.1), b = groomAttributes(n, short, 0.9), c = groomAttributes(n, long, 0.9);
  expect(a).toHaveLength(8);
  expect(a.slice(0, 7)).toEqual(b.slice(0, 7));
  expect(a[7]).toBeCloseTo(0.1);
  expect(b[7]).toBeCloseTo(0.9);
  expect(a[1]).toBeGreaterThan(c[1]!);
  expect(a[6]).toBeLessThan(c[6]!);
  expect(groomAttributes(n, [0, 0, 0], 1).slice(6)).toEqual([0, 0]);
  expect(groomAttributes(n, short, 2)[7]).toBe(1);
});

test('a closer root in a later spatial ring determines lock height', () => {
  const skin = new BufferGeometry();
  skin.setAttribute('position', new BufferAttribute(new Float32Array([-0.019, 0, 0, 0.041, 0.009, 0]), 3));
  skin.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0]), 3));
  skin.setAttribute('uv1', new BufferAttribute(new Float32Array([0, 0.02, 0, 0.02]), 2));
  skin.setAttribute('uv2', new BufferAttribute(new Float32Array([0, 0.5, 0, 0.5]), 2));
  const lock = new BufferGeometry();
  lock.setAttribute('position', new BufferAttribute(new Float32Array([0.019, 0.010, 0, 0.019, 0.016, 0]), 3));
  lock.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 0, 1]), 2));
  measureLocks(lock, skin);
  const a = lock.getAttribute('furLock');
  expect(a.getX(0)).toBe(0);
  expect(a.getY(0)).toBeCloseTo(0.05, 4);
  expect(a.getY(1)).toBeCloseTo(0.35, 4);
  skin.dispose();
  lock.dispose();
});
