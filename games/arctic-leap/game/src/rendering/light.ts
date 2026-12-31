import { Color, Vector3 } from 'three';
import type { LightName } from './light-names';

/** Linear radiance, not display colours. */
export type Radiance = readonly [number, number, number];

/** The light of one time of day. Everything that is drawn takes its sun, sky, haze and exposure from the same profile, so they cannot drift apart. */
export interface LightProfile {
  readonly name: string;
  /** `direction` points towards the sun and has length 1; `intensity` is that of the light that casts the shadows. */
  readonly sun: {
    readonly direction: Vector3; readonly color: Color; readonly intensity: number;
    /** Optional shared-node PCF footprint multiplier, not a physical light size. */
    readonly shadowFilterScale?: number;
  };
  readonly sky: {
    readonly horizon: Radiance; readonly middle: Radiance; readonly zenith: Radiance;
    /** Added around the sun. */
    readonly glow: Radiance;
    /** Clouds away from the sun and in front of it. */
    readonly cloud: Radiance; readonly cloudAtSun: Radiance;
    /** The sun itself, and how much brighter than its colour it is. */
    readonly disc: Radiance; readonly discStrength: number;
    /** Cosines of its rim and of the edge where it is at full strength. */
    readonly discEdge?: readonly [number, number];
  };
  /** Distance haze for solid objects; matches the sky just above the horizon. */
  readonly haze: Color;
  /** Only at night. */
  readonly night?: {
    /** Share of the daylight sky that reaches surfaces with their own fixed colours: water, foam, shaded ice. */
    readonly fill: Radiance;
    /** Brightness of the northern lights in the sky. */
    readonly aurora: number;
    /** Green light that they throw on ice, snow and fur. */
    readonly glow: { readonly color: Color; readonly intensity: number };
    /** Steady light from the sky behind the player. Without it the bear and the fish are black against black water. */
    readonly behind: number;
    /** Share of `fill` that the depth of the water gives back. */
    readonly depth: number;
    /** Strength of the moon's path on the water. Around the bear it would hide the bear if it were as strong as further away. */
    readonly path: { readonly near: number; readonly far: number };
    /** How strongly wet fish throw back the light, so that they stand out from the dark water. */
    readonly shimmer: number;
    /** How much brighter the preview of a jump is than by day, now that it lies on grey snow. */
    readonly marks: number;
    /** Brightness of the stars. */
    readonly stars: number;
    /** Share of the daylight that snow throws up at the bear. */
    readonly bounce: number;
  };
  /** How much the sides of the distant land that the sun reaches gain on their picture. */
  readonly sunlitLand?: number;
  /** Share of the daylight that reaches surfaces with their own fixed colours, like `night.fill`, for a day that is darker or of another colour. */
  readonly fill?: Radiance;
  /** Under thick cloud the air in front of the land is grey: the droplets in it scatter all colours alike. */
  readonly greyAir?: boolean;
  /** How bright the picture is. */
  readonly exposure: number;
}

const towards = (elevation: number, azimuth: number) => new Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));

/** Clear polar daylight: a fairly low sun from the right, just behind the bear, so that it is lit from the player's side. */
export const DAYLIGHT: LightProfile = {
  name: 'daylight',
  sun: { direction: towards(0.5, -1.85), color: new Color(1, 0.93, 0.82), intensity: 5.2 },
  sky: {
    horizon: [0.50, 0.70, 0.86], middle: [0.17, 0.41, 0.76], zenith: [0.075, 0.20, 0.46], glow: [1.0, 0.88, 0.70],
    cloud: [0.80, 0.86, 0.91], cloudAtSun: [1.10, 1.03, 0.94], disc: [1.0, 0.92, 0.78], discStrength: 14,
  },
  haze: new Color(0.48, 0.67, 0.83),
  exposure: 2.2,
};

/** Diffuse Arctic daylight beneath a thick cloud deck. The nearly neutral
 * sky supplies the dominant indirect illumination; the weak directional
 * source represents residual daylight rather than a visible solar disc.
 * Provisional artistic radiances, not calibrated photometry. */
export const OVERCAST: LightProfile = {
  name: 'overcast',
  sun: { direction: towards(0.5, -1.85), color: new Color(0.32, 0.35, 0.38), intensity: 1.0, shadowFilterScale: 1.5 },
  sky: {
    horizon: [0.48, 0.53, 0.58], middle: [0.44, 0.49, 0.54], zenith: [0.38, 0.43, 0.48], glow: [0.035, 0.04, 0.045],
    cloud: [0.46, 0.50, 0.54], cloudAtSun: [0.53, 0.57, 0.61], disc: [0, 0, 0], discStrength: 0,
  },
  haze: new Color(0.46, 0.51, 0.56),
  greyAir: true,
  exposure: 2.2,
};

/** Low Arctic sun: strong warm light that rakes over ice and mountainsides, under a cool sky that fills the long shadows.
 * The air is warm only towards the sun, which `glow` adds; away from it the horizon is a dusty violet.
 * These are provisional artistic linear radiances, not calibrated photometry. */
