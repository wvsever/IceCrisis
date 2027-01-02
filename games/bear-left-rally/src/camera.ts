/** Where the picture is taken from: behind the car, on its bonnet, or beside the road. */
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { turn } from '../../../arctic-engine/core/angles.ts';
import { Shake } from '../../../arctic-engine/camera/shake.ts';
import { speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import type { Shown } from './view/car.ts';

export const VIEWS = ['behind', 'bonnet'] as const; export type ViewName = (typeof VIEWS)[number];
const aim = new Vector3(), { lerp, clamp } = MathUtils;
export class RallyCamera {
  view: ViewName = 'behind'; private yaw = 0; private high = 0; private cut = true; private time = 0; private readonly shake = new Shake({ most: 1, fade: 2.6, reach: 0.12, pace: [51, 67] });
  private readonly camera: PerspectiveCamera; private readonly height: (x: number, z: number) => number; private readonly free: (x: number, z: number) => boolean; private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** `free`: whether the eye can be at a place, and not in the rock beside a tunnel. */
  constructor(camera: PerspectiveCamera, height: (x: number, z: number) => number, free: (x: number, z: number) => boolean = () => true) { this.camera = camera; this.height = height; this.free = free; }
  /** The next picture does not follow from the last. */
  jump() { this.cut = true; this.shake.stop(); }
  follow(at: Shown, car: Car, seconds: number) {
    const { camera } = this, speed = speedOf(car), fast = clamp(speed / 45, 0, 1); this.time += seconds;
    if (car.hit > 2) this.shake.add(car.hit / 7); const [sx, sy] = this.calm.matches ? [0, 0] : this.shake.step(seconds, this.time), fov = (this.view === 'bonnet' ? 68 : 56) + fast * 11;
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
    // Looks where the car goes more than where its nose points, so that a slide shows its side.
    const goes = speed > 3 ? Math.atan2(car.vx, car.vz) : at.yaw, off = clamp(turn(goes - at.yaw), -0.9, 0.9), want = at.yaw + off * 0.4 * clamp((speed - 3) / 6, 0, 1);
    if (this.cut) { this.yaw = at.yaw; this.high = at.y; this.cut = false; } else { this.yaw += turn(want - this.yaw) * (1 - Math.exp(-seconds * 11)); this.high = lerp(this.high, at.y, 1 - Math.exp(-seconds * 9)); }
    camera.up.set(0, 1, 0);
    if (this.view === 'bonnet') {
      const s = Math.sin(at.yaw), c = Math.cos(at.yaw), up = Math.sin(at.pitch); camera.position.set(at.x + s * 0.35 + sx * 0.3, at.y + 0.74 + up * 0.35 + sy * 0.3, at.z + c * 0.35);
      aim.set(camera.position.x + s * 10, camera.position.y + up * 10 - 0.9, camera.position.z + c * 10); camera.lookAt(aim); camera.rotateZ(turn(at.roll) * 0.8); return;
    }
    // High enough to see the road over the roof, and the bend after it.
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), whole = 6.1 + fast * 1.1; let back = whole; while (back > 2.2 && !this.free(at.x - s * back, at.z - c * back)) back -= 0.3; const x = at.x - s * back, z = at.z - c * back; camera.position.set(x + sx, Math.max(this.high + 2.15, this.height(x, z) + 0.7) + sy, z);
    aim.set(at.x + s * 9, this.high + 0.35, at.z + c * 9); camera.lookAt(aim);
  }
  /** From a place beside the road, `up` metres over the snow, for the menu and the film: it looks at the car as it passes. */
  watch(at: Shown, place: { x: number; z: number }, right: number, up = 1.7) {
    const { camera } = this, far = Math.hypot(at.x - place.x, at.z - place.z), fov = clamp(1500 / Math.max(20, far), 22, 58); camera.fov = lerp(camera.fov, fov, this.cut ? 1 : 0.06); this.cut = false; camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0); camera.position.set(place.x, this.height(place.x, place.z) + up, place.z); aim.set(at.x, at.y + 0.3, at.z); camera.lookAt(aim); camera.rotateY(right * (camera.fov * Math.PI) / 180);
  }
}
