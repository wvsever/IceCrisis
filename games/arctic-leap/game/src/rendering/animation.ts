import { strideOver } from '../feedback/moments';
import { AnimationMixer, Object3D, Vector3, type AnimationAction } from 'three';
import { BEAR, CATCH, FISH, RECOVERY } from '../simulation/constants';
import { clamp } from '../simulation/math';
import type { Bear } from '../simulation/simulation';

/** Seconds to blend from one clip to the next. */
const BLEND = 0.12;
/** The `land` clip needs this long to bring the fore paws down, so it starts this much before touchdown. */
export const REACH = 4 / 24;
/** In the `catch` clip the mouth is widest here. It stays open until it closes on a fish or the attempt is over. */
const OPEN = 4 / 24;
/** Seconds from stretched to gathered in a fall without a jump. */
const GATHER = 0.4;

/** Extra visual pitch only: the authored launch already contains a powerful body extension. */
export const MAX_FLIGHT_PITCH = 0.22;

/** Follow the flight tangent gently, without pitching a quadruped upright on steep jumps. */
export function flightPitch(velocity: Bear['velocity'], influence: number): number {
  const horizontal = Math.hypot(velocity.x, velocity.z);
  return clamp(-Math.atan2(velocity.y, Math.max(horizontal, 0.5)) * 0.35, -MAX_FLIGHT_PITCH, MAX_FLIGHT_PITCH) * clamp(influence, 0, 1);
}

/** Frame-rate-independent visual smoothing; zero elapsed time preserves a paused pose. */
export function smoothFlightPitch(current: number, target: number, seconds: number, settling: boolean): number {
  return target + (current - target) * Math.exp(-Math.max(0, seconds) * (settling ? 25 : 10));
}

/** The `climb` clip starts this far from its end: a bear swimming against the ice edge. */
const CLIMB_PATH = RECOVERY.bodyClearance + RECOVERY.climbInset;
/** Seconds until the fore paws of the `climb` clip hold the edge. */
const GRIP = 0.3;

/** How far ahead of its place a climbing bear is drawn. One that starts further out lunges, so its paws still meet the edge. */
export function climbLead({ mode, local, climb: { time, from, to } }: Bear): number {
  if (mode !== 'climb') return 0;
  const path = Math.hypot(to.x - from.x, to.z - from.z), left = Math.hypot(to.x - local.x, to.z - local.z), lunge = clamp(time / GRIP, 0, 1);
  return path > CLIMB_PATH ? (path - CLIMB_PATH) * (left / path) * lunge * lunge * (3 - 2 * lunge) : 0;
}

/** CPU-only clip state. No mixer, action, skeleton or renderer is shared. */
export interface ClipBlendSnapshot {
  clips: { name: string; duration: number; time: number; weight: number }[];
}

export interface BearAnimationSnapshot {
  clips: ClipBlendSnapshot;
  mode: Bear['mode'];
  flight: number;
  landed: number;
  snap: number;
  bitten: boolean;
  bites: boolean;
  stride: number;
  catchTime: number;
  sampledTime: number | undefined;
  arrival: number;
}

/** Plays factory clips at chosen times and weights. The game state decides both, so nothing can drift out of step. */
class ClipBlender {
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private readonly weights = new Map<string, number>();

  constructor(model: Object3D) {
    this.mixer = new AnimationMixer(model);
    for (const clip of model.animations) {
      const action = this.mixer.clipAction(clip);
      action.play();
      action.setEffectiveWeight(0);
      this.actions.set(clip.name, action);
      this.weights.set(clip.name, 0);
    }
  }

  length(name: string) { return this.actions.get(name)?.getClip().duration ?? 1; }

  snapshot(): ClipBlendSnapshot {
    return { clips: Array.from(this.actions, ([name, action]) => ({
      name, duration: this.length(name), time: action.time, weight: this.weights.get(name)!,
    })) };
  }

  /** Refuse mismatched asset clips rather than apply a plausible but wrong pose. */
  restore(snapshot: ClipBlendSnapshot): void {
    const byName = new Map(snapshot.clips.map(clip => [clip.name, clip]));
    if (byName.size !== snapshot.clips.length || byName.size !== this.actions.size ||
        [...this.actions].some(([name]) => {
          const clip = byName.get(name);
          return !clip || clip.duration !== this.length(name) || !Number.isFinite(clip.time) ||
            clip.time < 0 || clip.time > clip.duration || !Number.isFinite(clip.weight) ||
            clip.weight < 0 || clip.weight > 1;
        })) throw Error('recovery animation clip mismatch');
    for (const [name, action] of this.actions) {
      const clip = byName.get(name)!;
      action.time = clip.time;
      action.setEffectiveWeight(clip.weight);
      this.weights.set(name, clip.weight);
    }
    this.mixer.update(0);
  }

  /** Sets a clip's time; loops wrap around, other clips stop on their last pose. */
  at(name: string, time: number, loop = false) {
    const action = this.actions.get(name), length = this.length(name);
    if (action) action.time = loop ? ((time % length) + length) % length : clamp(time, 0, length - 1e-4);
  }

