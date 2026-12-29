import { BEAR, DT, JUMP, RECOVERY } from '../simulation/constants';
import { fishPose, type Course } from '../simulation/course';
import type { Point, Vec3 } from '../simulation/math';
import type { Bear, GameState, JumpPrediction } from '../simulation/simulation';
import { swimWake, type SwimWake } from './swim-wake';

export type Paw = 'FL' | 'FR' | 'HL' | 'HR';

/**
 * Everything that effects and sound react to. One list, so that a splash is seen and heard at the same tick.
 * Heights and speeds are in metres and metres per second. `floe` is the floe that carries the position.
 */
export type Moment =
  | { type: 'step'; position: Vec3; yaw: number; paw: Paw; floe: number; running: boolean }
  /** A forepaw reaches the water ahead of the bear and pulls. */
  | { type: 'stroke'; position: Vec3; yaw: number; paw?: 'FL' | 'FR'; wake?: SwimWake }
  | { type: 'charge-start' | 'charge-full' | 'charge-cancel' }
  | { type: 'landing-safe' }
  | { type: 'launch'; position: Vec3; yaw: number; floe: number; speed: number }
  | { type: 'land'; position: Vec3; yaw: number; floe: number; speed: number; inset: number }
  | { type: 'splash'; position: Vec3; speed: number }
  /** Climbing out begins, and ends with the bear standing on the ice. */
  | { type: 'climb' | 'climbed'; position: Vec3; yaw: number; floe: number }
  | { type: 'fish-cue' | 'fish-out' | 'fish-in'; position: Vec3; fish: number }
  | { type: 'snap' | 'snap-missed' }
  | { type: 'catch'; position: Vec3; fish: number; points: number }
  | { type: 'streak-lost' | 'energy-low' }
  | { type: 'end'; arrived: boolean };

export type MomentType = Moment['type'];

/** Share of full energy below which the player is warned. */
export const LOW_ENERGY = 0.35;

/** Metres covered by one loop of the factory clips at the speed they were made for. */
const WALK_STRIDE = BEAR.walkSpeed * (26 / 24), RUN_STRIDE = BEAR.runSpeed * (13 / 24);
/** When in the stride each paw comes down, and how far ahead of its resting place, as in the factory's `walk` and `run`. */
const GAIT = {
  walk: { ahead: 0.16, down: { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 } },
  run: { ahead: 0.215, down: { HL: 0, HR: 0.09, FL: 0.40, FR: 0.49 } },
} as const;
/** Where the paws stand at rest, from the factory skeleton. */
const PAWS: Record<Paw, Point> = { FL: { x: 0.12, z: 0.23 }, FR: { x: -0.12, z: 0.23 }, HL: { x: 0.12, z: -0.18 }, HR: { x: -0.12, z: -0.18 } };
/** Two strokes per loop of the factory's `swim`, which runs on game time. The left forepaw comes down this share of a stroke before the loop starts again. */
const STROKE = 32 / 24 / 2, REACH = 0.06;
/** Strokes begun at a tick: even ones are the left forepaw's. */
const strokes = (tick: number) => Math.floor((tick * DT) / STROKE + REACH);

/** How much of a stride the bear completes at this speed. */
export function strideOver(speed: number, seconds: number): number {
  const fast = Math.min(1, Math.max(0, (speed - BEAR.walkSpeed) / (BEAR.runSpeed - BEAR.walkSpeed)));
  return (speed * seconds) / (WALK_STRIDE + (RUN_STRIDE - WALK_STRIDE) * fast);
}

/** Actual speed relative to the supporting ice after edge correction, in m/s.
 * A discontinuity larger than a legal movement + scramble tick is not a step.
 * Movement intent still gates locomotion, but never sets its visual speed.
 */
export function groundSpeed(before: Bear, bear: Bear): number {
  const requested = Math.hypot(bear.velocity.x, bear.velocity.z);
  if (before.mode !== 'ice' || bear.mode !== 'ice' || before.floe !== bear.floe || bear.charge >= 0 || requested < 0.05) return 0;
  const distance = Math.hypot(bear.local.x - before.local.x, bear.local.z - before.local.z);
  if (!Number.isFinite(distance) || distance < 1e-8 || distance > (BEAR.runSpeed + JUMP.scrambleSpeed) * DT + 1e-8) return 0;
  return distance / DT;
}

/** Phase traveled relative to the supporting ice, with actual-speed gait calibration. */
export function groundStride(before: Bear, bear: Bear): number {
  return strideOver(groundSpeed(before, bear), DT);
}

/** The root transform is interpolated between ticks; sample its gait over the
 * same interval instead of holding the end-of-tick phase for every picture.
 * The input is the unwrapped cumulative phase, so crossing a loop is smooth.
 */
export function sampleGroundStride(stride: number, speed: number, alpha: number): number {
  return Math.max(0, stride - strideOver(speed, DT) * (1 - Math.min(1, Math.max(0, alpha))));
}

/** Watches the game state and says what just happened. Reads the simulation, never changes it, and needs no browser. */
export class MomentTracker {
  /** Strides taken on ice; its fraction is the phase of the walk and run clips. */
  stride = 0;
  private before: Bear;
  private energy: number;
  private streak: number;
  /** Whether the latest snap caught something. */
  private caught = false;
  private safe = false;
  private readonly fish: { cue: boolean; out: boolean }[];

