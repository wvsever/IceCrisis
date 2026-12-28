import { Quaternion, Vector3, type Object3D } from 'three';
import { clamp } from '../simulation/math';

/** A short, smooth ear adjustment within a longer quiet interval. Independent of particle RNG. */
export function earFlick(time: number, side: 0 | 1): number {
  const block = Math.floor(time / 5);
  // Integer hash: each five-second interval has a different onset and amplitude.
  const hash = Math.imul(block + 1, 0x45d9f3b) ^ Math.imul(side + 1, 0x27d4eb2d);
  const start = 1 + ((hash >>> 0) % 270) / 100;
  const phase = (time - block * 5 - start) / 0.55;
  if (phase <= 0 || phase >= 1) return 0;
  const amplitude = 0.055 + ((hash >>> 12) % 45) / 1000;
  return amplitude * Math.sin(Math.PI * phase) ** 2;
}

/** Additive ear awareness; never turns the head, jaw, root or limbs. */
export class IdleEars {
  private readonly ears: { joint: Object3D; rest: Quaternion; side: 0 | 1 }[] = [];
  private readonly turn = new Quaternion();
  private readonly axis = new Vector3(1, 0, 0);
  private time = 0;
  private gain = 0;

  constructor(model: Object3D) {
    for (const side of [0, 1] as const) {
      const name = side === 0 ? 'ear.L' : 'ear.R';
      const joint = model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
      if (joint) this.ears.push({ joint, rest: joint.quaternion.clone(), side });
    }
  }

  reset() { this.time = this.gain = 0; }

  release() {
    for (const { joint, rest } of this.ears) joint.quaternion.copy(rest);
  }

  apply(calm: boolean, seconds: number) {
    if (!this.ears.length) return;
    this.time += seconds;
    this.gain = clamp(this.gain + seconds * (calm ? 4 : -10), 0, 1);
    for (const { joint, rest, side } of this.ears) {
      rest.copy(joint.quaternion);
      joint.quaternion.multiply(this.turn.setFromAxisAngle(this.axis, earFlick(this.time, side) * this.gain));
    }
  }
}
