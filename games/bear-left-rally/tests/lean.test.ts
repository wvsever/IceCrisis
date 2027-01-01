import { expect, test } from 'vitest';
import { speedOf } from '../../../arctic-engine/sim/car.ts';
import { DT, IDLE, newRun, step } from '../src/sim/rally.ts';
import { SOFT } from '../src/sim/solid.ts';
import { stage as stageOf } from '../src/sim/stage.ts';

test('a car that pushes against ice gives one blow, and then only leans', () => {
  // 16 m beside the road, with a heap of ice ahead.
  const stage = stageOf(), run = newRun(stage), p = stage.road.pointAt(2500), yaw = Math.atan2(p.tx, p.tz), x = p.x - p.tz * 16, z = p.z + p.tx * 16;
  run.tick = 1; run.s = 2500; Object.assign(run.car, { x, z, yaw, vx: p.tx * 14, vz: p.tz * 14, y: stage.ground.height(x, z) + 0.5 });
  const felt: number[] = []; for (let n = 0; n < 10 / DT; n++) { step(stage, run, { ...IDLE, gas: 1 }); if (run.blow) felt.push(run.blow.hard); }
  expect(felt.length).toBeGreaterThan(60); expect(speedOf(run.car)).toBeLessThan(3);
  expect(Math.max(...felt)).toBeGreaterThan(SOFT); expect(felt.filter((h) => h >= SOFT).length).toBeLessThan(8);
});
