import { Vector3 } from 'three';
import { FISH, GRAVITY } from '../simulation/constants';
import { fishPose, type Fish } from '../simulation/course';
import type { Vec3 } from '../simulation/math';
import { FISH_LENGTH } from '../simulation/shapes';
import type { Limb } from '../../../../../arctic-engine/creatures/body.ts';

/** Half the height of a fish with its fins, and a little air. */
const GIRTH = 0.095;
/** Seconds per step, the steps in which a fish begins its detour, and those that it takes into account when it chooses a side. */
const STEP = 0.035, STEPS = 12, FORESIGHT = 22;
/** Seconds in which it returns to its own path. */
const RETURN = 0.26;
/** A fish never leaves its path further than this: the rules still find it on that path. */
export const MOST = 0.7;
/** Directions that a fish tries for its detour. */
const SIDES = 12;
/** Nothing further away than this can be touched soon. */
const NEAR = 2.6;
/** The leap clip tilts the fish by this share of the slope of its path. */
const TILT = 0.4;
/** Points along the fish, from tail to nose, as shares of its length. */
const POINTS = [-0.5, -0.17, 0.17, 0.5];

const point = new Vector3(), line = new Vector3(), out = new Vector3();

/** Distance from a point to the surface of the nearest limb, negative inside. */
function clearance(at: Vector3, limbs: readonly Limb[]): number {
  let least = Infinity;
  for (const { a, b, radius } of limbs) {
    line.subVectors(b, a);
    const length = line.lengthSq(), u = length > 0 ? Math.min(1, Math.max(0, out.subVectors(at, a).dot(line) / length)) : 0;
    out.subVectors(at, a).addScaledVector(line, -u);
    least = Math.min(least, out.length() - radius);
  }
  return least;
}

/**
 * Draws a leaping fish around the bear instead of through it. A fish sees the bear coming, bends its leap just far enough and then
 * returns to its own path. Only the picture changes: a catch is still decided on the path of the rules, never by this.
 */
export class FishDodge {
  readonly offset = new Vector3();
  private readonly side = new Vector3();
  private far = 0;
  private readonly fish = Array.from({ length: (FORESIGHT + 1) * POINTS.length }, () => new Vector3());
  private readonly way = new Vector3();
  private readonly best = new Vector3();

  reset() { this.far = 0; this.offset.set(0, 0, 0); }

  /** `velocity` is that of the bear; `falling` when nothing holds it up; `height` as in `lowered`. */
  update(fish: Fish, time: number, limbs: readonly Limb[], velocity: Vec3, falling: boolean, seconds: number, height = 1): Vector3 {
    const now = fishPose(fish, time), near = limbs[0]!.a.distanceToSquared(point.set(now.x, lowered(now.y, height), now.z)) < NEAR * NEAR;
    this.far *= Math.exp(-Math.max(0, seconds) / RETURN);
    if (!near) this.far = this.far < 0.002 ? 0 : this.far;
    else {
      // The fish as the bear sees it: its path minus the movement of the bear.
      for (let i = 0; i <= FORESIGHT; i++) {
        const s = i * STEP, p = fishPose(fish, time + s), tilt = p.pitch * TILT, flat = Math.cos(tilt) * FISH_LENGTH;
        POINTS.forEach((share, k) => this.fish[i * POINTS.length + k]!.set(
          p.x + Math.sin(p.yaw) * flat * share - velocity.x * s,
          lowered(p.y, height) + Math.sin(tilt) * FISH_LENGTH * share - velocity.y * s + (falling ? (GRAVITY * s * s) / 2 : 0),
          p.z + Math.cos(p.yaw) * flat * share - velocity.z * s));
      }
      if (this.far < 0.002) { this.far = 0; if (!this.chooseSide(limbs)) { this.offset.set(0, 0, 0); return this.offset; } }
      for (let i = 0; i < STEPS; i++) {
        const u = 1 - i / STEPS;
        this.far = Math.max(this.far, this.needed(i, limbs) * u * u * (3 - 2 * u));
      }
    }
    return this.offset.copy(this.side).multiplyScalar(this.far);
  }

