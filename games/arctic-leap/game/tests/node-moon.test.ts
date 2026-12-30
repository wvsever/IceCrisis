import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { vec3 } from 'three/tsl';
import { AURORA } from '../src/rendering/light';
import { moonBasis, moonDiscNode, moonRadius } from '../src/rendering/node-moon';

test('moon basis is normalized, orthogonal and stable at polar directions', () => {
  for (const direction of [AURORA.sun.direction, new Vector3(0, 1, 0), new Vector3(0, -1, 0)]) {
    const { normal, right, up } = moonBasis(direction);
    for (const axis of [normal, right, up]) expect(axis.length()).toBeCloseTo(1, 12);
    expect(normal.dot(right)).toBeCloseTo(0, 12);
    expect(normal.dot(up)).toBeCloseTo(0, 12);
    expect(right.dot(up)).toBeCloseTo(0, 12);
    expect(normal.distanceTo(direction)).toBeLessThan(1e-12);
  }
});

test('lunar radius follows the authored cosine rim and graph constructs', () => {
  const [rim, core] = AURORA.sky.discEdge!;
  const radius = moonRadius(rim);
  expect(radius).toBeCloseTo(0.0253, 4);
  expect(radius * radius + rim * rim).toBeCloseTo(1, 12);
  expect(moonRadius(core)).toBeLessThan(radius);
  const direction = vec3(0, 1, 0);
  expect(moonDiscNode(direction, direction.y, AURORA.sun.direction, rim, core)).toBeTruthy();
});
