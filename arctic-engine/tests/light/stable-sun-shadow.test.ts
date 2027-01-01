import { DirectionalLight, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { StableSunShadow } from '../../light/stable-sun-shadow.ts';

const sun = () => { const l = new DirectionalLight(); l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38 }); return l; };

test('the map moves in whole points of itself, whichever way the player walks', () => {
  const light = sun(), steady = new StableSunShadow(light, null), to = new Vector3(-0.62, 0.3, 0.6).normalize();
  for (let n = 0; n < 50; n++) { steady.follow({ x: n * 0.137, y: 0, z: n * -0.091 }, to, 90); for (const left of steady.diagnostics().residual) expect(Math.abs(left)).toBeLessThan(1e-6); }
  expect(light.position.clone().sub(light.target.position).normalize().distanceTo(to)).toBeLessThan(1e-9);
});

test('without a filter of its own it leaves the softness that the weather has set', () => {
  const light = sun(); light.shadow.radius = 4.2;
  new StableSunShadow(light, null).follow({ x: 3, y: 0, z: 1 }, new Vector3(0, 1, 0)); expect(light.shadow.radius).toBe(4.2);
});
