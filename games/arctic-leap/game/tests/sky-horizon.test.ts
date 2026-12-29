import { expect, test } from 'vitest';
import { clearSkyRadiance, horizonRadiance, HORIZON_RISE, skyGlsl } from '../src/rendering/sky';
import { DAYLIGHT } from '../src/rendering/light';

const SKY_GLSL = skyGlsl(DAYLIGHT), SUN_DIRECTION = DAYLIGHT.sun.direction;

test('directional horizon radiance matches the clear sky at the reference ray', () => {
  const length = Math.hypot(1, HORIZON_RISE);
  for (let i = 0; i <= 360; i++) {
    const heading = i * Math.PI / 180;
    const x = Math.sin(heading) / length, y = HORIZON_RISE / length, z = Math.cos(heading) / length;
    const mu = x * SUN_DIRECTION.x + y * SUN_DIRECTION.y + z * SUN_DIRECTION.z;
    const a = 1 - Math.exp(-y * 8), b = 1 - Math.exp(-y * 1.5);
    const hg = (g: number) => ((1 - g) ** 2 / (1 + g * g - 2 * g * mu)) ** 1.5;
    const glow = 0.22 * hg(0.45) * Math.exp(-y * 4) + 0.35 * hg(0.88);
    const molecular = 0.92 + 0.04 * (1 + mu * mu);
    const expected = [0.50, 0.70, 0.86].map((c, channel) =>
      ((c * (1 - a) + [0.17, 0.41, 0.76][channel]! * a) * (1 - b) +
      [0.075, 0.20, 0.46][channel]! * b) * molecular + [1, 0.88, 0.70][channel]! * glow);
    const actual = horizonRadiance(heading);
    actual.forEach((v, channel) => {
      expect(v).toBeCloseTo(expected[channel]!, 8);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1.4); // panorama texture's existing linear range
    });
  }
  expect(SKY_GLSL).toContain('smoothstep(0.012, 0.035, h)');
  expect(SKY_GLSL).toContain('vec3(0.50000, 0.70000, 0.86000)');
});

test('the horizon is continuous around the azimuth seam and warmer towards the sun', () => {
  const a = horizonRadiance(0), b = horizonRadiance(2 * Math.PI);
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 10));
  const sunward = Math.atan2(SUN_DIRECTION.x, SUN_DIRECTION.z);
  const sun = horizonRadiance(sunward), away = horizonRadiance(sunward + Math.PI);
  expect(sun[0]).toBeGreaterThan(away[0]);
  expect(sun[0] - away[0]).toBeGreaterThan(sun[2] - away[2]);
  expect(clearSkyRadiance(0, 1, 0)[0]).toBeLessThan(away[0]);
});
