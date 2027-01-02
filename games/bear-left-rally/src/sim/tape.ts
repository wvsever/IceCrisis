/**
 * A run as what the driver did in each step. The rules are the same each time, so that is all it takes to see the run again: as a ghost or as a film. Pure.
 * Three bytes a step, so the wheel and the pedals have a limited number of positions. The player drives with exactly those, or the copy would go another way.
 */
import { uprightOf } from '../../../../arctic-engine/sim/car.ts';
import { autopilot } from './driver.ts';
import { INTERMEDIATE } from './levels.ts';
import { clockOf, newRun, step, type Keys, type Run } from './rally.ts';
import type { Stage } from './stage.ts';
import { push, windAt } from './wind.ts';

const WHEEL = 127, PEDAL = 15, EACH = 3;
export class Tape {
  private bytes: Uint8Array; private used: number;
  constructor(bytes: Uint8Array = new Uint8Array(EACH * 4096), used = 0) { this.bytes = bytes; this.used = used; }
  /** Steps. */ get length() { return this.used / EACH; }
  get data() { return this.bytes.subarray(0, this.used); }
  /** Keeps what the driver does now, and gives it back as it was kept. */
  add(k: Keys): Keys {
    if (this.used + EACH > this.bytes.length) { const more = new Uint8Array(this.bytes.length * 2); more.set(this.bytes); this.bytes = more; }
    const pedal = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * PEDAL); this.bytes.set([Math.round(Math.max(-1, Math.min(1, k.wheel)) * WHEEL) + WHEEL, pedal(k.gas) * 16 + pedal(k.brake), Number(k.hand) + Number(k.back) * 2], this.used); this.used += EACH; return this.at(this.length - 1);
  }
  /** What was done in step `n`. After the end nobody steers. */
  at(n: number): Keys { const i = n * EACH; if (n < 0 || i >= this.used) return { gas: 0, brake: 0, wheel: 0, hand: false, back: false }; const [w, p, f] = [this.bytes[i]!, this.bytes[i + 1]!, this.bytes[i + 2]!]; return { wheel: (w - WHEEL) / WHEEL, gas: (p >> 4) / PEDAL, brake: (p & 15) / PEDAL, hand: (f & 1) > 0, back: (f & 2) > 0 }; }
}

/** A run that goes by itself, from its tape. */
export class Copy {
  readonly run: Run; private readonly stage: Stage; private readonly tape: Tape; private n = 0;
  constructor(stage: Stage, tape: Tape) { this.stage = stage; this.tape = tape; this.run = newRun(stage); }
  step() { step(this.stage, this.run, this.tape.at(this.n++)); }
  /** Nothing is left on the tape. */ get ended() { return this.n >= this.tape.length; }
}

/** When a run first came past each metre of the road, in ticks with what was added. */
export class Passed {
  private readonly at: number[] = [];
  mark(r: Run) { if (r.tick <= 0) return; while (this.at.length <= r.best) this.at.push(clockOf(r)); }
  /** Ticks that this run is behind another at the last metre where both have been, or null when there is none. */
  behind(other: Passed): number | null { const m = Math.min(this.at.length, other.at.length) - 1; return m < 0 ? null : this.at[m]! - other.at[m]!; }
}

/** A short word for how the rules work now. A tape from before a change to the car, the road or what stands beside it would drive into the bank, and this tells. */
export function rulesOf(stage: Stage): string {
  let h = 2166136261; const add = (v: number) => { h = Math.imul(h ^ Math.round(v * 1e4), 16777619); };
  // A few pieces of the stage, driven well and driven badly.
  for (const [brave, wild] of [[0.7, false], [0.95, true]] as const) { const r = newRun(stage); for (let n = 0; n < 900; n++) { const k = autopilot(stage, r, brave); step(stage, r, wild && n > 600 ? { ...k, hand: n % 50 < 30, wheel: n % 200 < 100 ? 1 : -1, gas: 1 } : k); if (n % 60 === 0) for (const v of [r.car.x, r.car.y, r.car.z, r.car.yaw, r.car.harm.body, uprightOf(r.car)]) add(v); } }
  for (let s = 0; s < stage.road.length; s += 15) { const p = stage.road.pointAt(s); add(p.x); add(p.z); add(stage.ground.height(p.x, p.z)); add(stage.ice(p.x, p.z)); } for (const b of stage.solid.all) { add(b.x); add(b.z); add(b.r); }
  // The pieces above are short, so the wind over the whole road is asked as well, where there is some.
  const { wind } = stage; if (wind) for (let s = 0; s < stage.road.length; s += 15) { const p = stage.road.pointAt(s), c = newRun(stage).car; c.vx = 0; c.vz = 30; push(wind, c, windAt(wind, p.x, p.z, s, s / 30), 1); add(c.vx); add(c.vz); add(c.wy); }
  // What those pieces may not meet. Intermediate has the word that it had before there were levels, so its ghosts stay.
  const { skill } = stage; if (skill !== INTERMEDIATE) for (const v of [skill.hold, skill.penalty, skill.breaks, skill.left, skill.car.help]) add(v);
  return (h >>> 0).toString(36);
}
