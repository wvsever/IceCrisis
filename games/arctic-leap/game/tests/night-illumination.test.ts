import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { AURORA } from '../src/rendering/light';
import { auroraGlow } from '../src/rendering/aurora';
import { NightIllumination } from '../src/rendering/night-illumination';
import { atmosphereTime } from '../src/rendering/atmosphere-time';

test('global night fill stays steady while the aurora follows game time', () => {
  const night = AURORA.night!, lighting = new NightIllumination(night), camera = new PerspectiveCamera();
  const scene = new Scene();
  scene.add(lighting.group);
  try {
    lighting.update(42, camera);
    expect(lighting.glow.intensity).toBeCloseTo(night.glow.intensity * auroraGlow(42), 12);
    expect(lighting.behind.intensity).toBe(night.behind);
    expect(lighting.behind.castShadow).toBe(false);
    expect(lighting.behind.target.parent).toBe(lighting.group);
    lighting.update(atmosphereTime(99, true), camera);
    expect(lighting.glow.intensity).toBeCloseTo(night.glow.intensity * auroraGlow(0), 12);
    expect(lighting.behind.intensity).toBe(night.behind);
  } finally { lighting.dispose(); }
  expect(scene.children).toHaveLength(0);
  expect(lighting.group.children).toHaveLength(0);
  lighting.dispose();
});

test('night fill tracks camera heading rather than position, even with a vertical view', () => {
  const lighting = new NightIllumination(AURORA.night!), camera = new PerspectiveCamera();
  try {
    camera.lookAt(1, 0, 0);
    lighting.update(0, camera);
    expect(lighting.behind.position.distanceTo(new Vector3(-1, 0.35, 0))).toBeLessThan(1e-10);
    camera.position.set(13, 7, -22);
    lighting.update(20, camera);
    expect(lighting.behind.position.distanceTo(new Vector3(-1, 0.35, 0))).toBeLessThan(1e-10);
    camera.lookAt(13, 20, -22);
    lighting.update(20, camera);
    expect(lighting.behind.position.distanceTo(new Vector3(0, 0.35, 1))).toBeLessThan(1e-10);
  } finally { lighting.dispose(); }
});
