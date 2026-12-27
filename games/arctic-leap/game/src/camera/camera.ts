import { PerspectiveCamera, Vector3 } from 'three';
import { JUMP } from '../simulation/constants';
import { clamp, lerp, type Vec3 } from '../simulation/math';

const DISTANCE = 5.4;
/** The view sits over the bear's left shoulder, so the bear does not hide the fish it jumps at. */
const SHOULDER = 0.9;

/** Elevated third-person view behind the aim direction. A flatter jump is seen from higher up. */
export class FollowCamera {
  readonly view = new PerspectiveCamera(58, 1, 0.15, 1300);
  private readonly focus = new Vector3();
  private placed = false;

  update(target: Vec3, yaw: number, launchAngle: number, seconds: number) {
    const follow = this.placed ? 1 - Math.exp(-seconds * 12) : 1, rise = this.placed ? 1 - Math.exp(-seconds * 4) : 1;
    this.placed = true;
    this.focus.set(lerp(this.focus.x, target.x, follow), lerp(this.focus.y, target.y * 0.6, rise), lerp(this.focus.z, target.z, follow));
    const u = clamp((launchAngle - JUMP.minAngle) / (JUMP.maxAngle - JUMP.minAngle), 0, 1);
    const elevation = lerp(0.62, 0.3, u), fx = Math.sin(yaw), fz = Math.cos(yaw), back = DISTANCE * Math.cos(elevation);
    const x = this.focus.x + fz * SHOULDER, z = this.focus.z - fx * SHOULDER;
    this.view.position.set(x - fx * back, this.focus.y + 0.6 + DISTANCE * Math.sin(elevation), z - fz * back);
    this.view.lookAt(x + fx * 1.8, this.focus.y + 0.6, z + fz * 1.8);
  }

  resize(width: number, height: number) {
    this.view.aspect = width / Math.max(1, height);
    this.view.updateProjectionMatrix();
  }
}