  /** Moves along a single convex blend of the current and desired poses, including on interruption. */
  show(wanted: Readonly<Record<string, number>>, seconds: number) {
    let total = 0, current = 0;
    for (const [name, weight] of this.weights) {
      total += wanted[name] ?? 0;
      current += weight;
    }
    // A missing target must not fade the visible pose to the bind pose.
    if (total > 0) {
      let distance = 0;
      for (const [name, weight] of this.weights)
        distance = Math.max(distance, Math.abs((wanted[name] ?? 0) / total - weight));
      // One shared interpolation fraction preserves the relative outgoing weights.
      // Moving at a bounded rate along this segment is invariant to subdivisions
      // while the target is unchanged. The first picture has no outgoing pose.
      const fraction = current === 0 || distance === 0 ? 1 : clamp(seconds / (BLEND * distance), 0, 1);
      for (const [name, weight] of this.weights) {
        const goal = (wanted[name] ?? 0) / total;
        this.weights.set(name, fraction === 1 ? goal : weight + (goal - weight) * fraction);
      }
    }
    for (const [name, action] of this.actions) action.setEffectiveWeight(this.weights.get(name)!);
    this.mixer.update(0);
  }
}

/** Chooses the bear's clips from the game state. */
export class BearAnimation {
  private readonly clips: ClipBlender;
  private readonly jaw: Object3D | undefined;
  private mode: Bear['mode'] = 'ice';
  /** Seconds since the bear took off, landed or snapped. */
  private flight = 0;
  private landed = Infinity;
  private snap = Infinity;
  /** The mouth has closed on a fish; `bites` holds that until the next picture. */
  private bitten = false;
  private bites = false;
  private stride = 0;
  private catchTime = 0;
  /** High-water mark of the interpolated fixed-step simulation clock. */
  private sampledTime: number | undefined;
  /** Length of the flight if it ends on ice. */
  private arrival = Infinity;

  constructor(private readonly model: Object3D) {
    this.clips = new ClipBlender(model);
    this.jaw = model.getObjectByName('jaw');
    // The skeleton moves the bear far outside the box of its resting pose.
    model.traverse((o) => { o.frustumCulled = false; });
  }

  snapshot(): BearAnimationSnapshot {
    return { clips: this.clips.snapshot(), mode: this.mode, flight: this.flight,
      landed: this.landed, snap: this.snap, bitten: this.bitten, bites: this.bites,
      stride: this.stride, catchTime: this.catchTime, sampledTime: this.sampledTime, arrival: this.arrival };
  }

  restore(snapshot: BearAnimationSnapshot): void {
    this.clips.restore(snapshot.clips);
    const { mode, flight, landed, snap, bitten, bites, stride, catchTime, sampledTime, arrival } = snapshot;
    Object.assign(this, { mode, flight, landed, snap, bitten, bites, stride, catchTime, sampledTime, arrival });
  }

  /** The bear jumps and will touch down after this many seconds; Infinity for a jump into the water. */
  release(arrival: number) { this.arrival = arrival; }

  /** The bear has caught a fish: its mouth may shut. */
  bite() { this.bites = true; }

  /** The paws reach for the ice in the last moment of a jump. */
  get reaching() { return this.mode === 'air' && this.flight > this.arrival - REACH; }

  /** Suppress additional body pitch during the authored launch and landing reach. */
  get flightPitchInfluence() {
    if (this.mode !== 'air' || this.reaching) return 0;
    return clamp((this.flight - this.clips.length('launch')) / BLEND, 0, 1);
  }

