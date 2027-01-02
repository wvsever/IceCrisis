/** Drives the stage by itself, with the same controls as a player: for the picture behind the menu, and to show that the stage can be driven. */
import { lockAt, RALLY_CAR, slideOf, speedOf } from '../../../../arctic-engine/sim/car.ts';
import { turn } from '../../../../arctic-engine/core/angles.ts';
import { IDLE, type Keys, type Run } from './rally.ts';
import type { Stage } from './stage.ts';

/** `brave`: how much of the grip it dares to use, 0 to 1. */
export function autopilot(stage: Stage, r: Run, brave = 0.62): Keys {
  const { road } = stage, { car } = r, v = speedOf(car), aim = road.pointAt(r.s + 5 + v * 0.55), want = Math.atan2(aim.x - car.x, aim.z - car.z), off = turn(want - car.yaw);
  // The speed from which it can still brake for each bend ahead.
  let most = 46; for (let d = 0; d < 130; d += 3) { const s = r.s + d, p = road.pointAt(s), ice = stage.ice(p.x, p.z), hold = 9.81 * brave * ((stage.gravel ? 0.6 : 0.78) - 0.32 * ice), safe = Math.sqrt(hold / Math.max(Math.abs(road.bend(s)), 1 / 400)); most = Math.min(most, Math.sqrt(safe * safe + 2 * hold * 0.62 * Math.max(0, d - 4))); }
  const wheel = Math.max(-1, Math.min(1, (-off * 1.4 + car.wy * 0.1 + slideOf(car) * 0.11) / lockAt(RALLY_CAR, v)));
  return { ...IDLE, wheel, gas: v < most ? Math.min(1, (most - v) * 0.5) * (1 - 0.5 * Math.min(1, Math.abs(slideOf(car)) * 2)) : 0, brake: v > most + 0.8 ? Math.min(1, (v - most) * 0.25) : 0 };
}
