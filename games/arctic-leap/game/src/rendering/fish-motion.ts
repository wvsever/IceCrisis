import { FISH } from '../simulation/constants';
import type { Fish, FishPose } from '../simulation/course';
import { clamp } from '../simulation/math';

/** A short underwater turnaround at each end of the authoritative path. */
const TURN = 0.32;
const PITCH_BLEND = 0.12;
const smooth = (value: number) => {
  const u = clamp(value, 0, 1);
  return u * u * (3 - 2 * u);
};

/** Only changes orientation, never the position, catch window or authoritative heading.
 * Use the absolute phase clock so skipped frames and restart cannot change the pose.
 * Both reversals happen in the underwater return; the airborne fish keeps its exact heading.
 */
export function fishVisualHeading(fish: Fish, pose: FishPose): number {
  if (pose.phase === 'leap') return fish.heading;
  const duration = fish.period - FISH.leapTime;
  const turn = Math.min(TURN, duration / 2);
  if (turn <= 0) return pose.yaw;
  const elapsed = pose.elapsed - FISH.leapTime;
  // Alternate which side the fish turns toward without consuming simulation RNG.
  const side = fish.id % 2 === 0 ? 1 : -1;
  return fish.heading + side * Math.PI * (
    smooth(elapsed / turn) + smooth((elapsed - duration + turn) / turn)
  );
}

/** Unrigged diagnostic shapes follow the flight tangent without a pitch discontinuity.
 * The approved rig's leap clip already contains its own pitch animation.
 */
export function fishFallbackPitch(pose: FishPose): number {
  if (pose.phase !== 'leap') return 0;
  const weight = smooth(pose.elapsed / PITCH_BLEND) * smooth((FISH.leapTime - pose.elapsed) / PITCH_BLEND);
  return -pose.pitch * weight;
}
