import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { furContactScale } from '../../creatures/fur-contact.ts';

const v = (x: number, y = 0, z = 0) => new Vector3(x, y, z);
const a = v(0, -1), b = v(0, 1);
const scale = (root: Vector3, control: Vector3, end: Vector3, radius = 1) =>
  furContactScale(root, control, end, a, b, radius, 0.002);

test('preserves clear locks and constrains inward tips', () => {
  expect(scale(v(1.2), v(0.1), v(0.5))).toBe(1);
  expect(scale(v(1.2), v(-0.2), v(-0.5))).toBeCloseTo(0.4);
  expect(scale(v(1.2), v(0, 1), v(0, 2))).toBe(1);
});

test('constrains the control point even when the tip exits the proxy', () => {
  const root = v(1.2), control = v(-0.5, 0.2), end = v(0.1, 0.4);
  const s = scale(root, control, end);
  expect(s).toBeCloseTo(0.4);
  for (let k = 0; k <= 100; k++) {
    const t = k / 100;
    const point = root.clone().addScaledVector(control, 2 * t * (1 - t) * s).addScaledVector(end, t * t * s);
    expect(point.x).toBeGreaterThanOrEqual(1 - 1e-8);
  }
  expect(root.toArray()).toEqual([1.2, 0, 0]);
});

test('does not crush the coat at embedded roots or disabled proxies', () => {
  expect(scale(v(0.9), v(-1), v(-2))).toBe(1);
  expect(scale(v(1.001), v(-1), v(-2))).toBe(1);
  expect(scale(v(1.2), v(-1), v(-2), 0)).toBe(1);
});

test('sphere end caps and degenerate capsules remain finite', () => {
  expect(furContactScale(v(0, 2.2), v(0, -0.5), v(0, -1), a, b, 1, 0.002)).toBeCloseTo(0.2);
  expect(furContactScale(v(1.2), v(-0.5), v(-1), v(0), v(0), 1, 0.002)).toBeCloseTo(0.2);
});