export const GOLDEN_HOUR: LightProfile = {
  name: 'golden-hour',
  sun: { direction: towards(0.14, -1.85), color: new Color(1, 0.64, 0.36), intensity: 6.6 },
  sky: {
    horizon: [0.25, 0.24, 0.30], middle: [0.13, 0.19, 0.32], zenith: [0.048, 0.095, 0.225], glow: [2.3, 1.08, 0.42],
    cloud: [0.36, 0.30, 0.34], cloudAtSun: [1.25, 0.62, 0.30], disc: [1, 0.64, 0.32], discStrength: 14,
  },
  haze: new Color(0.31, 0.26, 0.29),
  sunlitLand: 0.6,
  fill: [0.56, 0.42, 0.43],
  exposure: 2.2,
};

/** Polar night under northern lights. The moon stands ahead to the side, so it draws a rim of light around the bear and a path on the water. */
export const AURORA: LightProfile = {
  name: 'aurora',
  sun: { direction: towards(0.235, -0.95), color: new Color(0.108, 0.137, 0.187), intensity: 5.2 },
  sky: {
    horizon: [0.026, 0.050, 0.074], middle: [0.008, 0.021, 0.044], zenith: [0.003, 0.009, 0.024], glow: [0.050, 0.070, 0.095],
    cloud: [0.022, 0.036, 0.052], cloudAtSun: [0.090, 0.115, 0.145], disc: [1.0, 0.98, 0.92], discStrength: 1, discEdge: [0.99968, 0.99974],
  },
  haze: new Color(0.025, 0.048, 0.070),
  night: { fill: [0.085, 0.115, 0.135], aurora: 0.46, glow: { color: new Color(0.55, 1, 0.82), intensity: 0.06 }, behind: 0.35, depth: 0.4, path: { near: 0.03, far: 0.3 }, shimmer: 0.24, marks: 1.25, stars: 0.9, bounce: 0.22 },
  exposure: 5.5,
};

/** VPT reference illumination: achromatic source and environment, fixed exposure.
 * Still the real Arctic scene, not a calibrated studio or photometric measurement.
 * Never appears in the normal player's light selector. */
export const VPT_NEUTRAL: LightProfile = {
  name: 'vpt-neutral-v1',
  sun: { direction: towards(0.85, -0.75), color: new Color(1, 1, 1), intensity: 2 },
  sky: { horizon: [0.45, 0.45, 0.45], middle: [0.45, 0.45, 0.45], zenith: [0.45, 0.45, 0.45],
    glow: [0, 0, 0], cloud: [0.45, 0.45, 0.45], cloudAtSun: [0.45, 0.45, 0.45], disc: [0, 0, 0], discStrength: 0 },
  haze: new Color(0.45, 0.45, 0.45), exposure: 2.2,
};

export const LIGHTS: Record<LightName, LightProfile> = { daylight: DAYLIGHT, overcast: OVERCAST, 'golden-hour': GOLDEN_HOUR, aurora: AURORA };

/** Share of the daylight sky that is left for colours that a shader chose by daylight: all of it, except at night and under a low sun. */
export const nightFill = ({ night, fill }: LightProfile): Radiance => night?.fill ?? fill ?? [1, 1, 1];

/** Such a colour under this light, for the node materials. `dimmed` is the same for GLSL. */
export const underSky = (light: LightProfile, r: number, g: number, b: number): Radiance => {
  const fill = nightFill(light);
  return [r * fill[0], g * fill[1], b * fill[2]];
};

/** Light of the sky in the shade of something small and white in the air, for WebGPU. A clear sky makes it blue. Under thick cloud it has the grey of the clouds,
 * or snow and spray would glow in the blue of a sky that is not there. */
export function skyShade(light: LightProfile): Radiance {
  if (!light.greyAir) return underSky(light, 0.20, 0.28, 0.38);
  const { horizon, middle, zenith } = light.sky;
  return [0, 1, 2].map((i) => 0.44 * (0.15 * horizon[i]! + 0.45 * middle[i]! + 0.40 * zenith[i]!)) as unknown as Radiance;
}

/** What a white, evenly scattering speck returns under this sun and sky: half the sun, and the shade of the sky. */
export function speckLight(light: LightProfile): Radiance {
  const { r, g, b } = light.sun.color, shade = underSky(light, 0.20, 0.28, 0.38);
  return [r * 0.5 + shade[0], g * 0.5 + shade[1], b * 0.5 + shade[2]];
}

/** The marks that help the player are no part of the world, and their colours were chosen by daylight. WebGPU shows them
 * through the film of the scene like all the rest, so what a longer exposure adds has to be taken away again: at night a
 * safe, a doubtful and a wet landing would all come out nearly white. WebGL paints them after the film. */
export const markShare = ({ exposure }: LightProfile): number => DAYLIGHT.exposure / exposure;

/** For a colour in a shader that was chosen by daylight: dims it at night, and by daylight adds nothing at all. */
export const dimmed = (light: LightProfile) => light.night || light.fill ? ` * vec3(${nightFill(light).map((n) => n.toFixed(4)).join(', ')})` : '';

/** Snow sends back most of what falls on it; about half of the ground that a bear sees is water, lies in shade or is hidden by its own legs. */
const SNOW_ALBEDO = 0.85, SEEN = 0.5;
/** Light that sunlit snow throws up at what stands on it: that of the sun on level ground and that of the sky. The night has its own, made for the eye. */
export function snowLight({ sun, sky, night }: LightProfile): Color {
  if (night) return new Color(0.70, 0.73, 0.77);
  return sun.color.clone().multiplyScalar(sun.intensity * Math.max(0, sun.direction.y)).add(new Color(...sky.middle)).multiplyScalar(SNOW_ALBEDO * SEEN);
}