  constructor(private readonly course: Course, state: GameState) {
    this.before = structuredClone(state.bear);
    this.energy = state.energy;
    this.streak = state.score.streak;
    this.fish = course.fish.map((_, i) => this.lookAtFish(i, state.tick));
  }

  /** Call after every simulation step: the state keeps the events of one step only. */
  step(state: GameState): Moment[] {
    const { bear } = state, { before } = this, found: Moment[] = [];
    const position = () => ({ ...bear.position }), falling = Math.hypot(before.velocity.x, before.velocity.y, before.velocity.z);

    if (before.charge < 0 && bear.charge >= 0) found.push({ type: 'charge-start' });
    if (before.charge < 1 && bear.charge >= 1) found.push({ type: 'charge-full' });
    if (before.charge >= 0 && bear.charge < 0 && bear.mode === 'ice') found.push({ type: 'charge-cancel' });
    if (bear.charge < 0) this.safe = false;

    for (const event of state.events) {
      switch (event.type) {
        case 'launch': found.push({ type: 'launch', position: event.position, yaw: bear.yaw, floe: before.floe, speed: Math.hypot(bear.velocity.x, bear.velocity.y, bear.velocity.z) }); break;
        case 'land': found.push({ type: 'land', position: event.position, yaw: bear.yaw, floe: event.floe, inset: event.inset, speed: falling }); break;
        case 'splash': found.push({ type: 'splash', position: event.position, speed: falling }); break;
        case 'climb': found.push({ type: 'climb', position: event.position, yaw: bear.yaw, floe: bear.floe }); break;
        case 'catch': found.push({ type: 'catch', position: event.position, fish: event.fish, points: event.points }); break;
        case 'end': found.push({ type: 'end', arrived: event.outcome === 'arrived' }); break;
      }
    }
    if (before.mode === 'climb' && bear.mode === 'ice') found.push({ type: 'climbed', position: position(), yaw: bear.yaw, floe: bear.floe });

    // The window is set to its full length by a snap, and counts down in the same step.
    if (bear.catchTime > before.catchTime) { this.caught = false; found.push({ type: 'snap' }); }
    if (state.events.some((e) => e.type === 'catch')) this.caught = true;
    if (before.catchTime > 0 && bear.catchTime <= 0 && !this.caught) found.push({ type: 'snap-missed' });

    if (this.streak > 0 && state.score.streak === 0) found.push({ type: 'streak-lost' });
    const low = RECOVERY.energy * LOW_ENERGY;
    if (this.energy >= low && state.energy < low) found.push({ type: 'energy-low' });

    this.walk(bear, before, found);
    if (bear.mode === 'swim' && Math.hypot(bear.velocity.x, bear.velocity.z) > 0.2) {
      const stroke = strokes(state.tick);
      if (stroke > strokes(state.tick - 1)) found.push({ type: 'stroke', position: { ...bear.position, y: 0 }, yaw: bear.yaw, paw: stroke % 2 ? 'FR' : 'FL', wake: swimWake(before, bear) });
    }

    this.course.fish.forEach((fish, i) => {
      if (state.caught[i]) return;
      const was = this.fish[i]!, is = this.lookAtFish(i, state.tick);
      this.fish[i] = is;
      const report = (type: 'fish-cue' | 'fish-out' | 'fish-in') => { const { x, z } = fishPose(fish, state.tick * DT); found.push({ type, position: { x, y: 0, z }, fish: i }); };
      if (is.cue && !was.cue) report('fish-cue');
      if (is.out !== was.out) report(is.out ? 'fish-out' : 'fish-in');
    });

    this.before = structuredClone(bear);
    this.energy = state.energy;
    this.streak = state.score.streak;
    return found;
  }

  /** Call with each new preview: says once per charge when the landing has become safe, and again after it was lost. */
  aim(preview: JumpPrediction | null): Moment[] {
    const safe = preview?.verdict === 'safe', found: Moment[] = safe && !this.safe ? [{ type: 'landing-safe' }] : [];
    this.safe = safe;
    return found;
  }

  private lookAtFish(i: number, tick: number) {
    const pose = fishPose(this.course.fish[i]!, tick * DT);
    return { cue: pose.phase === 'cue', out: pose.phase === 'leap' && pose.y > 0 };
  }

  private walk(bear: Bear, before: Bear, found: Moment[]) {
    const speed = groundSpeed(before, bear);
    const advance = strideOver(speed, DT);
    if (advance <= 0) return;
    const from = this.stride, running = speed > (BEAR.walkSpeed + BEAR.runSpeed) / 2, gait = running ? GAIT.run : GAIT.walk;
    this.stride += advance;
    const sin = Math.sin(bear.yaw), cos = Math.cos(bear.yaw);
    for (const paw of ['FL', 'FR', 'HL', 'HR'] as const) {
      if (Math.floor(this.stride - gait.down[paw]) === Math.floor(from - gait.down[paw])) continue;
      const { x, z } = PAWS[paw], ahead = z + gait.ahead;
      found.push({ type: 'step', paw, running, yaw: bear.yaw, floe: bear.floe,
        position: { x: bear.position.x + x * cos + ahead * sin, y: bear.position.y, z: bear.position.z - x * sin + ahead * cos } });
    }
  }
}
