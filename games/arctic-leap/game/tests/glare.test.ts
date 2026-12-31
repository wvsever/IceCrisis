import { expect, test } from 'vitest';
import { RenderTarget } from 'three/webgpu';
import { Glare, glareKnee, glareSizes } from '../src/rendering/glare';
import { AURORA, DAYLIGHT, snowLight } from '../src/rendering/light';
import { horizonNode, skyShade, whiteUnder } from '../src/rendering/horizon-node';
import { GOLDEN_HOUR, OVERCAST } from '../src/rendering/light';
import { vec3 } from 'three/tsl';

test('the steps of the glare halve from a quarter of the picture and never vanish', () => {
  expect(glareSizes(1920, 1080)).toEqual([[480, 270], [240, 135], [120, 68], [60, 34], [30, 17]]);
  expect(glareSizes(1, 1).every(([w, h]) => w === 1 && h === 1)).toBe(true);
});

test('sunlit snow hardly glares by day, and the night begins earlier', () => {
  const [least, whole] = glareKnee(DAYLIGHT.exposure), night = glareKnee(AURORA.exposure);
  expect(least).toBeLessThan(whole);
  // What level snow sends up is a little less than what falls on it.
  expect(snowLight(DAYLIGHT).g * DAYLIGHT.exposure / Math.PI).toBeLessThan(least);
  expect(night[0]).toBeLessThan(least);
  expect(night[1]).toBeLessThan(whole);
});

test('the glare owns its targets, follows the scene and lets go of everything', () => {
  const scene = new RenderTarget(800, 400), glare = new Glare(scene);
  glare.resize();
  expect(glare.textures.map((t) => Object.values(t.image as object).slice(0, 2))).toEqual([[200, 100], [100, 50], [50, 25], [25, 13], [13, 6], [200, 100], [100, 50], [50, 25], [25, 13]]);
  let gone = 0;
  for (const texture of glare.textures) (texture as { renderTarget?: RenderTarget }).renderTarget!.addEventListener('dispose', () => { gone++; });
  glare.dispose();
  expect(gone).toBe(9);
  scene.dispose();
});

test('shade and white ice take the colour of their light, and daylight stays as it was', () => {
  expect(skyShade(DAYLIGHT)).toEqual([0.24, 0.38, 0.58]);
  whiteUnder(DAYLIGHT, 0.7, 0.8, 0.9).forEach((v, i) => expect(v).toBeCloseTo([0.7, 0.8, 0.9][i]!, 12));
  const blue = ([r, , b]: readonly number[]) => b! / r!;
  expect(blue(skyShade(OVERCAST))).toBeLessThan(blue(skyShade(DAYLIGHT)) * 0.7);
  expect(blue(whiteUnder(GOLDEN_HOUR, 1, 1, 1))).toBeLessThan(0.9);
  expect(horizonNode(vec3(1, 0, 0), AURORA)).toBeTruthy();
});
