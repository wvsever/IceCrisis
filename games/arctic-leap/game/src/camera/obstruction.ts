import { Box3, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Course, FloePose } from '../simulation/course';
import { clamp, type Vec3 } from '../simulation/math';
import { FLOE_SHAPES } from '../simulation/shapes';

const AXES = ['x', 'y', 'z'] as const;
const RECOVERY_RATE = 5;

/** First entry on a finite segment, against a padded AABB. 1 means no obstruction before the endpoint.
 * The caller must handle an origin inside the expanded obstacle separately.
 */
export function clearFraction(from: Vec3, to: Vec3, box: Box3, padding: number): number {
  if (box.isEmpty()) return 1;
  let enter = 0, exit = 1;
  for (const axis of AXES) {
    const start = from[axis], delta = to[axis] - start;
    const min = box.min[axis] - padding, max = box.max[axis] + padding;
    if (Math.abs(delta) < 1e-10) {
      if (start < min || start > max) return 1;
      continue;
    }
    const a = (min - start) / delta, b = (max - start) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return 1;
  }
  return enter;
}

/** Render-only obstacle proxies; floes use the authoritative collision box at the exact drawn pose. */
export class CameraObstacles {
  private readonly local: Box3[];
  private readonly moving: Box3[];
  private readonly matrix = new Matrix4();
  readonly boxes: readonly Box3[];

  constructor(course: Course, icebergs: readonly Box3[]) {
    this.local = course.floes.map(f => {
      const { center, size } = FLOE_SHAPES[f.model].box;
      return new Box3().setFromCenterAndSize(new Vector3(...center), new Vector3(...size));
    });
    this.moving = this.local.map(() => new Box3());
    this.boxes = [...this.moving, ...icebergs.map(b => b.clone())];
  }

  update(poses: readonly FloePose[]) {
    for (let i = 0; i < this.moving.length; i++) {
      const p = poses[i]!;
      this.matrix.makeRotationY(p.yaw).setPosition(p.x, 0, p.z);
      this.moving[i]!.copy(this.local[i]!).applyMatrix4(this.matrix);
    }
  }
}

/** Independent render camera: the FollowCamera's desired pose is never overwritten.
 * Retract immediately into clear space; extend gradually only when the current segment permits it.
 */
export class CameraObstruction {
  private readonly view = new PerspectiveCamera();
  private readonly anchor = new Vector3();
  private readonly desired = new Vector3();
  private readonly original = new Quaternion();
  private fraction = 1;

  reset() { this.fraction = 1; }

  snapshot(): number { return this.fraction; }
  restore(fraction: number) { this.fraction = clamp(fraction, 0, 1); }

  resolve(source: PerspectiveCamera, hero: Vec3, boxes: readonly Box3[], seconds: number): PerspectiveCamera {
    // Bound a sphere enclosing the near-plane corners, including wide viewports.
    const halfHeight = source.near * Math.tan(source.getEffectiveFOV() * Math.PI / 360);
    const padding = Math.hypot(source.near, halfHeight, halfHeight * source.aspect) + 0.06;
    this.anchor.set(hero.x, Math.max(0.65, hero.y + 0.65), hero.z);
    const initialY = this.anchor.y;
    // If the hero anchor is already within a conservative proxy, no clear ray can begin there.
    // Raise only the sightline anchor to the top of overlapping proxies; never move the bear.
    for (let pass = 0; pass < boxes.length; pass++) {
      const before = this.anchor.y;
      for (const b of boxes) {
        if (!b.isEmpty() && this.anchor.x >= b.min.x - padding && this.anchor.x <= b.max.x + padding &&
          this.anchor.z >= b.min.z - padding && this.anchor.z <= b.max.z + padding &&
          this.anchor.y >= b.min.y - padding && this.anchor.y <= b.max.y + padding) {
          this.anchor.y = b.max.y + padding + 0.01;
        }
      }
      if (before === this.anchor.y) break;
    }
    this.desired.copy(source.position);
    // Keep the camera above the water and above an enclosing proxy in the exceptional fallback.
    this.desired.y = Math.max(this.desired.y, 0.3 + padding, this.anchor.y > initialY ? this.anchor.y : -Infinity);
    let allowed = 1;
    for (const b of boxes) allowed = Math.min(allowed, clearFraction(this.anchor, this.desired, b, padding));
    if (allowed < 1) allowed = Math.max(0, allowed - 0.002);
    const dt = clamp(seconds, 0, 0.1);
    // A paused frame must not advance recovery, even by floating-point cancellation.
    // Still retract for new obstacles or projection changes (e.g. a paused resize).
    if (allowed < this.fraction) this.fraction = allowed;
    else if (dt > 0) {
      this.fraction = Math.min(allowed, 1 - (1 - this.fraction) * Math.exp(-RECOVERY_RATE * dt));
      if (this.fraction > 0.999 && allowed === 1) this.fraction = 1;
    }
    if (this.fraction === 1 && this.desired.equals(source.position)) return source;

    this.view.copy(source, false);
    this.view.position.copy(this.anchor).lerp(this.desired, this.fraction);
    // Preserve the original aim as much as possible, centring the hero only on severe retraction.
    if (this.fraction < 1 && this.view.position.distanceToSquared(this.anchor) > 1e-8) {
      this.original.copy(source.quaternion);
      this.view.lookAt(this.anchor);
      this.view.quaternion.slerp(this.original, this.fraction);
    }
    this.view.updateMatrixWorld(true);
    return this.view;
  }
}
