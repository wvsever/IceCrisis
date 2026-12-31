import { DT } from '../simulation/constants';
import type { GameState } from '../simulation/simulation';
import type { Weathering } from './fur-weather';

export type Horizontal = readonly [number, number];
export interface FurMotionSample { short: Horizontal; long: Horizontal }
interface Guide { offset: Horizontal; velocity: Horizontal }
export interface FurMotionSnapshot {
  tick: number;
  previous: FurMotionSample;
  short: Guide;
  long: Guide;
  lastVelocity: Horizontal;
}

// Dimensionless fraction of authored strand length. These are conservative
// artistic bounds, not measured polar bear hair mechanics.
export const FUR_MOTION_LIMIT = 0.18;
const zero = (): Horizontal => [0, 0];
const guide = (): Guide => ({ offset: zero(), velocity: zero() });
const copy = (p: Horizontal): Horizontal => [p[0], p[1]];
const blend = (a: Horizontal, b: Horizontal, t: number): Horizontal =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function bounded(p: Horizontal, limit: number): Horizontal {
  const size = Math.hypot(...p);
  return size > limit ? [p[0] * limit / size, p[1] * limit / size] : copy(p);
}

/** Exact critically damped spring response for one fixed tick with a constant
 * target. Bounded offset and velocity prevent overshoot and runaway energy. */
function spring(g: Guide, goal: Horizontal, rate: number): Guide {
  const d = Math.exp(-rate * DT);
  const x = g.offset[0] - goal[0], z = g.offset[1] - goal[1];
  const vx = g.velocity[0] + rate * x, vz = g.velocity[1] + rate * z;
  return {
    offset: bounded([goal[0] + (x + vx * DT) * d, goal[1] + (z + vz * DT) * d], FUR_MOTION_LIMIT),
    velocity: bounded([(g.velocity[0] - rate * vx * DT) * d, (g.velocity[1] - rate * vz * DT) * d], 3),
  };
}

const fresh = (): FurMotionSnapshot => ({
  tick: 0, previous: { short: zero(), long: zero() }, short: guide(), long: guide(), lastVelocity: zero(),
});
const current = (s: FurMotionSnapshot): FurMotionSample => ({
  short: copy(s.short.offset), long: copy(s.long.offset),
});

/** Fixed-tick forcing shared with the native compute solver. */
export interface FurMotionForcing extends FurMotionSample { shortRate: number; longRate: number }
export function furMotionForcing(state: GameState, coat: Weathering, lastVelocity: Horizontal): FurMotionForcing {
    const { bear, tick } = state, { x, z } = bear.velocity, yaw = bear.yaw;
    const t = tick * DT;
    const wet = Math.max(0, Math.min(1, coat.wet)), snow = Math.max(0, Math.min(1, coat.coatSnow));
    // Broad gusts, not high-frequency oscillations. Water suppresses wind.
    const wind = bear.mode === 'swim' ? 0 : 0.025 + 0.012 * Math.sin(t * 0.73) + 0.006 * Math.sin(t * 1.91);
    const acceleration = bounded([(x - lastVelocity[0]) / DT, (z - lastVelocity[1]) / DT], 8);
    const force = bounded([wind * Math.cos(t * 0.13) - 0.012 * x - 0.006 * acceleration[0],
      wind * Math.sin(t * 0.13) - 0.012 * z - 0.006 * acceleration[1]], FUR_MOTION_LIMIT);
    const c = Math.cos(yaw), n = Math.sin(yaw);
    const local: Horizontal = [c * force[0] - n * force[1], n * force[0] + c * force[1]];
    const weight = 1 + 0.8 * wet + 0.25 * snow;
    const gain = (1 - 0.45 * wet) * (1 - 0.20 * snow);
    const target = (scale: number): Horizontal => [local[0] * gain * scale, local[1] * gain * scale];
    return { short: target(0.35), long: target(1), shortRate: 16 / weight, longRate: 8 / weight };
}

/** A deterministic, bounded regional-guide reference. No per-strand CPU work.
 * Wind is a provisional synthetic ambient field, not a meteorological model.
 * Input velocity is world-space; guide displacement is in the bear root frame.
 * Never writes game state or affects contacts, scoring, or replay inputs. */
export class FurMotionHistory {
  private state = fresh();

  reset(): void { this.state = fresh(); }
  snapshot(): FurMotionSnapshot { return structuredClone(this.state); }
  restore(snapshot: FurMotionSnapshot): void {
    const { tick, previous, short, long, lastVelocity } = snapshot;
    const offsets = [previous.short, previous.long, short.offset, long.offset];
    const speeds = [short.velocity, long.velocity];
    if (!Number.isSafeInteger(tick) || tick < 0 ||
        [...offsets, ...speeds, lastVelocity].some(v => v.length !== 2 || !v.every(Number.isFinite)) ||
        offsets.some(v => Math.hypot(...v) > FUR_MOTION_LIMIT + 1e-9) ||
        speeds.some(v => Math.hypot(...v) > 3 + 1e-9)) throw Error('invalid fur motion history');
    this.state = structuredClone(snapshot);
  }

  advance(state: GameState, coat: Weathering): boolean {
    const s = this.state, { bear, tick } = state;
    const { x, z } = bear.velocity, yaw = bear.yaw;
    if (tick !== s.tick + 1 || ![x, z, yaw, coat.wet, coat.coatSnow].every(Number.isFinite)) return false;
    const input = furMotionForcing(state, coat, s.lastVelocity);
    this.state = {
      tick, previous: current(s),
      short: spring(s.short, input.short, input.shortRate),
      long: spring(s.long, input.long, input.longRate),
      lastVelocity: [x, z],
    };
    return true;
  }

  sample(alpha = 1): FurMotionSample {
    const t = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
    const s = this.state;
    return { short: blend(s.previous.short, s.short.offset, t), long: blend(s.previous.long, s.long.offset, t) };
  }
}
