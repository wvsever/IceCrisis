import { BufferAttribute, Vector3, type BufferGeometry } from 'three';
import { hasNodeGroom } from './fur-node-skin';

/** Private shell tangent basis. The canonical GLB tangent (if present) stays
 * untouched: this tangent is the direction of the authored groom, not UV0.
 * A stable perpendicular is used for zero-flow/bare regions; their directional
 * contribution is zero. Handedness is positive for the synthetic shell frame.
 */
export function groomTangents(base: BufferGeometry): BufferAttribute {
  if (!hasNodeGroom(base)) throw Error('Groom tangents require authored normals and uv1/uv2');
  const normal = base.getAttribute('normal'), uv1 = base.getAttribute('uv1'), uv2 = base.getAttribute('uv2');
  const out = new Float32Array(normal.count * 4);
  const n = new Vector3(), flow = new Vector3(), axis = new Vector3();
  for (let i = 0; i < normal.count; i++) {
    n.set(normal.getX(i), normal.getY(i), normal.getZ(i));
    flow.set(uv1.getX(i), uv1.getY(i), uv2.getX(i));
    if (![n.x, n.y, n.z, flow.x, flow.y, flow.z].every(Number.isFinite) || n.lengthSq() < 1e-12) {
      throw Error('Invalid authored groom at vertex ' + i);
    }
    n.normalize();
    flow.addScaledVector(n, -flow.dot(n));
    if (flow.lengthSq() < 1e-12) {
      // Pick the least aligned coordinate axis, including at the poles.
      if (Math.abs(n.x) <= Math.abs(n.y) && Math.abs(n.x) <= Math.abs(n.z)) axis.set(1, 0, 0);
      else if (Math.abs(n.y) <= Math.abs(n.z)) axis.set(0, 1, 0);
      else axis.set(0, 0, 1);
      flow.copy(axis).addScaledVector(n, -axis.dot(n));
    }
    flow.normalize();
    out.set([flow.x, flow.y, flow.z, 1], i * 4);
  }
  return new BufferAttribute(out, 4);
}
