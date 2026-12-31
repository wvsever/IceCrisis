import { DAYLIGHT, nightFill, type LightProfile, type Radiance } from './light';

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

/** What falls on level ground: of the sun, and of a sky that is mostly its upper half. */
function fallen({ sun, sky }: LightProfile) {
  const { r, g, b } = sun.color, up = sun.intensity * Math.max(0, sun.direction.y);
  return { sun: [r * up, g * up, b * up] as const,
    sky: [0, 1, 2].map((i) => Math.PI * (0.15 * sky.horizon[i]! + 0.45 * sky.middle[i]! + 0.40 * sky.zenith[i]!)) as unknown as Radiance };
}

/** Light of one time of day on the water, for WebGPU. The palette above was chosen by daylight; it follows what sun and sky send down. */
export interface WaterLight {
  /** Share of the daylight colours that is left for light that comes back out of the water. */
  readonly body: Radiance;
  /** Radiance of thick white foam. Bubbles stand up from the water, so a low sun still reaches them and colours them. */
  readonly foam: Radiance;
  /** How much of the light has a direction, against daylight: under a closed sky no side of a wave is the sunny one. */
  readonly direct: number;
  /** Strength of the sun on the waves, against daylight. */
  readonly sun: number;
}

/** Foam throws back this share of its light, and meets this much of a sun that stands at the horizon. */
const FOAM_ALBEDO = 0.80, UPRIGHT = 0.30;
/** The eye gets used to less light, so the water loses a little less of its colour than of its light. */
const USED = 0.8;

export function waterLight(light: LightProfile): WaterLight {
  const now = fallen(light), day = fallen(DAYLIGHT), each = (f: (i: number) => number) => [f(0), f(1), f(2)] as const;
  const share = (l: typeof now) => l.sun[1] / (l.sun[1] + l.sky[1]);
  const { sun, night } = light, up = Math.max(0, sun.direction.y), colour = [sun.color.r, sun.color.g, sun.color.b] as const;
  // The night was graded by eye with a longer exposure; its share of the day stays the one that everything else on the water uses.
  if (night) {
    const fill = nightFill(light);
    return { body: fill, foam: each((i) => OCEAN.froth[i]! * 0.8 * fill[i]!), direct: 1, sun: 1 };
  }
  // Grey light alone makes foam look pink beside the blue water, whose light also comes up through its bubbles.
  const below = light.greyAir ? [0.90, 1, 1.05] : [1, 1, 1];
  return {
    body: each((i) => ((now.sun[i]! + now.sky[i]!) / (day.sun[i]! + day.sky[i]!)) ** USED),
    foam: each((i) => (FOAM_ALBEDO / Math.PI) * (colour[i]! * sun.intensity * (up + (1 - up) * UPRIGHT) + now.sky[i]!) * below[i]!),
    direct: share(now) / share(day), sun: sun.intensity / DAYLIGHT.sun.intensity,
  };
}
