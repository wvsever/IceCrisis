import { MeshStandardNodeMaterial } from 'three/webgpu';
import { materialColor, mix, normalWorldGeometry, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { brashGeometry, type BrashResources } from './brash-ice';

/**
 * Opt-in resource factory for WebGPURenderer, including its WebGL backend.
 * Standard vertex and instance colours remain enabled. The waterline changes
 * shading only: no displacement, collision, geometry or additional render pass.
 * The caller owns the returned geometry/material; no textures are allocated.
 */
export function brashNodeResources(variant: number): BrashResources {
  const material = new MeshStandardNodeMaterial({
    vertexColors: true, flatShading: variant % 2 === 0,
    roughness: variant === 2 ? 0.55 : 0.38, metalness: 0,
  });
  const dry = smoothstep(-0.035, 0.065, positionWorld.y);
  const frost = smoothstep(0.35, 0.85, normalWorldGeometry.y).mul(dry);
  // A cool, wet waterline and a softly whitened frost-facing surface.
  // Multiply rather than replace the authored colour gradient and instance tint.
  const tint = mix(vec3(0.65, 0.85, 0.93), vec3(1, 1, 1), dry);
  material.colorNode = materialColor.rgb.mul(tint).mul(mix(vec3(1, 1, 1), vec3(1.08, 1.05, 1.02), frost));
  material.roughnessNode = mix(mix(0.23, variant === 2 ? 0.55 : 0.38, dry), 0.8, frost.mul(0.6));
  return { geometry: brashGeometry(variant), material };
}
