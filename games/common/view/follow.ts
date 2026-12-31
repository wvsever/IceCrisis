/** The camera. It stays behind a bear, and turns after it only when nobody turns it. */
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { Pose } from '../net/pilot.ts';
import type { Walker } from '../sim/walker.ts';
import type { Actor } from './game.ts';
import type { Input } from './input.ts';

const { clamp, damp } = MathUtils;
const LOW = -0.05, HIGH = 1.2, PITCH = 0.32, FAR = 7.4;
/** The short way round from one heading to another. */
const between = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Follow {
  yaw = 0; pitch = PITCH; /** Seconds for which it does not turn by itself. */ free = 0; /** The bear that is watched. */ watched = 0; /** Jumps to its place in the next picture. */ fresh = true;
  /** What it looks at. */ readonly focus = new Vector3();
  private readonly camera: PerspectiveCamera; private readonly eye = new Vector3(); private readonly aim = new Vector3();
  constructor(camera: PerspectiveCamera) { this.camera = camera; }

  turn(x: number, y: number) { this.yaw -= x; this.pitch = clamp(this.pitch + y, LOW, HIGH); }
  watch(n: number) { this.watched = n; this.fresh = true; }
  /** On to the next of the first `count` bears that can be seen. */
  next(step: number, all: readonly Actor[], count: number) { for (let k = 1; k <= count; k++) { const n = (this.watched + step * k + count * k) % count; if (all[n] && !all[n].hidden) { this.watch(n); return; } } }

  behind(p: Pose, w: Walker, own: boolean, input: Input, seconds: number) {
    const { camera, focus, eye, aim } = this, rate = input.either('ArrowLeft', 'ArrowRight') * 2.1 * seconds, up = input.either('ArrowUp', 'ArrowDown') * 1.1 * seconds;
    if (rate || up) { this.turn(-rate, up); this.free = 1.2; } this.free -= seconds;
    if (this.fresh) { this.yaw = p.yaw; this.pitch = PITCH; }
    if (input.on('KeyC') || !own) this.yaw += between(this.yaw, p.yaw) * (1 - Math.exp(-4 * seconds)); else if (this.free < 0 && Math.hypot(w.vx, w.vz) > 1.5) { const d = between(this.yaw, p.yaw); if (Math.abs(d) < 2.2) this.yaw += d * (1 - Math.exp(-0.8 * seconds)); }
    const { yaw, pitch } = this; aim.set(p.x, Math.max(0.2, p.y * 0.45 + 0.3) + 1.05, p.z); eye.set(aim.x - Math.sin(yaw) * Math.cos(pitch) * FAR, Math.max(0.75, aim.y + Math.sin(pitch) * FAR), aim.z - Math.cos(yaw) * Math.cos(pitch) * FAR);
    if (this.fresh || focus.distanceTo(aim) > 30) { camera.position.copy(eye); focus.copy(aim); this.fresh = false; } else { const k = 1 - Math.exp(-14 * seconds); focus.lerp(aim, k); camera.position.lerp(eye, k); camera.position.y = damp(camera.position.y, eye.y, 8, seconds); }
    camera.lookAt(focus.x + Math.sin(yaw) * 1.5, focus.y, focus.z + Math.cos(yaw) * 1.5); camera.rotateY(0);
  }
  /** Slowly around a place, behind the menu. */
  around(l: { at: Vector3; far: number; high: number }, now: number, calm: boolean) {
    const a = 0.6 + (calm ? 0 : now * 0.03); this.camera.position.set(l.at.x + Math.sin(a) * l.far, l.high, l.at.z + Math.cos(a) * l.far); this.camera.lookAt(l.at); this.focus.copy(l.at); this.fresh = true;
  }
  /** Held still, for pictures to compare. */
  hold(eye: readonly [number, number, number], at: readonly [number, number, number], fov = 58) { this.camera.position.set(...eye); this.focus.set(...at); this.camera.lookAt(this.focus); this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
}
