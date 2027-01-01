/** Times of day that games can use as they are, change, or blend. Weather comes on top: see `under` in state.ts. */
import { Color, Vector3 } from 'three';
import type { Veil } from './aurora.ts';
import type { LightState, Rgb } from './state.ts';

const of = (hex: number) => new Color(hex).toArray() as unknown as Rgb;
/** The low sun that stands there all day. */
export const DAY: LightState = {
  sun: new Vector3(-0.55, 0.42, -0.5).normalize(), colour: of(0xffe3c0), strength: 4.3, shade: 1, horizon: [0.38, 0.5, 0.64], glow: [0.56, 0.32, 0.1], high: [0.17, 0.335, 0.56], top: [0.05, 0.135, 0.31],
  shine: [0.19, 0.144, 0.096], glare: [1, 0.86, 0.68], dim: [0.25, 0.32, 0.43], lit: [1.06, 0.94, 0.82], below: [0.42, 0.44, 0.48], ambient: 1.15, fill: 0.4, exposure: 0.95, air: [1, 1, 1], through: 1,
  mirrorSun: [1.3, 1.05, 0.72], mirrorSky: [0.78, 0.95, 1.2],
  sees: 1500, closed: 0, disc: 0, fine: 1, grey: [0.409, 0.527, 0.655], greyGlow: [1.5, 1.8, 1.9], cover: [0.43, 0.505, 0.58],
  night: { much: 0, rose: [0, 0, 0], belt: [0, 0, 0], shade: [0.03, 0.037, 0.075], stars: 0, aurora: 0 },
};
/** The sun a hand above the ice: long shadows, warm light on everything that faces it and blue in the shade. */
export const GOLDEN: LightState = {
  ...DAY, sun: new Vector3(-0.72, 0.15, -0.6).normalize(), colour: [1, 0.63, 0.34], strength: 3.27, horizon: [0.3, 0.32, 0.42], glow: [1, 0.44, 0.1], high: [0.135, 0.21, 0.38], top: [0.04, 0.085, 0.21],
  shine: [0.3, 0.14, 0.05], glare: [1, 0.66, 0.34], dim: [0.2, 0.19, 0.26], lit: [1.15, 0.6, 0.33], below: [0.27, 0.26, 0.32], ambient: 1.15, fill: 0.26, exposure: 1.05, air: [0.96, 0.87, 0.82], through: 0.8,
  mirrorSun: [1.2, 0.62, 0.26], mirrorSky: [0.46, 0.5, 0.68], grey: [0.32, 0.33, 0.39], greyGlow: [1.1, 0.7, 0.4], cover: [0.31, 0.31, 0.37],
};
/** The sun stands on the ice, and the night comes up behind it. */
export const DUSK: LightState = {
  ...DAY, sun: new Vector3(0.93, 0.07, -0.36).normalize(), colour: of(0xff8a48), strength: 1.75, horizon: [0.075, 0.078, 0.135], glow: [0.72, 0.215, 0.036], high: [0.03, 0.039, 0.09], top: [0.006, 0.011, 0.034],
  shine: [0.19, 0.06, 0.018], glare: [1, 0.5, 0.2], dim: [0.04, 0.042, 0.075], lit: [0.44, 0.185, 0.13], below: [0.06, 0.066, 0.11], ambient: 1.35, fill: 0.06, exposure: 1.12, air: [0.4, 0.42, 0.54], through: 0.3,
  mirrorSun: [0.5, 0.21, 0.09], mirrorSky: [0.12, 0.135, 0.235], grey: [0.075, 0.08, 0.12], greyGlow: [0.4, 0.16, 0.06], cover: [0.07, 0.075, 0.115],
  night: { much: 1, rose: [0.07, 0.026, 0.034], belt: [0.062, 0.03, 0.043], shade: [0.03, 0.037, 0.075], stars: 1, aurora: 1 },
};
/** The moon instead of the sun, stars and northern lights. Bright enough to see where the ice ends. */
export const NIGHT: LightState = {
  ...DUSK, sun: new Vector3(0.6, 0.42, 0.68).normalize(), colour: [0.62, 0.78, 1], strength: 0.62, horizon: [0.03, 0.046, 0.078], glow: [0.012, 0.018, 0.026], high: [0.012, 0.021, 0.046], top: [0.004, 0.008, 0.023],
  shine: [0.018, 0.024, 0.034], glare: [0.24, 0.27, 0.31], dim: [0.016, 0.022, 0.034], lit: [0.055, 0.068, 0.09], below: [0.03, 0.042, 0.066], fill: 0.035, exposure: 1.7, air: [0.34, 0.4, 0.52], through: 0.2,
  mirrorSun: [0.13, 0.16, 0.2], mirrorSky: [0.045, 0.06, 0.1], grey: [0.03, 0.041, 0.062], greyGlow: [0.03, 0.036, 0.045], cover: [0.036, 0.047, 0.068],
  night: { much: 1, rose: [0, 0, 0], belt: [0, 0, 0], shade: [0.014, 0.022, 0.044], stars: 1.4, aurora: 1 },
};
/** Colours of the northern lights: green, with a violet hem and red tops. */
export const AURORA: Veil = { body: [0.2, 1, 0.42], hem: [1.1, 0.25, 0.75], crown: [0.42, 0.1, 0.5], strength: 3.2 };
