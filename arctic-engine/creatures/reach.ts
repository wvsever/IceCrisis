import { Quaternion, Vector3, type Object3D } from 'three';

const from = new Vector3(), to = new Vector3(), at = new Vector3(), tip = new Vector3(), goal = new Vector3(), wrist = new Vector3(), none = new Quaternion(), turn = new Quaternion(), world = new Quaternion(), parent = new Quaternion();
/** Brings a paw to a place, on top of the pose that the clips give: a steering wheel, a tool, a rail. Shoulder and elbow turn, and the rest of the limb goes along. */
export class Reach {
  private readonly joints: { joint: Object3D; pose: Quaternion }[]; /** The paw. */ readonly end: Object3D; private readonly fingers: Object3D; private readonly was = new Quaternion();
  /** `side`: 'L' or 'R'. The loader leaves the dot out of the names of joints. */
  constructor(model: Object3D, side: 'L' | 'R') {
    const find = (name: string) => { const o = model.getObjectByName(`${name}.${side}`) ?? model.getObjectByName(name + side); if (!o) throw new Error(`No joint ${name}.${side}`); return o; };
    this.joints = ['forearm', 'upperarm'].map((name) => ({ joint: find(name), pose: new Quaternion() })); for (const j of this.joints) j.pose.copy(j.joint.quaternion); this.end = find('paw'); this.fingers = model.getObjectByName(`fingers.${side}`) ?? model.getObjectByName(`fingers${side}`) ?? this.end; this.was.copy(this.end.quaternion);
  }
  /** Call before the clips are applied, like the springs. */
  release() { this.end.quaternion.copy(this.was); for (const { joint, pose } of this.joints) joint.quaternion.copy(pose); }
  /** The same with the fingers: they end at the place and point along `way`, one long, as when a paw lies on a wheel or holds a tool. */
  grip(target: Vector3, way: Vector3, weight = 1) {
    const { end, fingers } = this; this.was.copy(end.quaternion); end.updateWorldMatrix(true, true); const long = end.getWorldPosition(at).distanceTo(fingers.getWorldPosition(tip));
    const left = this.apply(wrist.copy(target).addScaledVector(way, -long), weight); end.getWorldPosition(at); fingers.getWorldPosition(tip); turn.setFromUnitVectors(from.copy(tip).sub(at).normalize(), way);
    if (weight < 1) turn.slerp(none, 1 - Math.max(0, weight)); end.getWorldQuaternion(world).premultiply(turn); end.quaternion.copy(end.parent!.getWorldQuaternion(parent).invert().multiply(world)).normalize(); end.updateWorldMatrix(false, true); return left;
  }
  /** Call after the clips, with the place in the world. With `weight` under 1 it goes only so far towards it. Says how far the paw stays from it, in metres. */
  apply(target: Vector3, weight = 1, rounds = 6) {
    for (const { joint, pose } of this.joints) pose.copy(joint.quaternion);
    this.joints.at(-1)!.joint.parent!.updateWorldMatrix(true, true);
    if (weight <= 0) return this.end.getWorldPosition(tip).distanceTo(target);
    goal.lerpVectors(this.end.getWorldPosition(tip), target, Math.min(1, weight));
    for (let n = 0; n < rounds; n++) for (const { joint } of this.joints) {
      joint.getWorldPosition(at); this.end.getWorldPosition(tip); from.copy(tip).sub(at); to.copy(goal).sub(at); if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) continue;
      turn.setFromUnitVectors(from.normalize(), to.normalize()); joint.getWorldQuaternion(world).premultiply(turn); joint.quaternion.copy(joint.parent!.getWorldQuaternion(parent).invert().multiply(world)).normalize(); joint.updateWorldMatrix(false, true);
    }
    return this.end.getWorldPosition(tip).distanceTo(target);
  }
}
