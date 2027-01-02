/** Where the picture is taken from: behind the truck, high over the yard, or from the roof of the office for the menu. */
import { Euler, MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { turn } from '../../../arctic-engine/core/angles.ts';
import { Shake } from '../../../arctic-engine/camera/shake.ts';
import { speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import { eased, flightAt, roofFor } from './flight.ts';
import type { Shown } from './view/truck.ts';

export const VIEWS = ['behind', 'high'] as const; export type ViewName = (typeof VIEWS)[number];
/** How wide the picture from the roof is, in degrees. */ const ROOF = 55;
const aim = new Vector3(), angles = new Euler(0, 0, 0, 'YXZ'), { lerp, clamp } = MathUtils;
export class YardCamera {
  view: ViewName = 'behind'; private yaw = 0; private high = 0; private cut = true; private time = 0; private readonly shake = new Shake({ most: 1, fade: 2.6, reach: 0.14, pace: [51, 67] });
  private readonly camera: PerspectiveCamera; private readonly height: (x: number, z: number) => number; private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(camera: PerspectiveCamera, height: (x: number, z: number) => number) { this.camera = camera; this.height = height; }
  private readonly left = { position: new Vector3(), angles: new Euler(0, 0, 0, 'YXZ') };
  /** The next picture does not follow from the last. */
  jump() { this.cut = true; this.shake.stop(); }
  follow(at: Shown, car: Car, seconds: number, hit: number) {
    const { camera } = this, speed = speedOf(car); this.time += seconds; if (hit > 1.5) this.shake.add(hit / 7); const [sx, sy] = this.calm.matches ? [0, 0] : this.shake.step(seconds, this.time), above = this.view === 'high', fov = above ? 52 : 58;
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
    // It turns slower than the truck, so that in a donut the truck shows its side and whoever watches does not get dizzy.
    const goes = speed > 2 ? Math.atan2(car.vx, car.vz) : at.yaw, want = at.yaw + clamp(turn(goes - at.yaw), -0.9, 0.9) * 0.6 * clamp((speed - 2) / 4, 0, 1);
    if (this.cut) { this.yaw = at.yaw; this.high = at.y; this.cut = false; } else { this.yaw += turn(want - this.yaw) * (1 - Math.exp(-seconds * (above ? 0.9 : 3.2))); this.high = lerp(this.high, at.y, 1 - Math.exp(-seconds * 6)); }
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), back = above ? 15 : 8.4, x = at.x - s * back, z = at.z - c * back; camera.up.set(0, 1, 0); camera.position.set(x + sx, Math.max(this.high + (above ? 10 : 2.9), this.height(x, z) + 1) + sy, z);
    aim.set(at.x + s * 3, this.high + (above ? 0 : 0.95), at.z + c * 3); camera.lookAt(aim);
  }
  /** For the menu, from the roof of the office: the bear that cooks on the terrace, and the truck that waits in the yard. `right`: how far to the right the picture is moved, in parts of its height, for a menu on the left. */
  roof(at: Shown, time: number, right: number) {
    const { camera } = this, { from, to } = roofFor(at.x), sway = this.calm.matches ? 0 : Math.sin(time * 0.22) * 0.35; camera.fov = ROOF; camera.updateProjectionMatrix(); camera.position.set(from[0] + sway, from[1] + sway * 0.3, from[2]); this.cut = true;
    camera.up.set(0, 1, 0); aim.set(...to); camera.lookAt(aim); angles.setFromQuaternion(camera.quaternion); angles.y += Math.atan(right * 2 * Math.tan((ROOF * Math.PI) / 360)); camera.quaternion.setFromEuler(angles);
  }
  /** Remembers where the menu looked from. False if whoever plays wants little movement. */
  leave() { const { camera } = this; this.left.position.copy(camera.position); this.left.angles.setFromQuaternion(camera.quaternion); return !this.calm.matches; }
  /** From there over the terrace to the place behind the truck, which `follow` has just set. `part`: how much of the time is over. */
  fly(part: number, at: Shown) {
    const { camera, left } = this, k = eased(part), end = camera.position, [x, y, z] = flightAt(k, left.position.toArray(), end.toArray(), at.yaw), fov = camera.fov, rest = angles.setFromQuaternion(camera.quaternion).x, last = angles.y; camera.position.set(x, y, z);
    // First it looks at the cook, soon at the truck, and in the end the way it does behind the truck.
    aim.set(at.x, at.y + 0.8, at.z); camera.lookAt(aim); angles.setFromQuaternion(camera.quaternion); const near = MathUtils.smoothstep(part, 0.55, 1), to = MathUtils.smoothstep(part, 0.08, 0.62), yaw = angles.y + turn(last - angles.y) * near, pitch = lerp(angles.x, rest, near);
    angles.set(lerp(left.angles.x, pitch, to), left.angles.y + turn(yaw - left.angles.y) * to, 0); camera.quaternion.setFromEuler(angles); camera.fov = lerp(ROOF, fov, k); camera.updateProjectionMatrix();
  }
}
