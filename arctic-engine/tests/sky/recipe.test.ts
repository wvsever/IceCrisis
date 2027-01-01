import { expect, test } from 'vitest';
import { fromRecipe, type LightRecipe } from '../../sky/recipe.ts';
import { blend, stormy, under, type Rgb } from '../../sky/state.ts';
import { DAY, GOLDEN, NIGHT } from '../../sky/states.ts';

const CLEAR: LightRecipe = {
  sun: { azimuthDegrees: 155, elevationDegrees: 28, color: [1, 0.94, 0.86], illuminanceLux: 82000 },
  sky: { model: 'clear', zenith: [950, 2500, 6400], horizon: [7400, 9600, 11600], sunward: [12500, 12400, 11600], glow: 0.1, cloudCover: 0.22, cloudLuminance: 9000 }, haze: { extinctionPerMetre: 0.00004 }, exposureEv100: 13.7,
};
const LOW: LightRecipe = {
  sun: { azimuthDegrees: 318, elevationDegrees: 9, color: [1, 0.63, 0.34], illuminanceLux: 26000 },
  sky: { model: 'golden', zenith: [430, 820, 1750], horizon: [1650, 1800, 2250], sunward: [7800, 3900, 1650], glow: 0.16, cloudCover: 0.35, cloudLuminance: 2400 }, haze: { extinctionPerMetre: 0.000032 }, exposureEv100: 11.7,
};
const GREY: LightRecipe = {
  sun: { azimuthDegrees: 215, elevationDegrees: 32, color: [1, 0.98, 0.95], illuminanceLux: 12000 },
  sky: { model: 'overcast', zenith: [6785, 7130, 7475], horizon: [2835, 3060, 3330], sunward: [3700, 3900, 4100], glow: 0.02, cloudCover: 0.7, cloudLuminance: 4300 }, haze: { extinctionPerMetre: 0.00004 }, exposureEv100: 12.4,
};
const near = (a: Rgb, b: Rgb, times: number) => a.forEach((v, n) => { expect(v / b[n]!).toBeGreaterThan(1 / times); expect(v / b[n]!).toBeLessThan(times); });
const numbers = (o: unknown): number[] => (typeof o === 'number' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(numbers) : []);

test('a clear day from a recipe is about as bright as the day of the engine', () => {
  const l = fromRecipe(CLEAR); near(l.top, DAY.top, 1.1); near(l.horizon, DAY.horizon, 1.15); near(l.high, DAY.high, 1.6); near(l.dim, DAY.dim, 1.6); near(l.lit, DAY.lit, 1.6);
  expect(l.strength / DAY.strength).toBeCloseTo(0.95, 1); expect(l.closed).toBe(0); expect(l.sees).toBeCloseTo(75_000, 0);
});
test('the sun stands where the recipe says, clockwise from -z', () => {
  const { sun } = fromRecipe(CLEAR); expect(sun.length()).toBeCloseTo(1, 9); expect(Math.asin(sun.y) * 180 / Math.PI).toBeCloseTo(28, 6); expect(sun.x).toBeGreaterThan(0); expect(sun.z).toBeGreaterThan(0);
});
test('a low sun gives warm light and a glow on its side only', () => {
  const l = fromRecipe(LOW); expect(l.colour[0] / l.colour[2]).toBeGreaterThan(2); expect(l.glow[0]).toBeGreaterThan(l.glow[1]); expect(l.glow[2]).toBe(0); near(l.cover, GOLDEN.cover, 1.7);
});
test('an overcast sky closes and softens the shadows', () => { const l = fromRecipe(GREY); expect(l.closed).toBe(0.7); expect(l.shade).toBeLessThan(0.7); expect(l.strength).toBeLessThan(DAY.strength / 2); });
test('it blends with other states, also in a storm', () => {
  for (const r of [CLEAR, LOW, GREY]) for (const k of [0, 0.3, 0.5, 1]) for (const v of numbers(under(blend(fromRecipe(r), NIGHT, k), stormy(0.6)))) expect(Number.isFinite(v)).toBe(true);
});
