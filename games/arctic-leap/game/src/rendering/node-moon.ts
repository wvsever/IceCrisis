import { Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import { float, Fn, If, smoothstep, vec2, vec3 } from 'three/tsl';
import { valueNoise2D } from '../../../../../arctic-engine/tsl/value-noise.ts';

/** Orthonormal moon-local axes in world direction space; never camera-relative. */
export function moonBasis(source: Vector3) {
  const normal = source.clone().normalize();
  const reference = Math.abs(normal.y) > 0.99 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const right = reference.cross(normal).normalize();
  const up = normal.clone().cross(right).normalize();
  return { normal, right, up };
}

/** The projected radius implied by the profile's outer cosine edge. */
export const moonRadius = (rim: number) => Math.sqrt(Math.max(0, 1 - rim * rim));

/** Stylized dark lunar maria, bounded to [0.55, 1] linear relative radiance.
 * Two fixed noise samples, shared deterministic lattice noise; no textures,
 * frame time, camera-space coordinates or separate rendering pass. */
export function moonFaceNode(direction: Node<'vec3'>, source: Vector3, rim: number) {
  const { right, up } = moonBasis(source), radius = Math.max(1e-6, moonRadius(rim));
  const axis = (v: Vector3) => vec3(v.x, v.y, v.z);
  const p = vec2(direction.dot(axis(right)), direction.dot(axis(up))).div(radius);
  const maria = valueNoise2D(p.mul(1.7).add(4)).mul(0.7)
    .add(valueNoise2D(p.mul(4.6).add(1)).mul(0.3));
  return smoothstep(0.42, 0.68, maria).mul(-0.45).add(1);
}

/** Evaluate surface detail only inside the visible angular disc. Cloud
 * transmission and profile radiance are applied by the shared sky caller. */
export function moonDiscNode(direction: Node<'vec3'>, cosine: Node<'float'>, source: Vector3, rim: number, core: number) {
  return Fn(() => {
    const brightness = float(0).toVar();
    If(cosine.greaterThan(rim), () => {
      brightness.assign(smoothstep(rim, core, cosine).mul(moonFaceNode(direction, source, rim)));
    });
    return brightness;
  })();
}
