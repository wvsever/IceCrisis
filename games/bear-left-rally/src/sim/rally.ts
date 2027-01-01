/** The rules of a run against the clock: a countdown, times on the way, and what it costs to be put back on the road. Pure, in steps of 1/60 s. */
import { COAST, drive, newCar, RALLY_CAR, speedOf, type Car, type Controls } from '../../../../arctic-engine/sim/car.ts';
import type { Stage } from './stage.ts';

export const RATE = 60, DT = 1 / RATE;
/** Ticks before the start, ticks that are added for being put back, and metres from the road from which that happens by itself. */
export const COUNTDOWN = 3 * RATE, PENALTY = 5 * RATE, LOST = 30;
export interface Run {
  /** Below zero before the start. */ tick: number; car: Car;
  /** Metres along the road, and the farthest so far. */ s: number; best: number; side: number;
  /** Ticks at each time on the way, with what was added. */ splits: number[]; /** Ticks that were added. */ added: number; /** How often the car was put back. */ resets: number;
  /** The time in ticks with what was added, or null. */ finish: number | null;
  /** The button was down in the last step. */ asked: boolean;
}
export interface Keys extends Controls { /** Back on the road. */ back: boolean }
export const IDLE: Keys = { ...COAST, back: false };

const placed = (stage: Stage, s: number) => { const p = stage.road.pointAt(s); return newCar(RALLY_CAR, stage.ground, p.x, p.z, Math.atan2(p.tx, p.tz)); };
export const newRun = (stage: Stage): Run => ({ tick: -COUNTDOWN, car: placed(stage, stage.start - 3), s: stage.start - 3, best: 0, side: 0, splits: [], added: 0, resets: 0, finish: null, asked: false });
/** The time shown: what has passed and what was added. */
export const clockOf = (r: Run) => r.finish ?? Math.max(0, r.tick) + r.added;

/** One step. Before the start the car stands on its brakes; after the finish it stops by itself. */
export function step(stage: Stage, r: Run, keys: Keys) {
  r.tick++;
  const held = r.tick <= 0, done = r.finish !== null;
  // Before the start the wheels may already spin up against the handbrake, but nothing moves.
  if (held) { r.car.rpm += ((keys.gas ? 4200 : RALLY_CAR.idle) - r.car.rpm) * 0.12; return; }
  const back = keys.back && !r.asked && !done; r.asked = keys.back;
  drive(RALLY_CAR, r.car, done ? { ...COAST, brake: speedOf(r.car) > 1 ? 0.55 : 0, hand: speedOf(r.car) <= 1, wheel: keys.wheel } : keys, stage.ground, stage.surface, DT);
  const at = stage.road.locate(r.car.x, r.car.z, r.s, 30); r.s = at.s; r.side = at.side; r.best = Math.max(r.best, at.s);
  if (!done && (back || at.far > LOST)) { r.car = placed(stage, Math.min(r.s, stage.finish - 5)); r.added += PENALTY; r.resets++; return; }
  if (done) return;
  while (r.splits.length < stage.splits.length && r.s >= stage.splits[r.splits.length]!) r.splits.push(r.tick + r.added);
  if (r.s >= stage.finish) r.finish = r.tick + r.added;
}
/** Ticks as people read times: 2:07.35. */
export function timeOf(ticks: number) { const all = Math.round((Math.abs(ticks) * 100) / RATE), m = Math.floor(all / 6000), s = Math.floor(all / 100) % 60; return `${m}:${String(s).padStart(2, '0')}.${String(all % 100).padStart(2, '0')}`; }
