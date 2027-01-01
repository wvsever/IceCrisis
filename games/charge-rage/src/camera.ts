/** Where the picture is taken from: behind the truck, high over the yard, or beside it for the menu. */
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { turn } from '../../../arctic-engine/core/angles.ts';
import { Shake } from '../../../arctic-engine/camera/shake.ts';
import { speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import type { Shown } from './view/truck.ts';

export const VIEWS = ['behind', 'high'] as const; export type ViewName = (typeof VIEWS)[number];
const aim = new Vector3(), { lerp, clamp } = MathUtils;
export class YardCamera {
  view: ViewName = 'behind'; private yaw = 0; private high = 0; private cut = true; private time = 0; private readonly shake = new Shake({ most: 1, fade: 2.6, reach: 0.14, pace: [51, 67] });
  private readonly camera: PerspectiveCamera; private readonly height: (x: number, z: number) => number; private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(camera: PerspectiveCamera, height: (x: number, z: number) => number) { this.camera = camera; this.height = height; }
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
  /** From a place beside the yard, for the menu. `right`: how far to the right of the middle the truck is kept. */
  watch(at: Shown, place: { x: number; z: number }, right: number) {
    const { camera } = this, far = Math.hypot(at.x - place.x, at.z - place.z), fov = clamp(1300 / Math.max(20, far), 30, 58); camera.fov = lerp(camera.fov, fov, this.cut ? 1 : 0.04); this.cut = false; camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0); camera.position.set(place.x, this.height(place.x, place.z) + 2.6, place.z); aim.set(at.x, at.y + 0.8, at.z); camera.lookAt(aim); camera.rotateY((right * camera.fov * Math.PI) / 180);
  }
}
