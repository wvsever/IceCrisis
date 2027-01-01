/** Diffuse multi-bounce visibility approximation; operates on linear reflectance, not exposure or final RGB. */
import type { Node } from 'three/webgpu';
import { vec3 } from 'three/tsl';

/**
 * Share of diffuse indirect light retained in an occluded hemisphere.
 * This is the existing fitted multi-bounce AO polynomial, shared by the picture
 * and material lighting paths. It is not a transport solver or a source of
 * light from neighbouring surfaces. Bright snow retains more bounce than rust.
 * Bound the fit: neither invalid reflectance nor polynomial overshoot can
 * amplify incident irradiance. Never apply this to direct or specular light.
 */
export function diffuseBounceVisibility(visibility: Node<'float'>, reflectance: Node<'vec3'>): Node<'vec3'> {
  const v = visibility.clamp(0, 1), tone = reflectance.clamp(0, 1);
  const a = tone.mul(2.0404).sub(0.3324), b = tone.mul(-4.7951).add(0.6417), c = tone.mul(2.7552).add(0.6903);
  return vec3(v).max(a.mul(v).add(b).mul(v).add(c).mul(v)).clamp(0, 1);
}
