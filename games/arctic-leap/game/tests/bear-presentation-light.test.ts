import { describe, expect, test } from 'vitest';
import { BEAR_REVIEW_LIGHTS, bearReviewBounce, bearReviewLight } from '../src/rendering/bear-presentation-light';
import { AURORA, DAYLIGHT, GOLDEN_HOUR } from '../src/rendering/light';

describe('PB-10 character review profiles', () => {
  test('holds exposure fixed, preserves existing artistic inputs and does not mutate scene lights', () => {
    for (const name of BEAR_REVIEW_LIGHTS) {
      const light = bearReviewLight(name);
      expect(light.exposure).toBe(DAYLIGHT.exposure);
      expect(light.sun.direction.length()).toBeCloseTo(1);
      expect(light.sun.intensity).toBeGreaterThanOrEqual(0);
    }
    expect(bearReviewLight('golden-hour').sun.color.equals(GOLDEN_HOUR.sun.color)).toBe(true);
    expect(bearReviewLight('polar-night').night).toBe(AURORA.night);
    expect(AURORA.exposure).not.toBe(bearReviewLight('polar-night').exposure);
    const copy = bearReviewLight('daylight');
    copy.sun.color.setRGB(0, 0, 0);
    expect(DAYLIGHT.sun.color.r).toBe(1);
  });
  test('neutral is achromatic, overcast reduces direct light and retains sky illumination', () => {
    const neutral = bearReviewLight('neutral'), overcast = bearReviewLight('overcast');
    for (const c of [neutral.sun.color, overcast.sun.color]) expect(c.r).toBe(c.g);
    for (const sky of [neutral.sky, overcast.sky]) {
      for (const v of [sky.horizon, sky.middle, sky.zenith, sky.cloud]) expect(v[0]).toBe(v[2]);
    }
    expect(overcast.sun.intensity).toBeLessThan(neutral.sun.intensity);
    expect(overcast.sky.middle[0]).toBeGreaterThan(neutral.sky.middle[0]);
  });
  test('isolates snow bounce without changing its radiance or night strength', () => {
    const light = bearReviewLight('daylight');
    expect(bearReviewBounce(light).strength).toBe(1);
    expect(bearReviewBounce(light, false).strength).toBe(0);
    expect(bearReviewBounce(light, false).ground.equals(bearReviewBounce(light).ground)).toBe(true);
    expect(bearReviewBounce(bearReviewLight('polar-night')).strength).toBe(AURORA.night!.bounce);
  });
});

test('snow-rich candidate changes only bounded daylight bounce; night and disabled control remain intact', () => {
  const light = bearReviewLight('daylight');
  const baseline = bearReviewBounce(light), candidate = bearReviewBounce(light,true,0.75);
  expect(candidate.strength).toBe(1.5);
  expect(candidate.ground.equals(baseline.ground)).toBe(true);
  expect(bearReviewBounce(light,true,0).strength).toBe(0);
  expect(bearReviewBounce(light,true,1).strength).toBe(2);
  expect(bearReviewBounce(light,false,0.75).strength).toBe(0);
  expect(bearReviewBounce(bearReviewLight('polar-night'),true,0.75).strength).toBe(AURORA.night!.bounce);
  for (const invalid of [-0.01,1.01,NaN,Infinity]) expect(()=>bearReviewBounce(light,true,invalid)).toThrow('coverage');
});

 test('gameplay-night exposure changes only the authored night exposure, not the fixed review', () => {
  const fixed = bearReviewLight('polar-night');
  const gameplay = bearReviewLight('polar-night', 'gameplay-night');
  expect(gameplay.exposure).toBe(AURORA.exposure);
  expect(gameplay).toEqual({ ...fixed, exposure: AURORA.exposure });
  expect(bearReviewLight('polar-night')).toEqual(fixed);
  for (const profile of BEAR_REVIEW_LIGHTS.filter(p => p !== 'polar-night')) {
    expect(() => bearReviewLight(profile, 'gameplay-night')).toThrow('polar-night');
  }
});
