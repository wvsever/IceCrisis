import { Quaternion, Vector3, type Object3D } from 'three';

/** Shares of the turn, from the base of the neck to the head. */
const SHARES = [['neck1', 0.34], ['neck2', 0.33], ['head', 0.33]] as const;
/** Largest turn in radians, and how fast it comes and goes, per second. */
const MOST = 0.85, QUICK = 16;

/** Turns neck and head to the fish that the bear snaps at, on top of the pose that the clips give. */
export class BearLook {
  private readonly joints: { joint: Object3D; share: number; pose: Quaternion }[] = [];
  private readonly aim = new Vector3();
  private weight = 0;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly turn = new Quaternion();
  private readonly part = new Quaternion();
  private readonly world = new Quaternion();
  private readonly none = new Quaternion();

  private readonly model: Object3D;

  constructor(model: Object3D) {
    this.model = model;
    for (const [name, share] of SHARES) {
      const joint = model.getObjectByName(name);
      if (joint) this.joints.push({ joint, share, pose: joint.quaternion.clone() });
    }
  }

  reset() { this.weight = 0; }

  /** Call before the clips are applied, like the springs. */
  release() { for (const { joint, pose } of this.joints) joint.quaternion.copy(pose); }

  /** Call after the clips. Without a target the head goes back to its own pose. */
  apply(target: { x: number; y: number; z: number } | null, seconds: number) {
    for (const { joint, pose } of this.joints) pose.copy(joint.quaternion);
    const head = this.joints.at(-1);
    if (!head || this.joints.length < SHARES.length) return;
    if (target) this.aim.set(target.x, target.y, target.z);
    this.weight += ((target ? 1 : 0) - this.weight) * (1 - Math.exp(-Math.max(0, seconds) * QUICK));
    if (this.weight < 0.004) { this.weight = 0; return; }
    this.model.updateMatrixWorld(true);
    // Joints point along their own +Y.
    this.from.set(0, 1, 0).applyQuaternion(head.joint.getWorldQuaternion(this.world));
    this.to.copy(this.aim).sub(head.joint.getWorldPosition(this.to.clone())).normalize();
    this.turn.setFromUnitVectors(this.from, this.to);
    const angle = this.none.angleTo(this.turn), limit = this.weight * Math.min(1, MOST / Math.max(angle, 1e-6));
    for (const { joint, share } of this.joints) {
      this.part.copy(this.none).slerp(this.turn, limit * share);
      // A turn in world space, written in that of the parent.
      joint.parent!.getWorldQuaternion(this.world);
      joint.quaternion.premultiply(this.world.clone().invert().multiply(this.part).multiply(this.world));
      joint.updateWorldMatrix(false, false);
    }
  }
}
