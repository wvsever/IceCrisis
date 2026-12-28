import { Color, Vector3 } from 'three';

/** Linear radiance, not display colours. */
export type Radiance = readonly [number, number, number];

/** The light of one time of day. Everything that is drawn takes its sun, sky, haze and exposure from the same profile, so they cannot drift apart. */
export interface LightProfile {
  readonly name: string;
  /** `direction` points towards the sun and has length 1; `intensity` is that of the light that casts the shadows. */
  readonly sun: { readonly direction: Vector3; readonly color: Color; readonly intensity: number };
  readonly sky: {
    readonly horizon: Radiance; readonly middle: Radiance; readonly zenith: Radiance;
    /** Added around the sun. */
    readonly glow: Radiance;
    /** Clouds away from the sun and in front of it. */
    readonly cloud: Radiance; readonly cloudAtSun: Radiance;
    /** The sun itself, and how much brighter than its colour it is. */
    readonly disc: Radiance; readonly discStrength: number;
  };
  /** Distance haze for solid objects; matches the sky just above the horizon. */
  readonly haze: Color;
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
