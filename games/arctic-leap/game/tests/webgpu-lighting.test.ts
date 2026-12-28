import { expect, test } from 'vitest';
import { DAYLIGHT } from '../src/rendering/light';
import { QUALITY } from '../src/rendering/quality';
import { createDaylightSun, createNodeSky } from '../src/rendering/webgpu-lighting';

test('node sky is cosmetic and uses a depth-independent node material', () => {
  const sky = createNodeSky(QUALITY.medium.cloudDetail);
  try {
    expect(sky.material.colorNode).toBeTruthy();
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.depthTest).toBe(false);
    expect(sky.material.fog).toBe(false);
    expect(sky.castShadow).toBe(false);
    expect(sky.renderOrder).toBeLessThan(0);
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
