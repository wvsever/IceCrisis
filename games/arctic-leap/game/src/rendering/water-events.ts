import { swimWake } from '../feedback/swim-wake';
import { DT } from '../simulation/constants';
import { fishPose, type Course } from '../simulation/course';
import type { Vec3 } from '../simulation/math';
import type { Bear, GameState } from '../simulation/simulation';

/** Something that moves the water in one tick: speed in metres per second given to the surface in the middle of a round spot, and foam left there. */
export interface WaterPush { readonly x: number; readonly z: number; readonly radius: number; readonly push: number; readonly foam: number }

/** So many of them can act in one tick; what the bear does comes before the fish. */
export const PUSHES = 8;

/** Seconds from one stroke of a paw to the next, and how much slower they are when it only treads water. */
const STROKE = 0.34, TREAD = 0.5;
/** The water heaves as the bear throws itself onto the edge, and where its hind legs kick: seconds from the start of the climb, metres behind it and to the side, push and radius. */
const HEAVES = [[0.10, 0.10, 0, -5.0, 0.62, 0.30], [0.32, 0.40, 0.14, -3.0, 0.36, 0.20], [0.54, 0.34, -0.14, -3.0, 0.36, 0.20]] as const;
/** For so many seconds of the climb water pours off the coat, in drops with this many ticks between them. */
const POURING = 1.4, DROP_TICKS = 4;

/** Fraction that looks random but is the same for the same tick. */
const scatter = (n: number) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };

type Seen = Pick<Bear, 'mode' | 'position'> & { climb: number };

/** What bear and fish do to the water, tick by tick. It only reads the game, and the same game gives the same pushes. */
export class WaterEvents {
  private before: Seen | null = null;
  private stroke = 0;

  constructor(private readonly course: Course) {}

  reset() { this.before = null; this.stroke = 0; }

  /** `far`: fish further away than this from the bear are left out. */
  step({ bear, tick, caught }: GameState, far = 13): WaterPush[] {
    const found: WaterPush[] = [], before = this.before, at = bear.position, time = tick * DT, ahead = { x: Math.sin(bear.yaw), z: Math.cos(bear.yaw) };
    const beside = (forward: number, left: number, radius: number, push: number, foam: number) =>
      found.push({ x: at.x + ahead.x * forward + ahead.z * left, z: at.z + ahead.z * forward - ahead.x * left, radius, push, foam });
    if (bear.mode === 'swim') {
      if (before?.mode === 'air') { beside(0, 0, 1.0, -9, 0.60); this.stroke = 0; }
      const { strength } = swimWake((before ?? bear) as Bear, bear), last = Math.floor(this.stroke);
      this.stroke += (DT / STROKE) * (TREAD + (1 - TREAD) * strength);
      const count = Math.floor(this.stroke);
      // The paws pull in turn, and the chest pushes water up in front that is missing behind.
      if (count !== last) beside(0.34, count % 2 ? 0.24 : -0.24, 0.36, -1.9 - 1.6 * strength, 0.10 + 0.08 * strength);
      if (strength > 0) { beside(0.42, 0, 0.34, 0.22 * strength, 0); beside(-0.42, 0, 0.34, -0.18 * strength, 0.010 * strength); }
    } else if (bear.mode === 'climb') {
      const now = bear.climb.time, was = before?.mode === 'climb' ? before.climb : -1;
      for (const [when, back, left, push, radius, foam] of HEAVES) if (was < when && now >= when) beside(-back, left, radius, push, foam);
      if (now < POURING && tick % DROP_TICKS === 0) beside(-0.12 - 0.4 * scatter(tick), 0.6 * scatter(tick + 0.5) - 0.3, 0.20, -1.3 * (1 - now / POURING), 0.05);
    }
    for (const fish of this.course.fish) {
      if (caught[fish.id] || found.length >= PUSHES) continue;
      const pose: Vec3 = fishPose(fish, time);
      if (Math.abs(pose.x - at.x) > far || Math.abs(pose.z - at.z) > far) continue;
      const height = fishPose(fish, time - DT).y;
      // It breaks through the surface and falls back into it.
      if (height <= 0 && pose.y > 0) found.push({ x: pose.x, z: pose.z, radius: 0.42, push: 3, foam: 0.25 });
      else if (height > 0 && pose.y <= 0) found.push({ x: pose.x, z: pose.z, radius: 0.50, push: -4.5, foam: 0.50 });
    }
    this.before = { mode: bear.mode, position: { ...at }, climb: bear.mode === 'climb' ? bear.climb.time : -1 };
    return found.slice(0, PUSHES);
  }
}
