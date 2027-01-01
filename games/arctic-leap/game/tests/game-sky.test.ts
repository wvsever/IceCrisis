import { expect, it } from 'vitest';
import { hasOpenSky, stateOf } from '../src/rendering/game-sky';
import { AURORA, DAYLIGHT, GOLDEN_HOUR, OVERCAST, VPT_NEUTRAL } from '../src/rendering/light';

it('gives the engine the colours and the sun of the light', () => {
  const state = stateOf(GOLDEN_HOUR);
  expect(state.horizon).toEqual(GOLDEN_HOUR.sky.horizon);
  expect(state.sun).toEqual(GOLDEN_HOUR.sun.direction);
  expect(state.night.aurora).toBe(0);
  expect(stateOf(AURORA).night.aurora).toBeGreaterThan(0);
});

it('takes the sky of the engine only where there is open sky', () => {
  expect([DAYLIGHT, GOLDEN_HOUR, AURORA].every(hasOpenSky)).toBe(true);
  expect([OVERCAST, VPT_NEUTRAL].some(hasOpenSky)).toBe(false);
});
