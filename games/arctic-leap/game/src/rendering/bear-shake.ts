import { Quaternion, Vector3, type Object3D } from 'three';
import { clamp } from '../simulation/math';
import type { Bear } from '../simulation/simulation';
import { IdleEars } from './bear-idle-ears';
import { RecoveryBreathing } from './bear-recovery-breathing';

/** Seconds that a wet bear stands still before it shakes, how long it shakes, and how fast it stops when the player moves on. */
const WAIT = 0.35, LENGTH = 1.5, STOP = 0.12;
const RATE = 4.2;
export { RATE as SHAKE_RATE, LENGTH as SHAKE_LENGTH };
/** Largest roll of each part about its own length, and how much later it follows the head, in turns. */
const ROLL = [['head', 0.34, 0], ['neck2', 0.12, 0.08], ['neck1', 0.10, 0.14], ['chest', 0.17, 0.25], ['pelvis', 0.15, 0.5], ['tail', 0.5, 0.62]] as const;
/** The legs hang on the rolling trunk but keep standing. */
const LEGS = { chest: ['scapula.L', 'scapula.R'], pelvis: ['thigh.L', 'thigh.R'] } as const;

/** Roll of a part `seconds` into the shake: it starts at the head and runs out at the tail. */
export function rollAt(seconds: number, most: number, delay: number): number {
  const t = seconds - delay / RATE, span = LENGTH - 0.62 / RATE, u = clamp(t / span, 0, 1);
  return most * Math.sin(Math.PI * u) ** 0.7 * Math.sin(2 * Math.PI * RATE * t);
}

/** The bear shakes the water out of its coat, once after each swim and only while nothing else is asked of it. */
export class Shake {
  private readonly joints = new Map<string, { joint: Object3D; turn: Quaternion }>();
  private readonly ears: IdleEars;
  private readonly breathing: RecoveryBreathing;
  private due = false;
  private stopping = false;
  private still = 0;
  private strength = 0;
  /** Seconds into the shake. */
  time = 0;
  /** Read-only presentation phase for water shedding; no spray during the interruption fade. */
  get sprayPhase(): number { return this.stopping || this.strength === 0 ? 0 : this.time; }
  private readonly turn = new Quaternion();
  private readonly along = new Vector3(0, 1, 0);

  constructor(model: Object3D) {
    this.ears = new IdleEars(model);
    this.breathing = new RecoveryBreathing(model);
    // The loader leaves the dots out of names.
    for (const name of [...ROLL.map(([n]) => n), ...LEGS.chest, ...LEGS.pelvis]) {
      const joint = model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
      if (joint) this.joints.set(name, { joint, turn: joint.quaternion.clone() });
    }
  }

  private finish() { this.due = this.stopping = false; this.still = this.strength = this.time = 0; }

  reset() { this.finish(); this.ears.reset(); this.breathing.reset(); }

  /** Call before the clips are applied, like the springs. */
  release() {
    this.ears.release();
    this.breathing.release();
    for (const { joint, turn } of this.joints.values()) joint.quaternion.copy(turn);
  }

  /** Call after the clips. */
  apply(bear: Bear, speed: number, seconds: number) {
    for (const { joint, turn } of this.joints.values()) turn.copy(joint.quaternion);
    if (bear.mode === 'swim') this.finish();
    if (bear.mode === 'climb') this.due = true;
    const calm = bear.mode === 'ice' && bear.charge < 0 && speed < 0.05;
    this.ears.apply(calm && !this.due && this.time === 0, seconds);
    this.breathing.apply(bear, speed, seconds, !this.due && this.time === 0);
    this.still = calm ? this.still + seconds : 0;
    // Once interrupted, finish the fade even if the player immediately stops again.
    // The wet-coat shake is consumed, not frozen or restarted midway through.
    if (this.time > 0 && !calm) this.stopping = true;
    if (this.stopping) {
      this.strength = Math.max(0, this.strength - seconds / STOP);
      this.time += seconds;
      if (this.strength === 0) { this.finish(); return; }
    } else if (this.due && (this.time > 0 || this.still >= WAIT)) {
      this.strength = 1;
      this.time += seconds;
    } else return;
    if (this.time >= LENGTH) { this.finish(); return; }
    for (const [name, most, delay] of ROLL) {
      const part = this.joints.get(name);
      if (!part) continue;
      this.turn.setFromAxisAngle(this.along, rollAt(this.time, most, delay) * this.strength);
      part.joint.quaternion.multiply(this.turn);
      this.turn.invert();
      for (const leg of LEGS[name as keyof typeof LEGS] ?? []) this.joints.get(leg)?.joint.quaternion.premultiply(this.turn);
    }
  }
}
