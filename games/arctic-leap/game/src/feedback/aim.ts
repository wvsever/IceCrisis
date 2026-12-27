import { floePose, type Course } from '../simulation/course';
import { DT } from '../simulation/constants';
import type { JumpPrediction } from '../simulation/simulation';

export type Miss = 'short' | 'far' | 'left' | 'right';

/** Which way a landing misses the middle of the first floe in the direction of the jump, as seen by the jumper; null when it is safe. */
export function missOf(course: Course, tick: number, from: number, jump: JumpPrediction): Miss | null {
  if (jump.verdict === 'safe') return null;
  const { path, end } = jump, start = path[0]!, time = tick * DT + jump.flightTime;
  const length = Math.hypot(end.x - start.x, end.z - start.z);
  if (length < 1e-6) return 'short';
  const dx = (end.x - start.x) / length, dz = (end.z - start.z) / length;
  let ahead = 0, right = 0, nearest = Infinity;
  for (const floe of course.floes) {
    if (floe.id === from) continue;
    const pose = floePose(floe, time), x = pose.x - start.x, z = pose.z - start.z, distance = Math.hypot(x, z);
    // Only floes roughly ahead can be the one the player means; without any, the nearest will do.
    const away = distance + (x * dx + z * dz < distance * 0.5 ? 1000 : 0);
    if (away >= nearest) continue;
    nearest = away;
    ahead = (pose.x - end.x) * dx + (pose.z - end.z) * dz;
    right = -(pose.x - end.x) * dz + (pose.z - end.z) * dx;
  }
  if (Math.abs(right) > Math.abs(ahead)) return right > 0 ? 'left' : 'right';
  return ahead > 0 ? 'short' : 'far';
}
