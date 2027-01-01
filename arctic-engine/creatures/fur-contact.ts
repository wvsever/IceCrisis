import { Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import { dot, float, If, length } from 'three/tsl';

/** Existing body.ts: five torso/head and six capsules for each side. */
export const FUR_CAPSULES = 17;

/** Conservative contact compression for a quadratic lock. Control and end
 * are offsets from its fixed root, in the same space as the capsule.
 * The capsule is convex. Its supporting plane nearest the root separates
 * the entire Bezier control hull when all three points are on the root side.
 * Ignore roots already inside or near an approximate proxy: those include
 * embedded coat roots and the capsule is not the true skin surface.
 * This is a centreline constraint, not ribbon-width or mesh collision. */
export function furContactScale(root: Vector3, control: Vector3, end: Vector3,
  a: Vector3, b: Vector3, radius: number, margin: number): number {
  if (!(radius > 0)) return 1;
  const axis = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, root.clone().sub(a).dot(axis) / Math.max(axis.lengthSq(), 1e-8)));
  const delta = root.clone().sub(a).addScaledVector(axis, -t);
  const distance = delta.length(), clearance = distance - radius;
  if (clearance <= margin) return 1;
  const normal = delta.divideScalar(distance);
  const inward = Math.max(0, -control.dot(normal), -end.dot(normal));
  return Math.min(1, clearance / Math.max(inward, 1e-8));
}

type V3 = Node<'vec3'>; type F = Node<'float'>;
/** GPU equivalent; called within the existing native compute dispatch. */
export function furContactScaleNode(root: V3, control: V3, end: V3,
  a: V3, b: V3, radius: F, margin: F) {
  const scale = float(1).toVar();
  If(radius.greaterThan(0), () => {
    const axis = b.sub(a).toVar(), relative = root.sub(a).toVar();
    const t = dot(relative, axis).div(dot(axis, axis).max(1e-8)).clamp(0, 1);
    const delta = relative.sub(axis.mul(t)).toVar();
    const distance = length(delta).toVar(), clearance = distance.sub(radius);
    If(clearance.greaterThan(margin), () => {
      const normal = delta.div(distance.max(1e-8));
      const inward = dot(control, normal).negate().max(dot(end, normal).negate()).max(1e-8);
      scale.assign(clearance.div(inward).clamp(0, 1));
    });
  });
  return scale;
}
