import { Color, Vector3 } from 'three';
import { AURORA, DAYLIGHT, GOLDEN_HOUR, snowLight, type LightProfile, type Radiance } from './light';

export const BEAR_REVIEW_LIGHTS = ['neutral', 'daylight', 'overcast', 'golden-hour', 'polar-night'] as const;
export type BearReviewLight = typeof BEAR_REVIEW_LIGHTS[number];

/** Review-only linear radiances. Not calibrated photometry or new gameplay weather.
 * Neutral deliberately has no chromatic cast; overcast has a broad, bright sky
 * and very weak directional component, not a second unphysical character key. */
function diffuseSky(name: string, overcast: boolean): LightProfile {
  const grey = (v: number): Radiance => [v, v, v];
  return {
    name,
    sun: { direction: new Vector3(-3, 5, 4).normalize(), color: new Color(1, 1, 1), intensity: overcast ? 0.15 : 2.8 },
    sky: { horizon: grey(overcast ? 0.76 : 0.48), middle: grey(overcast ? 0.8 : 0.55),
      zenith: grey(overcast ? 0.86 : 0.61), glow: grey(0), cloud: grey(overcast ? 0.8 : 0.55),
      cloudAtSun: grey(overcast ? 0.8 : 0.55), disc: grey(0), discStrength: 0 },
    haze: new Color(0.55, 0.55, 0.55), exposure: DAYLIGHT.exposure,
  };
}

/** A single exposure for cross-profile comparison; night at gameplay exposure
 * must be captured separately and labelled, never silently normalized. */
export function bearReviewLight(name: BearReviewLight, exposureMode: 'fixed' | 'gameplay-night' = 'fixed'): LightProfile {
  if (exposureMode !== 'fixed' && (exposureMode !== 'gameplay-night' || name !== 'polar-night')) {
    throw Error('Gameplay exposure is only supported for the polar-night review');
  }
  const source = name === 'neutral' ? diffuseSky(name, false) : name === 'overcast' ? diffuseSky(name, true)
    : name === 'daylight' ? DAYLIGHT : name === 'golden-hour' ? GOLDEN_HOUR : AURORA;
  return { ...source, name, exposure: exposureMode === 'gameplay-night' ? AURORA.exposure : DAYLIGHT.exposure,
    sun: { ...source.sun, color: source.sun.color.clone(), direction: source.sun.direction.clone() },
    haze: source.haze.clone() };
}

/** Uses the existing fur-light interface. No new shader, ambient light or
 * gameplay override. Zero bounce is a diagnostic negative control only. */
export function bearReviewBounce(light: LightProfile, enabled = true, snowCoverage = 0.5) {
  if (!Number.isFinite(snowCoverage) || snowCoverage < 0 || snowCoverage > 1) throw Error('Invalid review snow coverage');
  // snowLight already incorporates 50% visible snow. Scale that contribution,
  // not exposure or material reflectance. Night has its own authored balance.
  const strength = enabled ? light.night?.bounce ?? snowCoverage / 0.5 : 0;
  return { strength, ground: snowLight(light) };
}
