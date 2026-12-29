import { expect, test } from 'vitest';
import { float, vec2 } from 'three/tsl';
import { oceanSurfaceHeightNode } from '../src/rendering/ocean-surface-node';
import { createOceanWaveMaterial } from '../src/rendering/ocean-wave-material';
import { iceTransmissionAt, refractedWaterRay, submergedIcePath, submergedIceEdgeMask, WATER_IOR } from '../src/rendering/ocean-optics';
import type { FoamSurfaceNode } from '../src/rendering/effects/foam-node';

test('shared height node conforms to the foam vertex contract', () => {
  const surface: FoamSurfaceNode = oceanSurfaceHeightNode;
  expect(surface(vec2(1, 2), float(3), vec2(0, 0))).toBeTruthy();
});

test('refraction obeys Snell law for a flat air-water interface', () => {
  for (const degrees of [0, 15, 30, 60, 85]) {
    const angle = degrees * Math.PI / 180;
    const ray = refractedWaterRay([Math.sin(angle), Math.cos(angle), 0], [0, 1, 0]);
    expect(Math.hypot(...ray)).toBeCloseTo(1, 12);
    expect(ray[0]).toBeCloseTo(-Math.sin(angle) / WATER_IOR, 12);
    expect(ray[1]).toBeLessThan(0);
  }
});

test('water absorption is depth dependent, bounded and preferentially removes red light', () => {
  expect(iceTransmissionAt(0)).toEqual([1, 1, 1]);
  expect(iceTransmissionAt(-1)).toEqual([1, 1, 1]);
  const shallow = iceTransmissionAt(0.5), deep = iceTransmissionAt(4);
  expect(deep[0]).toBeLessThan(deep[1]!);
  expect(deep[1]).toBeLessThan(deep[2]!);
  deep.forEach((v, i) => expect(v).toBeLessThan(shallow[i]!));
});

test('opt-in section rejects invalid input and supports deterministic reset', () => {
  const base = createOceanWaveMaterial('low'), optical = createOceanWaveMaterial('low', undefined, { submergedIce: true });
  const ice = { x: 0, z: 0, radiusX: 2, radiusZ: 3, yaw: 0.8, depth: 0.4, strength: 1 };
  try {
    expect(() => base.setSubmergedIce(ice)).toThrow();
    expect(() => optical.setSubmergedIce({ ...ice, depth: -1 })).toThrow();
    expect(() => optical.setSubmergedIce({ ...ice, radiusX: 0 })).toThrow();
    expect(() => optical.setSubmergedIce({ ...ice, x: NaN })).toThrow();
    optical.setSubmergedIce(ice);
    optical.setSubmergedIce({ ...ice, x: 4, yaw: 1.2 });
    optical.setSubmergedIce(null);
  } finally { base.material.dispose(); optical.material.dispose(); }
});

test('submerged ice attenuates incident and outgoing light, not just the camera ray', () => {
  const normal = submergedIcePath(0, 2, -1);
  expect(normal).toEqual({ viewPath: 2, opticalPath: 4, visibility: 1 });
  const oblique = submergedIcePath(0, 2, -0.5);
  expect(oblique).toEqual({ viewPath: 4, opticalPath: 6, visibility: 1 });
  const incidentAndOutgoing = iceTransmissionAt(normal.opticalPath);
  const outgoingOnly = iceTransmissionAt(normal.viewPath);
  incidentAndOutgoing.forEach((v, i) => expect(v).toBeLessThan(outgoingOnly[i]!));
  expect(iceTransmissionAt(oblique.opticalPath)[0]).toBeLessThan(incidentAndOutgoing[0]!);
});

test('emergent, upward and unreachable proxy intersections contribute no ice', () => {
  for (const [y, depth, ray] of [[-0.6, 0.5, -1], [-0.5, 0.5, -1], [0, 1, 0.1],
    [0, 1, 0], [0, 1, -0.05], [0, 12, -0.2]] as const) {
    const result = submergedIcePath(y, depth, ray);
    expect(result.visibility).toBe(0);
    expect(Number.isFinite(result.opticalPath)).toBe(true);
    expect(result.viewPath).toBeLessThanOrEqual(48);
  }
  expect(submergedIcePath(-0.49, 0.5, -1).visibility).toBeGreaterThan(0);
  expect(submergedIcePath(-0.49, 0.5, -1).visibility).toBeLessThan(1);
  expect(submergedIcePath(0, 10, -0.25).visibility).toBeGreaterThan(0);
  expect(submergedIcePath(0, 10, -0.25).visibility).toBeLessThan(1);
});

test('submerged ice edge has a consistent metric feather along unequal axes', () => {
  const mask = submergedIceEdgeMask;
  expect(mask(0, 0, 2, 5, 0)).toBe(1);
  expect(mask(2, 0, 2, 5, 0)).toBeCloseTo(0.5, 12);
  expect(mask(0, 5, 2, 5, 0)).toBeCloseTo(0.5, 12);
  expect(mask(2.04, 0, 2, 5, 0)).toBeCloseTo(mask(0, 5.04, 2, 5, 0), 12);
  expect(mask(1.9, 0, 2, 5, 0)).toBe(1);
  expect(mask(2.1, 0, 2, 5, 0)).toBe(0);
});

test('screen footprint widens the edge smoothly without unbounded coverage', () => {
  const mask = submergedIceEdgeMask;
  const sharp = mask(2.1, 0, 2, 5, 0);
  const filtered = mask(2.1, 0, 2, 5, 0.2);
  expect(filtered).toBeGreaterThan(sharp);
  expect(filtered).toBeLessThan(0.5);
  expect(mask(1.9, 0, 2, 5, 0.2)).toBeCloseTo(1 - filtered, 12);
  expect(mask(2, 0, 2, 5, 0.2)).toBeCloseTo(0.5, 12);
  expect(mask(2.6, 0, 2, 5, 100)).toBe(0);
  expect(mask(1.4, 0, 2, 5, 100)).toBe(1);
  let previous = 1;
  for (let i = 0; i <= 100; i++) {
    const coverage = mask(1.4 + i * 0.012, 0, 2, 5, 0.2);
    expect(coverage).toBeLessThanOrEqual(previous);
    expect(coverage).toBeGreaterThanOrEqual(0);
    previous = coverage;
  }
});
