import { MathUtils } from 'three';
import type { Doing } from './breathing.ts';
import { FurMotionHistory, type FurMotionSample, type FurMotionSnapshot } from './fur-motion.ts';

const { clamp, lerp } = MathUtils;
type Mode = Doing['mode'];

/** Seconds in a step of the rules. */
const DT = 1 / 60;
/** Metres per second at which a grown bear runs. */
const RUN = 1.85;

/** What the coat has to know of one step of the rules. */
export interface CoatStep {
  readonly tick: number;
  readonly bear: { readonly mode: Mode; readonly yaw: number; readonly position: { readonly y: number }; readonly velocity: { readonly x: number; readonly z: number } };
  /** `splash` when it falls into the water and `land` when it comes down on ice; others are ignored. */
  readonly events: readonly { readonly type: string }[];
}

/** Cosmetic coat history. Inputs are simulation mode, game time, height and speed; never wall time. */
export interface Weathering {
  time: number;
  mode: Mode;
  /** 0 dry to 1 dripping, below this resting-body height in metres. */
  wet: number; line: number;
  /** Loose snow on the paws and lower legs, 0 to 1. */
  snow: number;
  /** Loose snow retained by exposed upper fur, 0 to 1. */
  coatSnow: number;
  /** Optional fixed-tick regional guides; absent at initial/reset state. */
  motion?: FurMotionSample;
}

/** Artistic response constants, not measured thermodynamic properties. */
export const DRYING = 32, SHEDDING = 45;
const PLUNGE = 1, SPLASH = 0.1, LAST_WET = 0.2, SOAKING = 0.25;
const COAT_SETTLING = 0.018, COAT_SHEDDING = 0.11, WASHING = 0.25;

export const dryCoat = (time = 0): Weathering => ({ time, mode: 'ice', wet: 0, line: 0, snow: 0, coatSnow: 0 });

/** Advance using authoritative bear mode and game time. Snowfall exposure is a cosmetic
 * ambient-Arctic approximation, not a temperature, precipitation or contact simulation. */
export function weather(before: Weathering, time: number, mode: Mode, height: number, speed: number, contacts?: { splash: boolean; land: boolean }): Weathering {
  if (![time, height, speed].every(Number.isFinite)) return before;
  const seconds = time - before.time;
  if (seconds < 0) return { ...dryCoat(time), mode };
  if (seconds === 0) return before;
  let { wet, line, snow, coatSnow } = before;
  const movement = clamp(speed / RUN, 0, 1);
  if (mode === 'swim') {
    wet = Math.min(1, wet + seconds / SOAKING);
    line = Math.max(line, (contacts?.splash ?? (before.mode === 'air')) ? PLUNGE : clamp(-height + SPLASH, 0, PLUNGE));
    // Wash off loose snow progressively rather than popping it off on the first frame.
    snow = Math.max(0, snow - seconds / WASHING);
    coatSnow = Math.max(0, coatSnow - seconds / WASHING);
  } else {
    wet = Math.max(0, wet - seconds / DRYING);
    line = wet ? Math.max(Math.min(line, LAST_WET), line - seconds * (PLUNGE - LAST_WET) / DRYING) : 0;
    snow -= seconds * (1 / SHEDDING + 0.015 * movement);
    if (mode === 'ice') {
      // Only a transition from airborne to supported ice adds landing powder.
      if (contacts?.land ?? (before.mode === 'air')) snow += 0.45;
      snow += seconds * 0.06 * movement;
      // Upper coat retains ambient powder at rest; movement shakes it loose.
      coatSnow += seconds * (COAT_SETTLING * (1 - movement) * (1 - wet) - COAT_SHEDDING * movement);
    } else {
      coatSnow -= seconds * COAT_SHEDDING * (mode === 'climb' ? 1 : movement);
    }
    snow = clamp(snow, 0, 1 - wet);
    coatSnow = clamp(coatSnow, 0, 1 - wet);
  }
  return { time, mode, wet, line, snow, coatSnow };
}

export interface CoatHistorySnapshot {
  tick: number;
  previous: Weathering;
  current: Weathering;
  motion?: FurMotionSnapshot;
}

/** Fixed-tick cosmetic history. Consume each completed simulation tick before its events
 * are overwritten. Rendering only interpolates between the two committed samples. */
export class CoatHistory {
  private tick = 0;
  private readonly motion = new FurMotionHistory();
  private current = dryCoat();
  private previous = this.current;

  reset(): void {
    this.tick = 0;
    this.motion.reset();
    this.previous = this.current = dryCoat();
  }

  snapshot(): CoatHistorySnapshot {
    return { tick: this.tick, previous: { ...this.previous }, current: { ...this.current }, motion: this.motion.snapshot() };
  }

  /** Restore both interpolation endpoints and the exact fixed-tick cursor. */
  restore(snapshot: CoatHistorySnapshot): void {
    const { tick, previous, current } = snapshot;
    if (!Number.isSafeInteger(tick) || tick < 0 || current.time !== tick * DT ||
        previous.time !== Math.max(0, tick - 1) * DT) throw Error('invalid coat history cursor');
    if (snapshot.motion && snapshot.motion.tick !== tick) throw Error('invalid coat motion cursor');
    if (snapshot.motion) this.motion.restore(snapshot.motion);
    else if (tick === 0) this.motion.reset();
    else throw Error('missing nonzero coat motion history');
    this.tick = tick;
    this.previous = { ...previous };
    this.current = { ...current };
  }

  /** False for duplicate, stale or missing ticks: never fabricate intervening contacts. */
  advance(state: CoatStep): boolean {
    if (state.tick !== this.tick + 1) return false;
    const { bear } = state;
    const next = weather(this.current, state.tick * DT, bear.mode, bear.position.y,
      Math.hypot(bear.velocity.x, bear.velocity.z), {
        splash: state.events.some(event => event.type === 'splash'),
        land: state.events.some(event => event.type === 'land'),
      });
    if (next === this.current || !this.motion.advance(state, next)) return false;
    this.previous = this.current;
    this.current = next;
    this.tick = state.tick;
    return true;
  }

  /** Read-only presentation sample; repeated or out-of-order draws cannot change history. */
  sample(alpha = 1): Weathering {
    const u = Number.isFinite(alpha) ? clamp(alpha, 0, 1) : 1;
    const a = this.previous, b = this.current;
    return { time: lerp(a.time, b.time, u), mode: u < 1 ? a.mode : b.mode,
      wet: lerp(a.wet, b.wet, u), line: lerp(a.line, b.line, u),
      snow: lerp(a.snow, b.snow, u), coatSnow: lerp(a.coatSnow, b.coatSnow, u),
      ...(this.tick > 0 ? { motion: this.motion.sample(u) } : {}) };
  }
}
