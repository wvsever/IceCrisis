import { SphereGeometry } from 'three';
import { expect, test } from 'vitest';
import { LIGHT_NAMES } from '../src/rendering/light-names';
import { LIGHTS } from '../src/rendering/light';
import { sumOfTimes } from '../src/rendering/node-presentation';
import { colourBelowSky, lowerSkyRadiance, skyAboveWater } from '../src/rendering/webgpu-lighting';

test('the parts of a picture add up, and a part without a time leaves the picture without one', () => {
  expect(sumOfTimes([{ delta: 1.5 }, { delta: 6 }])).toBe(7.5);
  // No mirror image was drawn: its timer had nothing to measure.
  expect(sumOfTimes([{ delta: 0 }, { delta: 6 }])).toBe(6);
  expect(sumOfTimes([null, { delta: 6 }])).toBeUndefined();
  expect(sumOfTimes([{ delta: 6 }, null])).toBeUndefined();
});

test('the sky above the water is the top of the whole sky, down to where it has one colour', () => {
  const part = skyAboveWater().attributes.position!, whole = new SphereGeometry(10, 48, 32).attributes.position!;
  expect(part.count).toBeLessThan(whole.count);
  expect(Array.from(part.array)).toEqual(Array.from(whole.array.slice(0, part.array.length)));
  // The shader of the sky has nothing but the colour below it from -0.04. The straight edges between the lowest points stay under that.
  let lowest = 1;
  for (let i = 0; i < part.count; i++) lowest = Math.min(lowest, part.getY(i) / 10);
  expect(lowest).toBeLessThan(-0.04);
});

test('a picture starts with the colour that the sky has below the horizon', () => {
  for (const name of LIGHT_NAMES) {
    const { r, g, b } = colourBelowSky(LIGHTS[name]);
    [r, g, b].forEach((value, i) => expect(value).toBeCloseTo(lowerSkyRadiance(LIGHTS[name])[i]!, 12));
  }
});
