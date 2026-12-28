import type { Node } from 'three/webgpu';
import { float, mix } from 'three/tsl';

/** glTF-style packed linear data: R occlusion, G roughness, B metalness.
 * The caller supplies texture sampling and normalized factors. AO attenuates
 * indirect lighting only; do not multiply base colour by occlusion.
 */
export function packedOrm(sample: Node<'vec3'>, roughness: Node<'float'>,
  metalness: Node<'float'>, occlusionStrength: Node<'float'>) {
  return {
    ao: mix(float(1), sample.r.clamp(0, 1), occlusionStrength.clamp(0, 1)),
    roughness: sample.g.mul(roughness).clamp(0, 1),
    metalness: sample.b.mul(metalness).clamp(0, 1),
  };
}
