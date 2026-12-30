import { expect, test } from 'vitest';
import { FLOE_MODELS, ICE_EDGE } from '../src/simulation/shapes';
import { createOceanIceEdges, iceEdgeDistanceAt, iceEdgeProfileBytes, iceEdgeRadiusAt, ICE_EDGE_SLOTS } from '../src/rendering/ocean-ice-edge';
import { createOceanWaveMaterial } from '../src/rendering/ocean-wave-material';

test('encoded waterline matches measured profiles and closes the angular seam', () => {
  const bytes = iceEdgeProfileBytes();
  expect(bytes.length).toBe(33 * 5 * 4);
  for (const [row, model] of FLOE_MODELS.entries()) {
    expect(bytes[row * 33 * 4]).toBe(bytes[(row * 33 + 32) * 4]);
    ICE_EDGE[model].forEach((radius, i) => {
      expect(Math.abs(iceEdgeRadiusAt(model, i * Math.PI / 16) - radius)).toBeLessThan(0.008);
    });
    expect(iceEdgeRadiusAt(model, -1e-7)).toBeCloseTo(iceEdgeRadiusAt(model, 2 * Math.PI - 1e-7), 12);
  }
});

test('every measured waterline fits the range that the texture can hold', () => {
  expect(Math.max(...Object.values(ICE_EDGE).flat())).toBeLessThan(4);
});

test('waterline remains locked to translating and rotating visual poses', () => {
  for (const model of FLOE_MODELS) {
    for (const yaw of [0, 0.9, -1.7]) {
      const pose = { model, x: 7, z: -3, yaw, strength: 1 };
      for (let i = 0; i < 32; i++) {
        const angle = i * Math.PI / 16;
        const radius = iceEdgeRadiusAt(model, angle);
        const point = (r: number) => [pose.x + r * Math.cos(angle - yaw), pose.z + r * Math.sin(angle - yaw)] as const;
        expect(iceEdgeDistanceAt(pose, ...point(radius))).toBeCloseTo(0, 10);
        expect(iceEdgeDistanceAt(pose, ...point(radius + 0.3))).toBeCloseTo(0.3, 10);
      }
    }
  }
});

test('quality limits, invalid updates, disabling and disposal are explicit', () => {
  const e = { model: 'ice-floe-a', x: 0, z: 0, yaw: 0, strength: 1 } as const;
  const plain = createOceanWaveMaterial('low');
  try { expect(() => plain.setIceEdges([e])).toThrow(); } finally { plain.material.dispose(); }
  for (const quality of ['low', 'medium', 'high'] as const) {
    const owner = createOceanIceEdges(quality);
    expect(owner.capacity).toBe(ICE_EDGE_SLOTS[quality]);
    owner.setEdges(Array.from({ length: owner.capacity }, () => e));
    expect(() => owner.setEdges(Array.from({ length: owner.capacity + 1 }, () => e))).toThrow();
    expect(() => owner.setEdges([{ ...e, strength: 2 }])).toThrow();
    expect(() => owner.setEdges([{ ...e, yaw: NaN }])).toThrow();
    owner.setEdges([]);
    owner.dispose(); owner.dispose();
    expect(() => owner.setEdges([])).toThrow();
  }
  const enabled = createOceanWaveMaterial('medium', undefined, { iceEdges: true });
  enabled.setIceEdges([e]); enabled.material.dispose();
  expect(() => enabled.setIceEdges([e])).toThrow();
});
