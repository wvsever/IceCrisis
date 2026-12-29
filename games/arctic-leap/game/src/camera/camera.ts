import { PerspectiveCamera, Vector3 } from 'three';
import type { CameraProfile } from './profiles';
import { JUMP } from '../simulation/constants';
import { clamp, lerp, wrapAngle, type Vec3 } from '../simulation/math';
import type { BearMode, JumpPrediction } from '../simulation/simulation';

const SHOULDER = 0.9;
const MAX_YAW_LAG = 0.10;
/** From right behind, a stretched bear looks like one that stands up. While there is nothing to aim, the camera swings this far to its side, in radians. */
const SWING: Readonly<Record<BearMode, number>> = { ice: 0, air: 0.46, swim: 0.24, climb: 0.62 };
const blend = (seconds: number, rate: number) => 1 - Math.exp(-seconds * rate);

export interface CameraContext {
  mode: BearMode;
  prediction?: JumpPrediction | null;
  reducedMotion?: boolean;
}

/** Off the ice the camera sinks to this share of its angle above the bear. */
const LOW = 0.8;

/** Keep the same vertical FOV while protecting horizontal room on narrow displays. */
const narrowFraming = (aspect: number) => clamp(1 / Math.sqrt(Math.max(0.1, aspect)), 1, 1.65);

/** Presentation only: neither the camera nor its cached prediction controls simulation. */
export class FollowCamera {
  readonly view = new PerspectiveCamera(58, 1, 0.15, 1300);
  private readonly focus = new Vector3();
  private readonly anticipation = new Vector3();
  private readonly desired = new Vector3();
  private placed = false;
  private yaw = 0;
  private distance = 5.4;
  private elevation = 0.45;
  private swing = 0;
  private landing: Vec3 | null = null;

  constructor(readonly profile: CameraProfile = 'auto') {}

  /** The exact release prediction is retained only for the current flight. */
  release(jump: JumpPrediction | null) {
    this.landing = jump && jump.verdict !== 'water' ? { ...jump.end } : null;
  }

  reset() {
    this.placed = false;
    this.landing = null;
    this.swing = 0;
    this.anticipation.set(0, 0, 0);
  }

  update(target: Vec3, yaw: number, launchAngle: number, seconds: number, context: CameraContext = { mode: 'ice' }) {
    const dt = clamp(seconds, 0, 0.1);
    // Pause/resizes must not advance any camera state; initial placement is still required.
    if (this.placed && dt === 0) return;
    const first = !this.placed, reduced = this.profile === 'steady' || !!context.reducedMotion;
    const aiming = context.mode === 'ice' && !!context.prediction;
    const follow = first ? 1 : blend(dt, 12), rise = first ? 1 : blend(dt, 8);
    const framing = first || reduced ? 1 : blend(dt, 5);
    this.focus.set(lerp(this.focus.x, target.x, follow), lerp(this.focus.y, target.y, rise), lerp(this.focus.z, target.z, follow));

    // The camera is allowed only a small angular lag; charging uses the real aim immediately.
    const delta = wrapAngle(yaw - this.yaw);
    this.yaw = first || reduced || aiming ? yaw : wrapAngle(yaw - clamp(delta * (1 - blend(dt, 18)), -MAX_YAW_LAG, MAX_YAW_LAG));
    const u = clamp((launchAngle - JUMP.minAngle) / (JUMP.maxAngle - JUMP.minAngle), 0, 1);
    const baseDistance = reduced ? 5.4 : context.mode === 'air' ? 4.9 : aiming ? 5.4 : context.mode === 'swim' ? 4.2 : context.mode === 'climb' ? 3.8 : 4.6;
    const distance = baseDistance * (this.profile === 'wide' ? 1.22 : 1);
    // Wide preserves the original lens and gains room through distance, not distortion.
    const fov = reduced ? 58 : context.mode === 'air' || aiming ? 58 : 55;
    this.distance = lerp(this.distance, distance, framing);
    this.elevation = lerp(this.elevation, reduced ? 0.48 : lerp(0.62, 0.3, u) * (context.mode === 'ice' ? 1 : LOW), framing);
    // Slower to the side than back: the view has to be behind the aim again before the next jump.
    const swing = reduced ? 0 : SWING[context.mode];
    this.swing = first || reduced ? swing : lerp(this.swing, swing, blend(dt, aiming ? 14 : context.mode === 'ice' ? 5 : 3.5));
    const nextFov = lerp(this.view.fov, fov, framing);
    if (Math.abs(nextFov - this.view.fov) > 0.001) {
      this.view.fov = nextFov;
      this.view.updateProjectionMatrix();
    }

    if (context.mode !== 'air') this.landing = null;
    const predicted = aiming && context.prediction!.verdict !== 'water' ? context.prediction!.end : context.mode === 'air' ? this.landing : null;
    this.desired.set(0, 0, 0);
    if (predicted && !reduced) {
      const dx = predicted.x - target.x, dz = predicted.z - target.z;
      // Do not turn the camera to a target behind the player or obscure the immediate aim.
      if (dx * Math.sin(yaw) + dz * Math.cos(yaw) > 0) {
        this.desired.set(dx * 0.18, 0, dz * 0.18).clampLength(0, 0.85);
        // During descent, keep the actual landing level in view rather than staring at the sky.
        if (context.mode === 'air') this.desired.y = clamp((predicted.y - target.y) * 0.2, -0.65, 0.15);
      }
    }
    this.anticipation.lerp(this.desired, framing);

    const distanceForViewport = this.distance * narrowFraming(this.view.aspect);
    const shoulder = SHOULDER * clamp(this.view.aspect, 0.4, 1);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), back = distanceForViewport * Math.cos(this.elevation);
    const x = this.focus.x + fz * shoulder, z = this.focus.z - fx * shoulder;
    const orbit = this.yaw - this.swing;
    this.view.position.set(x - Math.sin(orbit) * back, this.focus.y + 0.6 + distanceForViewport * Math.sin(this.elevation), z - Math.cos(orbit) * back);
    this.view.lookAt(x + fx * 1.8 + this.anticipation.x, this.focus.y + 0.6 + this.anticipation.y, z + fz * 1.8 + this.anticipation.z);
    this.placed = true;
  }

  resize(width: number, height: number) {
    this.view.aspect = Math.max(1, width) / Math.max(1, height);
    this.view.updateProjectionMatrix();
  }
}
