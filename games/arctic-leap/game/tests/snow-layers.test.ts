import { expect, test } from 'vitest';
import { reliefTexture, SNOW_LAYERS, snowPatterns } from '../src/rendering/snow-pattern';

const { drift, cuts, soft, across } = SNOW_LAYERS;

test('a snow layer is hard at the foot and soft on top, in steps from low to high', () => {
  expect([...cuts].sort((a, b) => a - b)).toEqual([...cuts]);
  expect(soft.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 6);
});

test('the wind leaves hard and soft snow on every floe', () => {
  const relief = reliefTexture(), { data, width } = relief.image, at = (v: number) => ((Math.floor(v * width) % width) + width) % width;
  for (const seed of [1, 7, 42]) for (const { place } of snowPatterns(seed, 10)) {
    const height = (x: number, z: number, sx: number, sz: number) =>
      data![4 * (at((x * place.z + z * place.w) * sz + place.y) * width + at((x * place.w - z * place.z) * sx + place.x)) + 2]! / 255;
    let softShare = 0;
    const count = 1500;
    for (let i = 0; i < count; i++) {
      const r = 2.3 * Math.sqrt((i + 0.5) / count), turn = i * 2.39996, x = r * Math.cos(turn), z = r * Math.sin(turn);
      const layer = drift * height(x + 3.7, z + 3.7, across.drift[0], across.drift[1]) + (1 - drift) * height(x, z, across.broad[0], across.broad[1]);
      softShare += cuts.reduce((sum, cut, k) => sum + (layer > cut ? soft[k]! : 0), 0) / count;
    }
    expect(softShare).toBeGreaterThan(0.15);
    expect(softShare).toBeLessThan(0.85);
  }
  relief.dispose();
});
