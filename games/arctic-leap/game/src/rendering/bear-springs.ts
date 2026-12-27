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

/** Longest step in seconds that the swing is worked out in, and the longest pause that it survives. */
const STEP = 1 / 120, PAUSE = 0.12;
/** Change of speed between two pictures, in metres per second, beyond which the bear was put somewhere else instead of moving there. */
const JOLT = 12;

/** A damped spring in one direction, moved by the changing speed of the thing it hangs on. Returns its offset and speed. */
export function swing(offset: number, speed: number, push: number, seconds: number, rate: number, damping: number): [number, number] {
  const steps = Math.max(1, Math.ceil(seconds / STEP - 1e-9)), dt = seconds / steps, w = 2 * Math.PI * rate;
  for (let i = 0; i < steps; i++) {
    // Implicit, so that it settles for any rate and step.
    speed = (speed - push / steps - w * w * dt * offset) / (1 + 2 * damping * w * dt + w * w * dt * dt);
    offset += speed * dt;
  }
  return [offset, speed];
}

interface Part { joint: Object3D; soft: Soft; position: Vector3; turn: Quaternion; at: Vector3; moving: Vector3; offset: Vector3; speed: Vector3 }

/** Lets soft parts of the bear lag behind and swing, on top of the pose that the clips give. Joints that a model lacks are skipped. */
export class Springs {
  private readonly parts: Part[] = [];
  /** Pictures since the last reset: speed needs two, a change of speed three. */
  private seen = 0;
  private readonly now = new Vector3();
  private readonly push = new Vector3();
  private readonly change = new Vector3();
  private readonly turn = new Quaternion();
  private readonly along = new Vector3(0, 1, 0);

  constructor(private readonly model: Object3D) {
    for (const [name, soft] of Object.entries(SOFT)) {
      // The loader leaves the dots out of names.
      const joint = model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
      if (joint?.parent) this.parts.push({ joint, soft, position: joint.position.clone(), turn: joint.quaternion.clone(), at: new Vector3(), moving: new Vector3(), offset: new Vector3(), speed: new Vector3() });
    }
  }

  reset() { this.seen = 0; }

  /** Call before the clips are applied: they skip joints whose value did not change, so the offsets would add up. */
  release() {
    for (const { joint, position, turn } of this.parts) { joint.position.copy(position); joint.quaternion.copy(turn); }
  }

  /** Call after the clips and the position of the bear are set. */
  apply(seconds: number) {
    if (!this.parts.length) return;
    for (const { joint, position, turn } of this.parts) { position.copy(joint.position); turn.copy(joint.quaternion); }
    this.model.updateMatrixWorld(true);
    if (seconds > PAUSE) this.seen = 0;
    if (seconds > 0) this.step(seconds);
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
    for (const { joint, soft, at, moving, offset, speed } of this.parts) {
      const now = joint.getWorldPosition(this.now), moves = this.push.copy(now).sub(at).divideScalar(seconds), change = this.change.copy(moves).sub(moving);
      at.copy(now);
      moving.copy(moves);
      jolted ||= this.seen > 1 && change.length() > JOLT;
      if (this.seen < 2 || jolted) { offset.set(0, 0, 0); speed.set(0, 0, 0); continue; }
      for (const axis of ['x', 'y', 'z'] as const) [offset[axis], speed[axis]] = swing(offset[axis], speed[axis], change[axis] * soft.share, seconds, soft.rate, soft.damping);
      const far = offset.length() / soft.most;
      if (far > 1) { offset.divideScalar(far); speed.multiplyScalar(0.5); }
    }
    this.seen = jolted ? 1 : this.seen + 1;
  }
}
