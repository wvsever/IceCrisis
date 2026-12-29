import { expect, test } from 'vitest';
import { float } from 'three/tsl';
import { DAYLIGHT } from '../src/rendering/light';
import { QUALITY } from '../src/rendering/quality';
import { cloudOctaves, cloudTransmission, cloudTransmissionNode, createDaylightFog, createDaylightSun, createNodeSky, daylightHazeFactor } from '../src/rendering/webgpu-lighting';

test('node sky is cosmetic and is drawn behind and after the solid objects', () => {
  const sky = createNodeSky(QUALITY.medium.cloudDetail);
  try {
    expect(sky.material.colorNode).toBeTruthy();
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.depthTest).toBe(true);
    expect(sky.material.vertexNode).toBeTruthy();
    expect(sky.material.fog).toBe(false);
    expect(sky.castShadow).toBe(false);
    expect(sky.renderOrder).toBeGreaterThan(0.5); // the bear's hair
    expect(sky.material.toneMapped).toBe(true);
  } finally {
    sky.geometry.dispose();
    sky.material.dispose();
  }
});

test('environment dome is linear and has no display tone mapping', () => {
  const sky = createNodeSky(QUALITY.low.cloudDetail, DAYLIGHT, false);
  try {
    expect(sky.material.colorNode).toBeTruthy();
    expect(sky.material.toneMapped).toBe(false);
  } finally {
    sky.geometry.dispose();
    sky.material.dispose();
  }
});

test('directional source follows the shared profile and quality', () => {
  for (const quality of Object.values(QUALITY)) {
    const sun = createDaylightSun(quality);
    expect(sun.intensity).toBe(DAYLIGHT.sun.intensity);
    expect(sun.color.equals(DAYLIGHT.sun.color)).toBe(true);
    expect(sun.shadow.mapSize.x).toBe(quality.shadowSize);
    expect(sun.shadow.mapSize.y).toBe(quality.shadowSize);
    expect(sun.shadow.normalBias).toBeGreaterThan(0);
    sun.shadow.dispose();
  }
});

test('aerial extinction preserves near-field contrast and progressively obscures distant scenery', () => {
  const values = [0, 10, 40, 100, 430, 860, 2000].map(daylightHazeFactor);
  expect(values[0]).toBe(0);
  expect(values[1]).toBeLessThan(0.01);
  expect(values[2]).toBeLessThan(0.05);
  expect(values[4]).toBeCloseTo(1 - Math.exp(-1), 12);
  expect(values[6]).toBeGreaterThan(0.99);
  values.slice(1).forEach((value, i) => expect(value).toBeGreaterThan(values[i]!));
  expect(daylightHazeFactor(-20)).toBe(0);
  expect(createDaylightFog()).toBeTruthy();
});

test('cloud detail is bounded across quality presets and invalid values', () => {
  expect(cloudOctaves(QUALITY.low.cloudDetail)).toEqual({ cirrus: 3, middle: 1 });
  expect(cloudOctaves(QUALITY.medium.cloudDetail)).toEqual({ cirrus: 5, middle: 3 });
  expect(cloudOctaves(QUALITY.high.cloudDetail)).toEqual({ cirrus: 6, middle: 4 });
  expect(cloudOctaves(1000)).toEqual({ cirrus: 6, middle: 4 });
  for (const value of [-1, 0, NaN, Infinity]) expect(cloudOctaves(value)).toEqual({ cirrus: 0, middle: 0 });
  for (const quality of Object.values(QUALITY)) {
    const sky = createNodeSky(quality.cloudDetail);
    expect(sky.material.colorNode).toBeTruthy();
    sky.geometry.dispose();
    sky.material.dispose();
  }
});

test('cloud transmission is bounded, multiplicative and does not brighten the solar disc', () => {
  expect(cloudTransmission([])).toBe(1);
  expect(cloudTransmission([0, 0, 0])).toBe(1);
  expect(cloudTransmission([0.6, 0.5, 0.25])).toBeCloseTo(0.15, 12);
  expect(cloudTransmission([0.2, 1, 0.3])).toBe(0);
  expect(cloudTransmission([-1, 0, 0])).toBe(1);
  expect(cloudTransmission([2, 0, 0])).toBe(0);
  expect(cloudTransmissionNode(float(0.6), float(0.5), float(0.25))).toBeTruthy();
});
