import type { Paw } from '../feedback/moments';
import type { BearMode } from '../simulation/simulation';

const PAWS = ['FL', 'FR', 'HL', 'HR'] as const;
type Stance = Record<Paw, boolean>;
const none = (): Stance => ({ FL: false, FR: false, HL: false, HR: false });
const FPS = 24;
const EPS = 1e-6;
/** Internal schedule for the inspected producer source; not an asset schema change.
 * A caller must establish that the exact exported clip revision corresponds to
 * this schedule before enabling it. Matching clip names/durations alone is not proof. */
export const CONTACT_SCHEDULE_SOURCE = 'ae5c1122d54448d82580e3397691c6e011269be0';
export interface ClipContribution {
  readonly name: string;
  /** Actual evaluated action time (seconds), not the desired time or wall clock. */
  readonly time: number;
  readonly duration: number;
  /** Actual effective blend weight, including interrupted outgoing clips. */
  readonly weight: number;
}

const lengths: Readonly<Record<string, number>> = {
  idle: 288, walk: 26, run: 13, crouch: 14, launch: 9, land: 20, climb: 40,
};
const walk = { FL: 0.75, FR: 0.25, HL: 0, HR: 0.5 } as const;
const run = { FL: 0.60, FR: 0.51, HL: 0, HR: 0.91 } as const;
const wrap = (t: number, period: number) => ((t % period) + period) % period;
const between = (t: number, from: number, to: number) => t >= from && t <= to;

/** Only conservative flat/held subintervals of the authored stance, not the
 * entire duty cycle. Heel strike and toe peel must remain authored motion.
 * Unknown durations, actions or out-of-range non-loop samples fail closed. */
function clipStance(mode: BearMode, c: ClipContribution): Stance {
  const result = none();
  if (!Object.hasOwn(lengths, c.name)) return result;
  const length = lengths[c.name]!;
  if (!Number.isFinite(c.time) || !Number.isFinite(c.duration) ||
      Math.abs(c.duration - length / FPS) > 0.001 || c.time < 0 ||
      c.time > c.duration + EPS) return result;
  const frame = Math.min(length, c.time * FPS);
  if (mode === 'climb') {
    if (c.name !== 'climb') return result;
    // Top grips only; leave one sampled frame of guard around grip changes.
    // Hind limbs also push on vertical walls: they are never top-locked here.
    result.FL = between(frame, 8, 21.5) || between(frame, 30, 40);
    result.FR = between(frame, 10, 25.5) || between(frame, 33.5, 40);
    return result;
  }
  if (mode !== 'ice') return result;
  if (c.name === 'walk' || c.name === 'run') {
    const offsets = c.name === 'walk' ? walk : run;
    const duty = c.name === 'walk' ? 0.72 : 0.43;
    for (const paw of PAWS) {
      const phase = wrap(frame / length + offsets[paw], 1);
      // The producer uses .16 for heel strike decay and .70 for heel peel.
      // One source frame of guard at the beginning/end of the stance also
      // avoids treating interpolated samples across a swing boundary as flat.
      const first = Math.max(1 / length, duty * 0.16);
      const last = Math.min(duty - 1 / length, duty * 0.70);
      result[paw] = between(phase, first, last);
    }
  } else if (c.name === 'idle') {
    result.FL = result.HL = result.HR = true;
    const f = wrap(frame, length);
    result.FR = !between(f, 79, 93) && !between(f, 241, 252);
  } else if (c.name === 'crouch') {
    result.FL = result.FR = true;
    result.HL = !between(frame, 1, 7);
    result.HR = !between(frame, 4, 10);
  } else if (c.name === 'land') {
    result.FL = between(frame, 4, 12) || frame >= 18;
    result.FR = between(frame, 5, 15) || frame >= 20 - EPS;
    result.HL = frame >= 7;
    result.HR = frame >= 8;
  }
  return result;
}

/** All positive-weight contributors must agree. In particular an outgoing
 * airborne, unknown or mismatched clip vetoes planting even if the destination
 * state is ice. No use of decorative geometry, frame delta, or inferred speed. */
export function authoredStance(mode: BearMode, source: string | undefined,
  clips: readonly ClipContribution[]): Stance {
  if (source !== CONTACT_SCHEDULE_SOURCE || (mode !== 'ice' && mode !== 'climb') ||
      clips.length === 0 || clips.some(c => !Number.isFinite(c.weight) || c.weight < 0 || c.weight > 1)) return none();
  const active = clips.filter(c => c.weight > 0);
  if (!active.length || active.length > 10 || new Set(active.map(c => c.name)).size !== active.length) return none();
  const masks = active.map(c => clipStance(mode, c));
  const result = none();
  for (const paw of PAWS) result[paw] = masks.every(mask => mask[paw]);
  return result;
}

/** A conservative continuity check for callers that sample the same evaluated
 * action across frames. No interpolation over an entire missed source frame:
 * reset anchor continuity before replanting on seek, restart or a long gap.
 * Loop wraps are safe only for a forward step no larger than one source frame.
 * A new or removed contributor forces a reset; blend-weight changes alone do not. */
export function continuousContactSamples(previous: readonly ClipContribution[], current: readonly ClipContribution[]): boolean {
  if ([...previous, ...current].some(c => !Number.isFinite(c.weight) || c.weight < 0 || c.weight > 1)) return false;
  const before = previous.filter(c => c.weight > 0), after = current.filter(c => c.weight > 0);
  if (!before.length || before.length > 10 || before.length !== after.length || new Set(before.map(c => c.name)).size !== before.length ||
      new Set(after.map(c => c.name)).size !== after.length) return false;
  return after.every(c => {
    const p = before.find(b => b.name === c.name);
    if (!p || ![c.time, p.time, c.duration, p.duration].every(Number.isFinite) || c.duration <= 0 ||
        c.duration !== p.duration || c.time < 0 || p.time < 0 || c.time > c.duration + EPS || p.time > p.duration + EPS) return false;
    let elapsed = c.time - p.time;
    if (elapsed < 0 && ['idle', 'walk', 'run'].includes(c.name)) elapsed += c.duration;
    return elapsed >= -EPS && elapsed <= 1 / FPS + EPS;
  });
}
