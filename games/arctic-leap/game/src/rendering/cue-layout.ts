import { clamp, lerp, type Vec3 } from '../simulation/math';
import type { JumpPrediction } from '../simulation/simulation';

/** Shared geometry policy for the GLSL and TSL marks. Size is the plane's half-width in metres,
 * not a new collision or landing radius. The shader's safe ring sits at 0.7 of this size. */
export function landingMarkSize(jump: Pick<JumpPrediction, 'verdict' | 'inset'>): number {
  if (jump.verdict === 'water') return 0.34;
  if (jump.verdict === 'uncertain') return 0.29;
  return clamp(jump.inset, 0.24, 0.42);
}

export const TRAJECTORY_DOTS = 20;
export const BEAR_CLEARANCE = 1;
const SPACING = 0.48;
const END_CLEARANCE = 0.4;
const lengthOf = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);

/** Samples the authoritative polyline by spatial distance rather than tick index.
 * Never extrapolates or changes the prediction; leaves space around both ends.
 * Two linear passes, bounded instance count, no intermediate point array. */
export function visitTrajectoryDots(path: readonly Vec3[], visit: (x: number, y: number, z: number) => void): void {
  const start = path[0], end = path[path.length - 1];
  if (!start || !end) return;
  const first = path.findIndex((p) => Math.hypot(p.x - start.x, p.z - start.z) >= BEAR_CLEARANCE);
  if (first < 0) return;
  let length = 0;
  for (let i = first + 1; i < path.length; i++) length += lengthOf(path[i - 1]!, path[i]!);
  const usable = length - END_CLEARANCE;
  const count = Math.min(TRAJECTORY_DOTS, Math.floor(usable / SPACING));
  if (count < 1) return;
  const step = usable / count;
  let travelled = 0, emitted = 0;
  for (let i = first + 1; i < path.length && emitted < count; i++) {
    const a = path[i - 1]!, b = path[i]!, segment = lengthOf(a, b);
    if (segment === 0) continue;
    while (emitted < count && (emitted + 1) * step <= travelled + segment + 1e-9) {
      const t = clamp(((emitted + 1) * step - travelled) / segment, 0, 1);
      const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t);
      if (Math.hypot(x - start.x, z - start.z) >= BEAR_CLEARANCE &&
          Math.hypot(x - end.x, y - end.y, z - end.z) >= END_CLEARANCE - 1e-9) visit(x, y, z);
      emitted++;
    }
    travelled += segment;
  }
}
