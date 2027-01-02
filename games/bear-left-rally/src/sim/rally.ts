/** The rules of a run against the clock: a countdown, times on the way, and what it costs to be put back on the road. Pure, in steps of 1/60 s. */
import { COAST, drive, harmed, newCar, RALLY_CAR, speedOf, uprightOf, WORST, type Car, type Controls } from '../../../../arctic-engine/sim/car.ts';
import { strike, type Blow } from './solid.ts';
import { LOST, type Stage } from './stage.ts';
import { push, windAt } from './wind.ts';

export { LOST };

export const RATE = 60, DT = 1 / RATE;
/** Ticks before the start, and ticks that are added for being put back at Intermediate; the other levels have their own. */
export const COUNTDOWN = 3 * RATE, PENALTY = 5 * RATE;
/** Ticks that a car lies still on its side or roof before people put it back on its wheels. */
const HELPLESS = 1.2 * RATE;
/** Ticks that a car pushes without getting anywhere before people lift it back on the road: long enough to try the other way first. */
const STUCK = 3 * RATE;
/** Metres from the middle of the road where a car is astray, and ticks that it may be: longer than it takes to drive back, and dearer than the five seconds. */
const ASTRAY = 8, LONG = 12 * RATE;
/** Ticks that a car is in the sea before it is put back. */
const SINKS = 1.1 * RATE;
export interface Run {
  /** Below zero before the start. */ tick: number; car: Car;
  /** Metres along the road, and the farthest so far. */ s: number; best: number; side: number;
  /** Ticks at each time on the way, with what was added. */ splits: number[]; /** Ticks that were added. */ added: number; /** How often the car was put back. */ resets: number;
  /** The time in ticks with what was added, or null. */ finish: number | null;
  /** The button was down in the last step. */ asked: boolean;
  /** Numbers of the bodies that have fallen over, what the car hit in the last step, and ticks that it has been lying still upside down. */ down: number[]; blow: Blow | null; lies: number; /** Ticks that the car has been in the sea. */ wet: number; /** Ticks that it has been pushing without moving. */ stuck: number; /** Ticks that it has been far beside the road. */ astray: number;
}
export interface Keys extends Controls { /** Back on the road. */ back: boolean }
export const IDLE: Keys = { ...COAST, back: false };

const placed = (stage: Stage, s: number) => { const p = stage.road.pointAt(s); return newCar(RALLY_CAR, stage.ground, p.x, p.z, Math.atan2(p.tx, p.tz)); };
export const newRun = (stage: Stage): Run => ({ tick: -COUNTDOWN, car: placed(stage, stage.start - 3), s: stage.start - 3, best: 0, side: 0, splits: [], added: 0, resets: 0, finish: null, asked: false, down: [], blow: null, lies: 0, wet: 0, stuck: 0, astray: 0 });
/** The time shown: what has passed and what was added. */
export const clockOf = (r: Run) => r.finish ?? Math.max(0, r.tick) + r.added;

/** The sea or a lake holds a car that falls into it, and it sinks. Shallow water at a shore only brakes. */
function swim(stage: Stage, r: Run) {
  const { car } = r, top = stage.water(car.x, car.z), under = Math.min(1, top + 0.45 - car.y); if (under <= 0 || stage.ground.height(car.x, car.z) > top - 0.15) { r.wet = 0; return; }
  const hold = 1 - 0.07 * under; car.vx *= hold; car.vz *= hold; car.vy = car.vy * (1 - 0.1 * under) + 9 * DT * under; if (car.y < top) r.wet++;
}

/** One step. Before the start the car stands on its brakes; after the finish it stops by itself. */
export function step(stage: Stage, r: Run, keys: Keys) {
  r.tick++;
  const held = r.tick <= 0, done = r.finish !== null;
  // Before the start the wheels may already spin up against the handbrake, but nothing moves.
  if (held) { r.car.rpm += ((keys.gas ? 4200 : RALLY_CAR.idle) - r.car.rpm) * 0.12; return; }
  const back = keys.back && !r.asked && !done; r.asked = keys.back;
  const { skill } = stage, { engine, bent } = r.car.harm;
  drive(skill.car, r.car, done ? { ...COAST, brake: speedOf(r.car) > 1 ? 0.55 : 0, hand: speedOf(r.car) <= 1, wheel: keys.wheel } : keys, stage.ground, stage.surface, DT);
  if (stage.wind) push(stage.wind, r.car, windAt(stage.wind, r.car.x, r.car.z, r.s, r.tick * DT), DT);
  r.blow = strike(stage.solid, r.car, r.down); if (r.car.bang > 1.5) harmed(r.car, r.car.bang * 0.6, 0, uprightOf(r.car) < 0.5 ? 0 : 1);
  if (skill.breaks !== 1) { const { harm } = r.car; harm.engine = Math.min(WORST.engine, engine + (harm.engine - engine) * skill.breaks); harm.bent = Math.max(-WORST.bent, Math.min(WORST.bent, bent + (harm.bent - bent) * skill.breaks)); }
  r.lies = uprightOf(r.car) < 0.45 && speedOf(r.car) < 1.5 ? r.lies + 1 : 0;
  r.stuck = (keys.gas || keys.brake) && !keys.hand && speedOf(r.car) < 2.5 ? r.stuck + 1 : Math.max(0, r.stuck - 4);
  if (stage.sea || stage.hills?.lakes) swim(stage, r);
  const at = stage.road.locate(r.car.x, r.car.z, r.s, 30); r.s = at.s; r.side = at.side; r.astray = Math.abs(at.side) > ASTRAY ? r.astray + 1 : 0; r.best = Math.max(r.best, at.s);
  if (!done && (back || at.far > stage.lost(at.s) || r.lies > HELPLESS || r.wet > SINKS || r.stuck > STUCK || r.astray > LONG)) {
    // In those seconds people mend half of what makes it slow, all of it for a beginner and nothing for an expert. What it looks like stays.
    r.car = { ...placed(stage, Math.min(r.s, stage.finish - 5)), harm: { ...r.car.harm, engine: r.car.harm.engine * skill.left, bent: r.car.harm.bent * skill.left } }; r.lies = r.wet = r.stuck = r.astray = 0; r.added += skill.penalty * RATE; r.resets++; return; }
  if (done) return;
  while (r.splits.length < stage.splits.length && r.s >= stage.splits[r.splits.length]!) r.splits.push(r.tick + r.added);
  if (r.s >= stage.finish) r.finish = r.tick + r.added;
}
/** Ticks as people read times: 2:07.35. */
export function timeOf(ticks: number) { const all = Math.round((Math.abs(ticks) * 100) / RATE), m = Math.floor(all / 6000), s = Math.floor(all / 100) % 60; return `${m}:${String(s).padStart(2, '0')}.${String(all % 100).padStart(2, '0')}`; }
