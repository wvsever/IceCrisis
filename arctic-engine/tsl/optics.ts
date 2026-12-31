/** What light does at a surface and on its way through water, ice and air. Linear light, metres. */
import type { Node } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';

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
  return lost.max(vec3(0, 0, 0)).mul(metres.max(0)).negate().exp();
}

/** The same for all colours at once. */
export function extinctionTransmission(lost: Node<'float'>, metres: Node<'float'>) {
  return lost.max(0).mul(metres.max(0)).negate().exp();
}
