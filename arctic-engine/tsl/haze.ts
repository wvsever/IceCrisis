/** Air between the eye and a place. Metres, linear light. The colours of the air and how thick it is belong to the game. */
import type { Node } from 'three/webgpu';
import { exp, mix, select } from 'three/tsl';
import type { SurfaceLight } from '../contracts/light.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;

/** How thick the air is at a height, where it is 1 at the sea. `thins`: metres in which it falls to about a third. */
export const airAt = (height: Float, thins: number): Float => exp(height.max(0).div(-thins));
/** The mean of that along the way between two heights. */
export function airBetween(from: Float, to: Float, thins: number): Float {
  const a = from.max(0).toVar(), b = to.max(0).toVar(), rise = b.sub(a).toVar();
  return select(rise.abs().lessThan(0.05), airAt(a, thins), airAt(a, thins).sub(airAt(b, thins)).mul(thins).div(rise));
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
  const a = ahead.max(0).toVar(), b = a.mul(a).toVar(); return sky.add(glow.mul(b.mul(b)));
}

/** A surface seen through air. The light of the air is not light of the sky on the surface, so a last pass does not darken it. */
export const throughAir = ({ light, skyShare, opacity }: SurfaceLight, air: Vec3, share: Float): SurfaceLight => ({ light: mix(light, air, share), skyShare: skyShare.mul(share.oneMinus()), opacity });
