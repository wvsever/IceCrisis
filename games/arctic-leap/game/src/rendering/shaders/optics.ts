import type { Node } from 'three/webgpu';
import { float, vec3 } from 'three/tsl';

/** Schlick approximation, linear reflectance. Both inputs are scalar nodes.
 * cosIncident is the dot of normalized vectors pointing away from the surface.
 * f0 is normal-incidence reflectance, e.g. about 0.02 for air/water.
 */
export function fresnelSchlick(cosIncident: Node<'float'>, f0: Node<'float'>) {
  const base = f0.clamp(0, 1);
  return base.add(float(1).sub(base).mul(float(1).sub(cosIncident.clamp(0, 1)).pow(5)));
}

/** Beer-Lambert transmission: absorption coefficients in inverse metres,
 * nonnegative path length in metres, linear RGB. Does not account for
 * scattering, refraction, surface reflectance or actual geometry thickness.
 */
export function absorptionTransmission(coefficients: Node<'vec3'>, pathMetres: Node<'float'>) {
  return coefficients.max(vec3(0, 0, 0)).mul(pathMetres.max(0)).negate().exp();
}

/** Reference distance attenuation for cosmetic light extinction.
 * This is a transmittance multiplier, not a display-space colour blend.
 */
export function extinctionTransmission(coefficient: Node<'float'>, pathMetres: Node<'float'>) {
  return coefficient.max(0).mul(pathMetres.max(0)).negate().exp();
}
