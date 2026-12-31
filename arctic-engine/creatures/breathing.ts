import { MathUtils, Bone, Vector3, type Object3D } from 'three';

const { clamp } = MathUtils;

/** What the body is doing. A game puts its own states into these words. */
export interface Doing { readonly mode: 'ice' | 'air' | 'swim' | 'climb'; /** Below 0 while it does not gather for a jump. */ readonly charge: number }
/** Metres per second for which the clips were made, and of swimming at full strength. */
export interface Pace { readonly walkSpeed: number; readonly runSpeed: number; readonly swimSpeed: number }

/** Resting breathing belongs to the authored idle clip. This layer represents
 * only the additional recovery after exertion, using the existing soft belly bone.
 * Frequency and amplitude are provisional artistic tuning, not measured physiology.
 */
export class RecoveryBreathing {
  private readonly belly: Bone | undefined;
  private readonly rest = new Vector3();
  private effort = 0;
  private phase = 0;
  private gain = 0;

  private readonly pace: Pace;

  constructor(model: Object3D, pace: Pace) {
    this.pace = pace;
    const belly = model.getObjectByName('belly');
    // Never scale a skeletal ancestor of paws, head or other attachments.
    if (belly instanceof Bone && belly.children.length === 0) {
      this.belly = belly;
      this.rest.copy(belly.scale);
    }
  }

  reset() { this.effort = this.phase = this.gain = 0; }

  /** Restore authored scale before the animation mixer writes the next pose. */
  release() { this.belly?.scale.copy(this.rest); }

  /** Call after the clip, before secondary springs. No simulation writes. */
  apply(bear: Doing, speed: number, seconds: number, quiet: boolean) {
    const belly = this.belly;
    if (!belly) return;
    this.rest.copy(belly.scale);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 0.12 || !Number.isFinite(speed)) {
      this.reset();
      return;
    }
    const moving = Math.max(0, speed), pace = this.pace;
    const target = bear.mode === 'ice' ? clamp((moving - pace.walkSpeed) / (pace.runSpeed - pace.walkSpeed), 0, 1)
      : bear.mode === 'swim' ? clamp(moving / pace.swimSpeed, 0, 1)
      : bear.mode === 'climb' ? 0.75 : 0;
    const tau = target > this.effort ? 0.9 : 5;
    const old = this.effort, delta = -Math.expm1(-seconds / tau);
    this.effort = clamp(old + (target - old) * delta, 0, 1);
    // Exact phase integral for a constant input over this render interval.
    const integrated = target * seconds + (old - target) * tau * delta;
    this.phase = (this.phase + 0.36 * seconds + 0.60 * integrated) % 1;
    // The existing clip handles swimming, jumping, crouching and active shaking.
    // Re-enter the additive layer gradually; do not fight the authored motion.
    if (bear.mode !== 'ice' || bear.charge >= 0 || !quiet) {
      this.gain = 0;
      return;
    }
    this.gain = Math.min(1, this.gain + seconds * 4);
    const slow = 1 - clamp(moving / pace.walkSpeed, 0, 1);
    // Short inspiration and longer expiration, with zero slopes at endpoints.
    const u = this.phase < 0.36 ? this.phase / 0.36 : (1 - this.phase) / 0.64;
    const pulse = u * u * (3 - 2 * u) * this.effort * this.gain * slow;
    // Local Y is along the downward belly bone. The slight radial expansion
    // follows the same skinned surface (and its coat), without new geometry.
    belly.scale.set(this.rest.x * (1 + 0.012 * pulse), this.rest.y * (1 + 0.028 * pulse), this.rest.z * (1 + 0.012 * pulse));
  }
}
