/** Air between the eye and a place. Metres, linear light. The colours of the air and how thick it is belong to the game. */
import type { Node } from 'three/webgpu';
import { exp, float, mix, select } from 'three/tsl';
import type { SurfaceLight } from '../contracts/light.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;

/** How thick the air is at a height, where it is 1 at the sea. `thins`: metres in which it falls to about a third. */
export const airAt = (height: Float, thins: Float | number): Float => exp(height.max(0).div(typeof thins === 'number' ? -thins : thins.negate()));
/** The mean of that along the way between two heights. */
export function airBetween(from: Float, to: Float, thins: Float | number): Float {
  const scale = typeof thins === 'number' ? float(thins) : thins;
  // Integrate the actual segment, not a segment with both endpoints clamped to sea level.
  // Below the datum the density is constant; above it the density decays exponentially.
  const lo = from.min(to).toVar(), hi = from.max(to).toVar(), rise = hi.sub(lo).toVar();
  const a = lo.max(0).toVar(), b = hi.max(0).toVar(), above = b.sub(a).toVar();
  const below = hi.min(0).sub(lo.min(0));
  const column = select(above.lessThan(scale.mul(0.001)),
    airAt(a.add(b).mul(0.5), thins).mul(above),
    airAt(a, thins).sub(airAt(b, thins)).mul(scale));
  // Both select operands remain finite even on a horizontal ray.
  return select(rise.lessThan(1e-5), airAt(lo.add(hi).mul(0.5), thins),
    column.add(below).div(rise.max(1e-5))).clamp(0, 1);
}

/**
 * Share of a place that the air hides, 0 to 1. `depth`: metres, times the share that a metre takes away, times how thick the air is.
 * `sudden`: 1 is real fog, which greys what is near as well. With 2 or more the first metres stay clear and it closes quickly after that, which is kinder to a player.
 */
export function hidden(depth: Float, sudden: Float | number = 2): Float {
  const d = depth.max(0).toVar(); return exp((sudden === 2 ? d.mul(d) : d.pow(sudden)).negate()).oneMinus();
}

/** Light of the sky low over the horizon: `sky` all around and `glow` towards the sun. `ahead`: cosine between where you look and the sun. */
export function horizonLight(ahead: Float, sky: Vec3, glow: Vec3): Vec3 {
  return sky.add(glow.mul(forwardScatter(ahead, 0.35)));
}

/** Normalized molecular scattering phase (sr^-1); cosine is between the view ray and direction to the light. */
export function rayleighPhase(cosine: Float): Float {
  const mu = cosine.clamp(-1, 1).toVar();
  return mu.mul(mu).add(1).mul(3 / (16 * Math.PI));
}

/** Normalized Henyey–Greenstein approximation for aerosol, mist and snow scattering (sr^-1).
 * Positive g favours forward scattering. Limit g away from the singular delta distribution. */
export function miePhase(cosine: Float, anisotropy: Float | number): Float {
  const mu = cosine.clamp(-1, 1).toVar(), g = (typeof anisotropy === 'number' ? float(anisotropy) : anisotropy).clamp(-0.95, 0.95).toVar(), gg = g.mul(g).toVar();
  return gg.oneMinus().div(gg.add(1).sub(g.mul(mu).mul(2)).max(1e-6).pow(1.5).mul(4 * Math.PI));
}

/** Calibrated forward aerosol lobe: zero at and behind 90 degrees, one toward the light.
 * The phase is normalized to authored peak radiance rather than interpreted as absolute irradiance.
 * Use a positive anisotropy below 0.95. */
export function forwardScatter(cosine: Float, anisotropy: number): Float {
  const g = Math.min(0.94, Math.max(0.01, anisotropy));
  const baseline = (1 - g * g) / (4 * Math.PI * (1 + g * g) ** 1.5);
  const peak = (1 + g) / (4 * Math.PI * (1 - g) ** 2);
  return miePhase(cosine, g).sub(baseline).div(peak - baseline).clamp(0, 1);
}

/** Broad molecular and narrow aerosol shine, calibrated to unit sunward peak.
 * The molecular contribution increases above the horizon; its symmetric phase is intentionally
 * small to preserve the authored sky and night colours. This is not a full radiative-transfer solver. */
export function skyScatter(cosine: Float, elevationSine: Float): Float {
  const molecular = rayleighPhase(cosine).mul(8 * Math.PI / 3);
  return mix(forwardScatter(cosine, 0.65), molecular, elevationSine.clamp(0, 1).mul(0.18)) as Float;
}

/** A surface seen through air. The light of the air is not light of the sky on the surface, so a last pass does not darken it. */
export const throughAir = ({ light, skyShare, opacity }: SurfaceLight, air: Vec3, share: Float): SurfaceLight => ({ light: mix(light, air, share), skyShare: skyShare.mul(share.oneMinus()), opacity });
