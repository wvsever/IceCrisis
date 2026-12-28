import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { groomTangents } from '../src/rendering/fur-node-groom';

function geometry() {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 0, 1, 1, 0, 0]), 3));
  g.setAttribute('uv1', new BufferAttribute(new Float32Array([0.03, 0.02, 0, 0, 0.04, 0]), 2));
  g.setAttribute('uv2', new BufferAttribute(new Float32Array([0.04, 0.5, 0, 0, 0, 0]), 2));
  return g;
}

test('groom tangent is directional, orthogonal, finite and deterministic even for bare roots', () => {
  const g = geometry(), t = groomTangents(g);
  expect(t.count).toBe(3);
  expect(t.getX(0)).toBeCloseTo(0.6);
  expect(t.getY(0)).toBeCloseTo(0);
  expect(t.getZ(0)).toBeCloseTo(0.8);
  const n = g.getAttribute('normal');
  for (let i = 0; i < t.count; i++) {
    const direction = new Vector3(t.getX(i), t.getY(i), t.getZ(i));
    expect(direction.length()).toBeCloseTo(1);
    expect(direction.dot(new Vector3(n.getX(i), n.getY(i), n.getZ(i)))).toBeCloseTo(0);
    expect(t.getW(i)).toBe(1);
  }
  expect(groomTangents(g).array).toEqual(t.array);
  expect(g.getAttribute('tangent')).toBeUndefined();
  g.dispose();
});

test('rejects invalid authored input rather than emitting nonfinite GPU data', () => {
  const g = geometry();
  g.getAttribute('uv1').setX(0, NaN);
  expect(() => groomTangents(g)).toThrow('Invalid authored groom');
  g.dispose();
});
