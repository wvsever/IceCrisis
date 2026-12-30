import { floePose, toLocal, type Course } from '../simulation/course';
import { clamp, type Vec3 } from '../simulation/math';
import { edgeInfo, FLOE_SHAPES } from '../simulation/shapes';
import type { Bear } from '../simulation/simulation';

/** Share of the falling speed that the water leaves, and the bobbing that follows: radians per second and damping. */
const TAKEN = 0.45, BOB = 5.8, DAMPING = 0.5, FASTEST = 2.5;
/** Nose down per m/s of sinking, and at most, in radians. */
const NOSE = 0.2, STEEPEST = 0.5;
/** From the middle of a swimming bear to just before its nose, and how far the snow hangs over the edge that the rules use, in metres. */
const NOSE_AHEAD = 0.74, OVERHANG = 0.05;
/** Farther back than this, in metres, the bear is never drawn. */
const MOST = 0.5;
/** While a climb begins, seconds in which the bear moves from where it was drawn to where the clip expects it: the paws hold the edge at 0.3 s. */
const LEAVE = [0.06, 0.28] as const;

/** Height against the resting place and speed of a bear that fell in at `speed`, `t` seconds ago. */
export function plunge(speed: number, t: number): { height: number; speed: number } {
  if (t <= 0 || speed <= 0) return { height: 0, speed: 0 };
  const start = Math.min(FASTEST, speed * TAKEN), rate = BOB * Math.sqrt(1 - DAMPING * DAMPING), fade = Math.exp(-DAMPING * BOB * t), s = Math.sin(rate * t), c = Math.cos(rate * t);
  return { height: (-start / rate) * fade * s, speed: -start * fade * (c - (DAMPING * BOB / rate) * s) };
}

/** How far back a swimming bear has to be drawn so that its head does not go into the ice, in metres. */
export function roomForHead(course: Course, at: Vec3, yaw: number, time: number): number {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  let back = 0;
  for (const floe of course.floes) {
    const pose = floePose(floe, time), tip = toLocal(pose, at.x + fx * NOSE_AHEAD, at.z + fz * NOSE_AHEAD), root = toLocal(pose, at.x, at.z);
    const { outline } = FLOE_SHAPES[floe.model];
    if (edgeInfo(outline, tip.x, tip.z).inset + OVERHANG <= 0) continue;
    // The outline is convex: past any one edge is outside. Take the shortest way back that leads there.
    let out = MOST;
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]!, long = Math.hypot(b.x - a.x, b.z - a.z), nx = (a.z - b.z) / long, nz = (b.x - a.x) / long;
      const towards = ((tip.x - root.x) * nx + (tip.z - root.z) * nz) / NOSE_AHEAD;
      if (towards > 1e-3) out = Math.min(out, ((tip.x - a.x) * nx + (tip.z - a.z) * nz + OVERHANG) / towards);
    });
    back = Math.max(back, out);
  }
  return back;
}

/** Where a bear in the water is drawn against its place in the rules, which put it at its resting height at once and close against the ice. Visual only. */
export class Afloat {
  /** Metres up, metres back and radians nose down. */
  height = 0; back = 0; pitch = 0;
  private falling = 0;
  private kept = 0;
  private since = -Infinity;
  private mode: Bear['mode'] = 'ice';

  snapshot() {
    return { height: this.height, back: this.back, pitch: this.pitch, falling: this.falling,
      kept: this.kept, since: this.since, mode: this.mode };
  }

  restore(snapshot: ReturnType<Afloat['snapshot']>) {
    const { height, back, pitch, falling, kept, since, mode } = snapshot;
    Object.assign(this, { height, back, pitch, falling, kept, since, mode });
  }

  reset() { this.height = this.back = this.pitch = this.falling = this.kept = 0; this.since = -Infinity; this.mode = 'ice'; }

  update(course: Course, bear: Bear, at: Vec3, yaw: number, time: number, seconds: number) {
    if (bear.mode === 'swim' && this.mode === 'air') this.since = time;
    if (bear.mode === 'air') this.falling = Math.max(0, -bear.velocity.y);
    this.mode = bear.mode;
    if (bear.mode !== 'swim' && bear.mode !== 'climb') { this.height = this.back = this.pitch = this.kept = 0; return; }
    const u = bear.mode === 'climb' ? clamp((bear.climb.time - LEAVE[0]) / (LEAVE[1] - LEAVE[0]), 0, 1) : 0, share = 1 - u * u * (3 - 2 * u);
    const bob = plunge(this.falling, time - this.since);
    this.height = bob.height * share;
    this.pitch = clamp(-bob.speed * NOSE, -STEEPEST / 2, STEEPEST) * share;
    if (bear.mode === 'swim') {
      const goal = roomForHead(course, at, yaw, time);
      this.kept += (goal - this.kept) * (1 - Math.exp(-Math.max(0, seconds) / (goal > this.kept ? 0.04 : 0.2)));
    }
    this.back = this.kept * share;
  }
}