  /** The side on which the fish passes: where the smallest detour is enough. */
  private chooseSide(limbs: readonly Limb[]): boolean {
    let least = Infinity;
    for (let i = 0; i < STEPS * POINTS.length; i++) least = Math.min(least, clearance(this.fish[i]!, limbs));
    if (least >= GIRTH) return false;
    const way = this.way.subVectors(this.fish[FORESIGHT * POINTS.length + 1]!, this.fish[1]!);
    // Seen from above, fish and bear meet along a straight line, however their heights change: a side square to it stays free.
    way.y = 0;
    if (way.lengthSq() < 1e-6) way.set(0, 0, 1);
    way.normalize();
    let best = Infinity;
    for (let turn = 0; turn < SIDES; turn++) {
      const angle = (2 * Math.PI * turn) / SIDES;
      this.side.set(way.z * Math.cos(angle), Math.sin(angle), -way.x * Math.cos(angle));
      let far = 0;
      for (let i = 0; i <= FORESIGHT && far < best; i++) far = Math.max(far, this.needed(i, limbs));
      if (far < best) { best = far; this.best.copy(this.side); }
    }
    this.side.copy(this.best);
    return true;
  }

  /** How far to the chosen side the whole fish is free of the bear, `step` steps from now. */
  private needed(step: number, limbs: readonly Limb[]): number {
    let far = 0;
    for (let i = 0; i < 60 && far < MOST; i++) {
      let least = Infinity;
      for (let k = 0; k < POINTS.length; k++) least = Math.min(least, clearance(point.copy(this.fish[step * POINTS.length + k]!).addScaledVector(this.side, far), limbs));
      if (least >= GIRTH - 1e-3) break;
      far += Math.max(0.012, GIRTH - least);
    }
    return Math.min(far, MOST);
  }
}

/** Share of its height that a fish leaps in a gap that the bear has left behind. */
const LOW = 0.35;
/** Height above the water of a fish that leaps `height` times as high. Under water nothing changes, so it breaks the surface at the same moment. */
export const lowered = (y: number, height: number) => (y > 0 ? y * height : y);
/**
 * How high a fish leaps, as a share. Behind the back of a bear on the ice it would cross the view of the bear at its full height, as if it went
 * through it. It changes under water, never during a leap; only a bear that jumps gets the true path back at once, because then it can catch it.
 */
export function leapHeight(current: number, passed: boolean, leaping: boolean, flying: boolean, seconds: number): number {
  if (flying) return Math.min(1, current + Math.max(0, seconds) / 0.25);
  return leaping ? current : passed ? LOW : 1;
}

/** Seconds in which a caught fish goes from where it was drawn into the mouth. */
export const GULP = 0.18;
/** How far in front of the mouth it passes, in metres: most are caught below the chin, and must not go through the chest. */
const FRONT = 0.45;
/** Where a caught fish is after `seconds`, on a curve from `from` to the mouth of a bear that faces `yaw`. */
export function gulp(from: Vec3, mouth: Vec3, yaw: number, seconds: number, into: Vector3): number {
  const u = Math.min(1, Math.max(0, seconds / GULP)), rest = 1 - u;
  // Never behind the start: a fish that is already in front of the bear goes straight in.
  const ahead = Math.max(0, FRONT - Math.max(0, (from.x - mouth.x) * Math.sin(yaw) + (from.z - mouth.z) * Math.cos(yaw)));
  const bend = (a: number, over: number, b: number) => rest * rest * a + 2 * rest * u * over + u * u * b;
  into.set(bend(from.x, mouth.x + Math.sin(yaw) * ahead, mouth.x), bend(from.y, (from.y + mouth.y) / 2, mouth.y), bend(from.z, mouth.z + Math.cos(yaw) * ahead, mouth.z));
  return u;
}
/** Lets the clip of a caught fish go on from its leap to swimming, which reads as wriggling. */
export const wriggle = (seconds: number) => FISH.leapTime + Math.max(0, seconds);
