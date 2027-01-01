/** The direct-light thickness lobe for ice. No self-emission and no renderer-specific state. */
import type { Node } from 'three/webgpu';
import { float } from 'three/tsl';
import { iceTransmission } from '../tsl/optics.ts';

/**
 * Configures Three.js MeshSSSNodeMaterial using the thickness-lobe approach
 * also used in the existing landscape viewer. Path in metres is an estimate,
 * not a geometric thickness measurement. Weight encodes exposed ice, not light.
 * The lobe receives incident light from Three.js instead of an emissive term.
 */
export function iceScattering(path: Node<'float'>, inclusions: Node<'float'>, tint: Node<'vec3'>, weight: Node<'float'>) {
  return {
    thicknessColorNode: iceTransmission(path, inclusions).mul(tint.clamp(0, 1)).mul(weight.clamp(0, 1)),
    thicknessDistortionNode: float(0.35),
    thicknessAmbientNode: float(0),
    thicknessAttenuationNode: float(1 / Math.PI),
    thicknessPowerNode: float(3),
    thicknessScaleNode: float(1),
  };
}
