import type { Radiance } from './light';

/** Colours of the water by daylight, in linear radiance. Both renderers mix them by the same recipe, so they are kept here
 * once; this module must import neither. At night a share of them is left: `dimmed` and `underSky` of light.ts. */
export const OCEAN = {
  /** Light scattered back out of deep water, and what crests and the water beside ice add to it. */
  deep: [0.006, 0.040, 0.076], crest: [0.008, 0.050, 0.070], shore: [0.020, 0.150, 0.165],
  /** The line where the water meets the ice, and water full of bubbles around a swimming bear. */
  slush: [0.20, 0.42, 0.50], churned: [0.030, 0.150, 0.190],
  /** Thin and thick foam. */
  foam: [0.42, 0.66, 0.78], froth: [1.02, 1.18, 1.28],
} as const satisfies Record<string, Radiance>;
/** Strength of the sun on the waves. */
export const GLITTER = 0.9;
/** Metres from the camera between which the path of the moon on the water grows to its full strength. */
export const MOON_PATH = [9, 26] as const;
