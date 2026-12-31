import { Vector4 } from 'three';
import { toWorld, type FloePose } from '../../simulation/course';
import { FLOE_SHAPES, type FloeModel } from '../../simulation/shapes';

/** The outline with the most corners. */
export const ICE_PLANES = Math.max(...Object.values(FLOE_SHAPES).map((s) => s.outline.length));
/** The drawn ice reaches this far beyond the line where the bear can stand. */
const BEYOND = 0.1;

/** The outline of a floe for a particle that asks whether it comes down on ice: `x * a + y * b + z` is the distance inside each edge, in metres. */
export function icePlanes(model: FloeModel, pose: FloePose, out: readonly Vector4[]) {
  const { outline } = FLOE_SHAPES[model], corners = outline.map((p) => toWorld(pose, p.x, p.z));
  for (let i = 0; i < out.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length]!;
    if (!a) { out[i]!.set(0, 0, 1, 0); continue; }
    let x = a.z - b.z, z = b.x - a.x;
    const length = Math.hypot(x, z), side = (pose.x - a.x) * x + (pose.z - a.z) * z > 0 ? 1 : -1;
    x *= side / length; z *= side / length;
    out[i]!.set(x, z, BEYOND - a.x * x - a.z * z, 0);
  }
}
