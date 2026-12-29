import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT } from '../src/rendering/light';
import { createSky, skyGlsl } from '../src/rendering/sky';
import { QUALITY } from '../src/rendering/quality';

test('broad cloud radiance preserves the shared water interface and exposes transmission', () => {
  for (const light of [DAYLIGHT, AURORA]) {
    const source = skyGlsl(light);
    expect(source).toContain('vec3 skyColor(vec3 d, out float transmission)');
    expect(source).toContain('transmission = 1.0 - opacity');
    expect(source).toContain('return skyColor(d, transmission)');
  }
});

test('celestial sources are behind both cloud layers at every quality', () => {
  for (const quality of Object.values(QUALITY)) {
    for (const light of [DAYLIGHT, AURORA]) {
      const sky = createSky(quality.cloudDetail, light);
      try {
        const source = sky.material.fragmentShader;
        const occlusion = source.indexOf('transmission *= 1.0 - cirrusOpacity');
        const disc = source.indexOf('color += transmission * vec3(', occlusion);
        expect(occlusion).toBeGreaterThan(0);
        expect(disc).toBeGreaterThan(occlusion);
        if (light.night) {
          expect(source.indexOf('color += transmission * aurora(d, auroraJitter)')).toBeGreaterThan(occlusion);
          expect(source).toContain('transmission * vec3(0.86, 0.93, 1.0) * stars(d)');
          expect(source).toContain('skyNoise(d.xz * 16.0 + d.y * 11.0)');
          expect(source).not.toContain('aurora(d, 0.5 + 0.9 * (skyHash(gl_FragCoord.xy)');
        }
      } finally {
        sky.geometry.dispose();
        sky.material.dispose();
      }
    }
  }
});
