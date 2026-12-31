import { Quaternion, Vector3, type Object3D } from 'three';

interface Soft {
  /** Swings per second, damping (1 comes to rest without swinging), share of the movement that it feels. */
  rate: number; damping: number; share: number;
  /** Largest offset in metres. */
  most: number;
  /** A part with a length turns about its joint, one without is pushed aside. */
  length?: number;
}
const SOFT: Readonly<Record<string, Soft>> = {
  belly: { rate: 2.6, damping: 0.30, share: 0.8, most: 0.022 },
  'ham.L': { rate: 3.3, damping: 0.32, share: 0.6, most: 0.013 },
  'ham.R': { rate: 3.3, damping: 0.32, share: 0.6, most: 0.013 },
  tail: { rate: 3.0, damping: 0.35, share: 0.8, most: 0.025, length: 0.08 },
  'ear.L': { rate: 5.5, damping: 0.35, share: 1, most: 0.012, length: 0.05 },
  'ear.R': { rate: 5.5, damping: 0.35, share: 1, most: 0.012, length: 0.05 },
  head: { rate: 2.4, damping: 0.65, share: 0.22, most: 0.012, length: 0.2 },
};

/** Longest render gap that preserves motion history. */
const PAUSE = 0.12;
/** Change of speed between two pictures, in metres per second, beyond which the bear was put somewhere else instead of moving there. */
const JOLT = 12;

/** Exact damped oscillator under constant acceleration over this interval.
 * `push` is the change in driving velocity, not acceleration. Integrating the
 * continuous solution avoids frame-rate-dependent implicit-Euler damping.
 */
export function swing(offset: number, speed: number, push: number, seconds: number, rate: number, damping: number): [number, number] {
  if (!(seconds > 0) || !(rate > 0)) return [offset, speed];
  const w = 2 * Math.PI * rate, decay = damping * w;
  const equilibrium = -push / seconds / (w * w);
  const x = offset - equilibrium;
  const discriminant = damping * damping - 1;
  let next: number, velocity: number;
  if (Math.abs(discriminant) < 1e-8) {
    // Critically damped limit, also avoiding division by a near-zero frequency.
    const e = Math.exp(-decay * seconds), b = speed + decay * x;
    next = e * (x + b * seconds);
    velocity = e * (speed - decay * b * seconds);
  } else if (discriminant < 0) {
    const frequency = w * Math.sqrt(-discriminant), angle = frequency * seconds;
    const c = Math.cos(angle), s = Math.sin(angle), e = Math.exp(-decay * seconds);
    next = e * (x * c + (speed + decay * x) * s / frequency);
    velocity = e * (speed * c - (decay * speed + w * w * x) * s / frequency);
  } else {
    // Separate decaying exponentials avoid overflow from cosh/sinh at long gaps.
    const spread = w * Math.sqrt(discriminant), fast = -decay - spread;
    const slow = -w * w / (decay + spread);
    const a = (speed - fast * x) / (slow - fast), b = x - a;
    const first = a * Math.exp(slow * seconds), second = b * Math.exp(fast * seconds);
    next = first + second;
    velocity = slow * first + fast * second;
  }
  return [equilibrium + next, velocity];
}

interface Part { joint: Object3D; soft: Soft; position: Vector3; turn: Quaternion; at: Vector3; moving: Vector3; change: Vector3; offset: Vector3; speed: Vector3 }

/** Lets soft parts of the bear lag behind and swing, on top of the pose that the clips give. Joints that a model lacks are skipped. */
export class Springs {
  private readonly parts: Part[] = [];
  /** Pictures since the last reset: speed needs two, a change of speed three. */
  private seen = 0;
  private readonly now = new Vector3();
  private readonly push = new Vector3();
  private readonly turn = new Quaternion();
  private readonly along = new Vector3(0, 1, 0);

  private readonly model: Object3D;
  private readonly size: number;

  /** `size` is the scale at which the model stands in the world. A larger animal takes larger steps, but its belly does not swing further for its size. */
  constructor(model: Object3D, size = 1) {
    this.model = model;
    this.size = size;
    for (const [name, soft] of Object.entries(SOFT)) {
      // The loader leaves the dots out of names.
      const joint = model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
      if (joint?.parent) this.parts.push({ joint, soft, position: joint.position.clone(), turn: joint.quaternion.clone(), at: new Vector3(), moving: new Vector3(), change: new Vector3(), offset: new Vector3(), speed: new Vector3() });
    }
  }

  reset() {
    this.seen = 0;
    for (const { offset, speed } of this.parts) { offset.set(0, 0, 0); speed.set(0, 0, 0); }
  }

  /** Call before the clips are applied: they skip joints whose value did not change, so the offsets would add up. */
  release() {
    for (const { joint, position, turn } of this.parts) { joint.position.copy(position); joint.quaternion.copy(turn); }
  }

  /** Call after the clips and the position of the bear are set. */
  apply(seconds: number) {
    if (!this.parts.length) return;
    for (const { joint, position, turn } of this.parts) { position.copy(joint.position); turn.copy(joint.quaternion); }
    this.model.updateMatrixWorld(true);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > PAUSE) this.reset();
    if (seconds > 0 && seconds <= PAUSE) this.step(seconds);
    if (this.seen < 3) return;
    for (const { joint, soft, offset } of this.parts) {
      // The offset is in world space, the pose in that of the parent.
      const local = this.push.copy(offset).applyQuaternion(joint.parent!.getWorldQuaternion(this.turn).invert());
      if (!soft.length) { joint.position.add(local); continue; }
      local.applyQuaternion(this.turn.copy(joint.quaternion).invert()).divideScalar(soft.length);
      joint.quaternion.multiply(this.turn.setFromUnitVectors(this.along, local.add(this.along).normalize()));
    }
  }

  private step(seconds: number) {
    let jolted = false;
    // Sample all joints from the same unmodified world pose before integrating
    // any spring. One discontinuity invalidates the entire pose history.
    for (const { joint, at, moving, change } of this.parts) {
      const now = this.now.setFromMatrixPosition(joint.matrixWorld);
      const moves = this.push.copy(now).sub(at).divideScalar(seconds * this.size);
      change.copy(moves).sub(moving);
      at.copy(now);
      moving.copy(moves);
      jolted ||= this.seen > 1 && change.length() > JOLT;
    }
    if (jolted) { this.reset(); this.seen = 1; return; }
    if (this.seen < 2) { this.seen++; return; }
    for (const { soft, change, offset, speed } of this.parts) {
      for (const axis of ['x', 'y', 'z'] as const) [offset[axis], speed[axis]] = swing(offset[axis], speed[axis], change[axis] * soft.share, seconds, soft.rate, soft.damping);
      const far = offset.length() / soft.most;
      if (far > 1) { offset.divideScalar(far); speed.multiplyScalar(0.5); }
    }
    this.seen = 3;
  }
}
