import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT, GOLDEN_HOUR } from '../src/rendering/light';
import { createSky, createSkyForPurpose } from '../src/rendering/sky';
import { createNodeSky } from '../src/rendering/webgpu-lighting';

for (const light of [DAYLIGHT, GOLDEN_HOUR, AURORA]) {
  test(`${light.name}: direct disc belongs to the displayed sky, not the environment bake`, () => {
    const display = createSky(3, light);
    const undithered = createSky(3, light, false);
    const environment = createSkyForPurpose(3, light, 'environment');
    const nodeEnvironment = createNodeSky(3, light, false);
    try {
      expect(display.material.defines.SKY_DIRECT_DISC).toBe('');
      expect(undithered.material.defines.SKY_DIRECT_DISC).toBe('');
      expect(display.material.defines.SKY_DISPLAY_DITHER).toBe('');
      expect(undithered.material.defines.SKY_DISPLAY_DITHER).toBeUndefined();
      expect(environment.material.defines.SKY_DIRECT_DISC).toBeUndefined();
      expect(environment.material.defines.SKY_DISPLAY_DITHER).toBeUndefined();
      expect(display.material.toneMapped).toBe(true);
      expect(environment.material.toneMapped).toBe(false);
      expect(nodeEnvironment.material.toneMapped).toBe(false);
      // The guard covers the actual disc contribution, not the broad glow.
      expect(environment.material.fragmentShader).toMatch(/#ifdef SKY_DIRECT_DISC\s+color \+= transmission \* vec3\([^)]+\) \* smoothstep[^;]+;\s+#endif/);
      // Broad atmospheric scattering must remain outside the direct-disc guard.
      const sharedRadiance = environment.material.fragmentShader.split('void main()')[0];
      expect(sharedRadiance).toMatch(/c\s*=\s*c\s*\*\s*response\.x\s*\+\s*vec3\([^)]+\)\s*\*\s*response\.y\s*;/);
      expect(sharedRadiance).not.toContain('SKY_DIRECT_DISC');
      expect(environment.material.fragmentShader).toBe(display.material.fragmentShader);
      expect(environment.material.defines.CLOUD_DETAIL).toBe(display.material.defines.CLOUD_DETAIL);
      expect(environment.material.defines.AURORA_LIGHT).toBe(display.material.defines.AURORA_LIGHT);
    } finally {
      for (const sky of [display, undithered, environment, nodeEnvironment]) {
        sky.geometry.dispose();
        sky.material.dispose();
      }
    }
  });
}
