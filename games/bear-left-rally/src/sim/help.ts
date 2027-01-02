/** A co-driver with a hand near the wheel, for somebody who drives with keys: a key is all or nothing, and a bend on ice needs something in between. Pure. */
import { aheadOf, RALLY_CAR } from '../../../../arctic-engine/sim/car.ts';
import { autopilot } from './driver.ts';
import type { Keys, Run } from './rally.ts';
import { EDGE, type Stage } from './stage.ts';

/** A brake key is all or nothing too, and wheels that stand still do not steer: this lets go of the brake while the front wheels lock. */
export function braked(run: Run, keys: Keys): Keys {
  const v = aheadOf(run.car); if (!keys.brake || v < 4) return keys;
  const turns = Math.min(run.car.wheels[0].spin, run.car.wheels[1].spin) * RALLY_CAR.wheel.radius; return turns < v * 0.82 ? { ...keys, brake: keys.brake * 0.15 } : keys;
}
/** It takes the gas off and brakes when a bend comes too fast, and adds wheel that is missing. It never turns against the player, never touches the handbrake, and lets go beside the road and in reverse. How much it does depends on the level; for an expert it does nothing. */
export function helped(stage: Stage, run: Run, keys: Keys): Keys {
  const { help } = stage.skill; if (!help || run.tick <= 0 || run.finish !== null || keys.hand || Math.abs(run.side) > EDGE + 2 || aheadOf(run.car) < 5) return keys;
  const good = autopilot(stage, run, help.dares), missing = good.wheel - keys.wheel, adds = keys.wheel * good.wheel >= 0 && Math.abs(good.wheel) > Math.abs(keys.wheel);
  const slower = keys.gas > 0 && good.brake > 0;
  return { ...keys, wheel: adds ? keys.wheel + missing * help.adds : keys.wheel, gas: slower ? 0 : keys.gas, brake: slower ? Math.max(keys.brake, good.brake * 0.8) : keys.brake };
}
