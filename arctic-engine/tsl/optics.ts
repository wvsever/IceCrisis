/** What light does at a surface and on its way through water, ice and air. Linear light, metres. */
import type { Node } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { absorptionExpression } from './absorption.mjs';

/**
 * Share of the light that a surface mirrors, after Schlick.
 * `cosine`: between the normal and the way to the eye or the light, both one long. `straight`: the share when you look straight at it, about 0.02 for water and 0.018 for ice.
 */
export function fresnelSchlick(cosine: Node<'float'>, straight: Node<'float'>) {
  const base = straight.clamp(0, 1);
  return base.add(float(1).sub(base).mul(float(1).sub(cosine.clamp(0, 1)).pow(5)));
}

/** Share of red, green and blue that is left after `metres` (Beer-Lambert). `lost`: how fast each is lost, per metre. */
export function absorptionTransmission(lost: Node<'vec3'>, metres: Node<'float'>) {
  return absorptionExpression(lost, metres, vec3(0, 0, 0));
}

/** The same for all colours at once. */
export function extinctionTransmission(lost: Node<'float'>, metres: Node<'float'>) {
  return lost.max(0).mul(metres.max(0)).negate().exp();
}

/** Approximate visible-band absorption of dense ice (red, green, blue; inverse metres).
 * Rounded representative RGB samples, not a spectral fit. Warren & Brandt (2008),
 * https://doi.org/10.1029/2007JD009744. Inclusions additionally remove light from the
 * transmitted lobe through effective, approximately neutral extinction.
 * Path length is supplied by the surface, and may be an estimated optical path.
 */
export function iceTransmission(metres: Node<'float'>, inclusionExtinction: Node<'float'>) {
  return absorptionTransmission(vec3(0.28, 0.05, 0.01), metres)
    .mul(extinctionTransmission(inclusionExtinction, metres));
}
