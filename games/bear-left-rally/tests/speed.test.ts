import { expect, it } from 'vitest';
import { middle, Speed } from '../src/speed.ts';
it('tells how fast pictures come, and what the snow takes', async () => {
  const speed = new Speed(); expect(speed.any).toBe(false); for (let n = 0; n < 200; n++) speed.picture(n * 20, true, null); expect(speed.any).toBe(true); speed.picture(9999, false, null);
  speed.places = [{ s: 208.4, whole: 9.5, bare: 3.25 }]; const words = speed.words({ gpu: 'A card', backend: 'webgpu', width: 1920, height: 1080, level: 1, light: 'night', land: false });
  expect(words).toContain('A card (webgpu)'); expect(words).toContain('1 step below'); expect(words).toContain('half within 20.0 ms'); expect(words).toContain('the snow takes 6.3 ms'); expect(middle([9, 1, 5])).toBe(5);
});