  /** `stride` counts the strides taken; without it the bear counts its own. */
  update(bear: Bear, speed: number, seconds: number, time: number, stride?: number) {
    const { clips } = this;
    // Rendering may stall, or the simulation may advance less than wall time.
    // The first observation cannot establish an earlier phase origin.
    const previousTime = this.sampledTime;
    const elapsed = previousTime === undefined ? Math.min(Math.max(0, seconds), Math.max(0, time))
      : Math.max(0, time - previousTime);
    const poseTime = Math.max(previousTime ?? time, time);
    this.sampledTime = poseTime;
    // The tracker owns ground-distance phase even when the last walking tick
    // is followed by a charge or launch in the same rendered frame. Keep the
    // outgoing gait at that phase, but never rewind it on an old clock sample.
    if (stride !== undefined && (previousTime === undefined || time > previousTime)) this.stride = stride;
    // Idle breathing continues during the outgoing blend. All looping poses
    // share the clock high-water mark, including paused and backward samples.
    clips.at('idle', poseTime, true);
    if (bear.mode !== this.mode) {
      // The final climb tick switches to ice before rendering. Sample the
      // completed authored climb instead of fading a stale pre-completion pose.
      if (this.mode === 'climb' && bear.mode === 'ice' && bear.climb.time >= RECOVERY.climbTime - 1e-9)
        clips.at('climb', clips.length('climb'));
      if (bear.mode === 'air') this.flight = 0;
      this.landed = this.mode === 'air' && bear.mode === 'ice' ? REACH : Infinity;
      if (this.mode === 'air') this.arrival = Infinity;
      this.mode = bear.mode;
    }
    // A catch observed after several ticks may already be partway through its window.
    // Keep the remaining cosmetic follow-through on the same simulation clock.
    if (bear.mode !== 'air') this.snap = Infinity;
    else if (bear.catchTime > this.catchTime) { this.snap = clamp(CATCH.window - bear.catchTime, 0, CATCH.window); this.bitten = false; }
    else this.snap += elapsed;
    this.bitten ||= this.bites;
    this.bites = false;
    if (bear.catchTime > 0 && !this.bitten) this.snap = Math.min(this.snap, OPEN);
    this.catchTime = bear.catchTime;
    this.flight += elapsed;
    this.landed += elapsed;
    // During an interrupted landing the outgoing clip still contributes to
    // the pose. Continue its compression/recovery until it fades out, using
    // the same simulation clock, even when locomotion or charge takes over.
    if (bear.mode === 'ice' && Number.isFinite(this.landed)) clips.at('land', this.landed);

    const wanted: Record<string, number> = {};
    if (bear.mode === 'swim') {
      // Keep the global simulation-clock phase shared with stroke feedback.
      clips.at('swim', poseTime, true);
      wanted.swim = 1;
    } else if (bear.mode === 'climb') {
      clips.at('climb', (bear.climb.time / RECOVERY.climbTime) * clips.length('climb'));
      wanted.climb = 1;
    } else if (bear.mode === 'air') {
      const start = clips.length('launch'), known = Number.isFinite(this.arrival);
      if (this.reaching) { clips.at('land', this.flight - this.arrival + REACH); wanted.land = 1; }
      else if (this.snap < clips.length('catch')) { clips.at('catch', this.snap); wanted.catch = 1; }
      else if (this.flight < start) { clips.at('launch', this.flight); wanted.launch = 1; }
      else {
        // The first half of the clip goes from stretched to gathered for the landing.
        const span = known ? Math.max(0.1, this.arrival - REACH - start) : GATHER;
        clips.at('airborne', (clamp((this.flight - start) / span, 0, 1) * clips.length('airborne')) / 2);
        wanted.airborne = 1;
      }
    } else if (bear.charge >= 0) {
      clips.at('crouch', bear.charge * clips.length('crouch'));
      wanted.crouch = 1;
    } else if (this.landed < clips.length('land') && (speed < 0.3 || this.landed < 0.35 + REACH)) {
      wanted.land = 1;
    } else {
      // Walk and run share one phase, and each step covers the ground it should, so the paws do not slide.
      // Ground-distance phase already slows the walk at sub-walk speeds.
      // Blending idle in as well scales planted-paw travel a second time,
      // causing steady-state sliding. Use the existing temporal crossfade
      // for starts/stops, but retain the full walk once movement is sustained.
      const moving = speed > 0 ? 1 : 0, fast = clamp((speed - BEAR.walkSpeed) / (BEAR.runSpeed - BEAR.walkSpeed), 0, 1);
      if (stride === undefined) this.stride += strideOver(speed, elapsed);
      Object.assign(wanted, { idle: 1 - moving, walk: moving * (1 - fast), run: moving * fast });
    }
    // Sample both gaits even during an outgoing blend: the last observed
    // ground-distance phase must not be lost when a different clip takes over.
    clips.at('walk', (this.stride % 1) * clips.length('walk'), true);
    clips.at('run', (this.stride % 1) * clips.length('run'), true);
    clips.show(wanted, elapsed);
  }

  /** Where a caught fish is held, or null if this bear has no jaw. */
  mouth(into: Vector3): Vector3 | null {
    if (!this.jaw) return null;
    this.model.updateMatrixWorld(true);
    return this.jaw.localToWorld(into.set(0, 0.11, 0));
  }
}

/** Samples both authored fish clips from the simulation phase, including after a skipped render. */
export class FishAnimation {
  private readonly clips: ClipBlender;
  constructor(model: Object3D) { this.clips = new ClipBlender(model); }

  update(leaping: boolean, elapsed: number, _seconds: number, time: number) {
    // The ballistic phase is the clock; wall time and previous blend history are irrelevant.
    const transition = leaping ? elapsed / BLEND : 1 - (elapsed - FISH.leapTime) / BLEND;
    const u = clamp(transition, 0, 1);
    const leapWeight = u * u * (3 - 2 * u);
    this.clips.at('swim', time * 1.6, true);
    // Retain the final descending pose during re-entry rather than jumping back to takeoff.
    const phase = leaping ? clamp(elapsed / FISH.leapTime, 0, 1) : 1;
    this.clips.at('leap', phase * this.clips.length('leap'));
    // Supply the complete desired convex mix on every sample, not a frame-dependent transition.
    this.clips.show({ leap: leapWeight, swim: 1 - leapWeight }, BLEND);
  }
}
