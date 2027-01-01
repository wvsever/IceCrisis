/**
 * Reads a light recipe into a state. Recipes speak the language of cameras: lux for the sun, candela per square metre for the sky, and a measured
 * exposure. A state holds light as the film gets it. The Arctic Factory writes such recipes; its `normalizeLighting` checks one and fills in what is usual.
 */
import { Vector3 } from 'three';
import type { LightState, Rgb } from './state.ts';
import { DAY } from './states.ts';

/** A recipe with nothing left out. */
export interface LightRecipe {
  /** Azimuth clockwise from -z seen from above, height over the horizon. */
  readonly sun: { readonly azimuthDegrees: number; readonly elevationDegrees: number; readonly color: readonly number[]; readonly illuminanceLux: number };
  /** Colours in cd/m²: overhead, at the horizon, and at the horizon under the sun. `cloudCover` and `glow` go from 0 to 1. */
  readonly sky: { readonly model: string; readonly zenith: readonly number[]; readonly horizon: readonly number[]; readonly sunward: readonly number[]; readonly cloudLuminance: number; readonly cloudCover: number; readonly glow: number };
  readonly haze: { readonly extinctionPerMetre: number };
  /** The exposure value at ISO 100. */ readonly exposureEv100: number;
}

const rgb = (make: (n: 0 | 1 | 2) => number): Rgb => [make(0), make(1), make(2)];
const mean = (c: Rgb) => (c[0] + c[1] + c[2]) / 3, line = (a: number, b: number, k: number) => a + (b - a) * k;
/** How fast the light of the horizon is lost higher up, with the sine of the height, and the sine where a state asks for the colour `high`. */
const DECAY = 3.2, HIGH = 0.3;
/** The glow of a recipe for a clear day, which goes with the shine of `DAY`. */
const GLOW = 0.1;
/** The film of the engine brightens snow more than the one that the recipes were made with. With this share a clear day comes out as `DAY`. */
const FILM = 0.8;

/**
 * The state of this recipe. What a recipe does not say, such as the light in ice and on water, follows from how bright its sky and sun are next to `DAY`.
 * Recipes are for daylight; stars and northern lights come from a state such as `NIGHT`.
 */
export function fromRecipe({ sun, sky, haze, exposureEv100 }: LightRecipe): LightState {
  // At this luminance the film is full (ISO 12232). The exposure is in the light from here on, so that of the state is 1.
  const film = FILM / (1.2 * 2 ** exposureEv100), round = (sun.azimuthDegrees * Math.PI) / 180, rise = (sun.elevationDegrees * Math.PI) / 180;
  const seen = (c: readonly number[]) => rgb((n) => c[n]! * film), top = seen(sky.zenith), horizon = seen(sky.horizon), sunward = seen(sky.sunward), cloud = sky.cloudLuminance * film;
  const colour = rgb((n) => sun.color[n]!), strength = sun.illuminanceLux * film, closed = sky.model === 'overcast' ? sky.cloudCover : 0;
  const cover = rgb((n) => (top[n] + horizon[n]) / 2), bright = mean(cover) / mean(DAY.cover), sunny = strength / DAY.strength, as = (day: Rgb, k: number) => rgb((n) => day[n] * k * (colour[n] / DAY.colour[n]));
  return {
    ...DAY, sun: new Vector3(Math.sin(round) * Math.cos(rise), Math.sin(rise), -Math.cos(round) * Math.cos(rise)), colour, strength, shade: 1 - closed * 0.5,
    horizon, glow: rgb((n) => Math.max(0, sunward[n] - horizon[n])), high: rgb((n) => line(top[n], horizon[n], Math.exp(-DECAY * HIGH))), top,
    shine: as(DAY.shine, (sunny * sky.glow) / GLOW), glare: as(DAY.glare, Math.min(1, sunny)),
    dim: cover, lit: rgb((n) => Math.max(cover[n], cloud * 1.8 * colour[n])), below: rgb((n) => horizon[n] * 0.85),
    ambient: 1, fill: DAY.fill * bright, exposure: 1, air: rgb(() => Math.min(1, bright ** 0.45)), through: Math.min(1, bright ** 0.6),
    mirrorSun: as(DAY.mirrorSun, sunny), mirrorSky: rgb((n) => DAY.mirrorSky[n] * (cover[n] / DAY.cover[n])),
    sees: 3 / Math.max(haze.extinctionPerMetre, 1e-5), closed, disc: 0, grey: horizon, greyGlow: as(DAY.greyGlow, sunny), cover,
  };
}
