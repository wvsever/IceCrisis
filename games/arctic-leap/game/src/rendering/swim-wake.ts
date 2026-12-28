import { BEAR, DT } from '../simulation/constants';
import type { Bear } from '../simulation/simulation';

export interface SwimWake {
  readonly x: number;
  readonly z: number;
  /** Normalized propulsion strength, not a physical wave height. */
  readonly strength: number;
}

const STILL: SwimWake = Object.freeze({ x: 0, z: 1, strength: 0 });

/**
 * Direction from actual consecutive fixed-step positions, not the slowly turning
 * visual heading or the requested swimming velocity alone. Contact correction may
 * push a stationary bear; that must not generate a propulsion wake.
 */
export function swimWake(previous: Pick<Bear, 'mode' | 'position'>, current: Pick<Bear, 'mode' | 'position' | 'velocity'>): SwimWake {
  if (previous.mode !== 'swim' || current.mode !== 'swim') return STILL;
  const dx = (current.position.x - previous.position.x) / DT;
  const dz = (current.position.z - previous.position.z) / DT;
  const actual = Math.hypot(dx, dz), requested = Math.hypot(current.velocity.x, current.velocity.z);
  if (!Number.isFinite(actual + requested) || actual < 1e-5 || requested < 1e-5) return STILL;
  // Do not mistake a collision push opposite to propulsion for a swimming wake.
  const forward = (dx * current.velocity.x + dz * current.velocity.z) / requested;
  const ratio = Math.min(1, Math.max(0, Math.min(forward, requested) / BEAR.swimSpeed));
  const strength = ratio * ratio * (3 - 2 * ratio);
  return strength > 0 ? { x: dx / actual, z: dz / actual, strength } : STILL;
}
