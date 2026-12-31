/** Dusk, for Icebreaker Passage: the sun stands on the ice ahead of the ship, and the night comes up behind it. */
import { Vector3 } from 'three';
import { aurora } from '../../../../arctic-engine/sky/aurora.ts';
import type { Light } from '../../../../arctic-engine/sky/light.ts';

const sun = new Vector3(0.93, 0.07, -0.36).normalize();
export const DUSK: Light = {
  sun, colour: 0xff8a48, strength: 1.75, horizon: [0.075, 0.078, 0.135], glow: [0.72, 0.215, 0.036], high: [0.03, 0.039, 0.09], top: [0.006, 0.011, 0.034],
  shine: [0.19, 0.06, 0.018], glare: [1, 0.5, 0.2], dim: [0.04, 0.042, 0.075], lit: [0.44, 0.185, 0.13], below: [0.06, 0.066, 0.11], ambient: 1.35, exposure: 1.12, air: [0.4, 0.42, 0.54], through: 0.3,
  mirrorSun: [0.5, 0.21, 0.09], mirrorSky: [0.12, 0.135, 0.235],
  night: {
    rose: [0.07, 0.026, 0.034], belt: [0.062, 0.03, 0.043], shade: [0.03, 0.037, 0.075], stars: 1,
    veil: (renderer) => aurora(renderer, sun, { body: [0.2, 1, 0.42], hem: [1.1, 0.25, 0.75], crown: [0.42, 0.1, 0.5], strength: 3.2 }),
  },
};
