import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT, GOLDEN_HOUR, snowLight } from '../src/rendering/light';

test('snow throws up the light that falls on it: much by day, little and warm under a low sun', () => {
  const day = snowLight(DAYLIGHT), evening = snowLight(GOLDEN_HOUR);
  expect(day.r).toBeGreaterThan(2 * evening.r);
  // Never more than the sun and the sky send down.
  const { sun, sky } = DAYLIGHT;
  for (const [i, key] of (['r', 'g', 'b'] as const).entries()) expect(day[key]).toBeLessThan(sun.color[key] * sun.intensity * sun.direction.y + sky.middle[i]!);
  expect(evening.r / evening.b).toBeGreaterThan(day.r / day.b);
});

test('the night keeps the light that was chosen for it', () => {
  expect(snowLight(AURORA).toArray()).toEqual([0.70, 0.73, 0.77]);
});
