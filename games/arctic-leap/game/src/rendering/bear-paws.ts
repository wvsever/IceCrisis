import { Quaternion, Vector3, type Object3D } from 'three';

const LEGS = [['upperarm', 'forearm', 'paw', 'fingers'], ['thigh', 'shin', 'foot', 'toes']] as const;
/** Seconds in which a leg follows a step in the snow. */
const FOLLOW = 0.05;
/** Straighter than this share of its length a leg is not made. */
const STRAIGHT = 0.995;

interface Leg { upper: Object3D; lower: Object3D; foot: Object3D; toes: Object3D; pose: [Quaternion, Quaternion, Quaternion]; offset: number }

const root = new Vector3(), knee = new Vector3(), end = new Vector3(), toe = new Vector3(), axis = new Vector3(), bend = new Vector3(), from = new Vector3(), to = new Vector3();
const world = new Quaternion(), parent = new Quaternion(), turn = new Quaternion(), flat = new Quaternion();

/** Turns a joint so that `child`, now at `is`, comes to lie towards `wanted`. */
function point(joint: Object3D, at: Vector3, is: Vector3, wanted: Vector3) {
  turn.setFromUnitVectors(from.subVectors(is, at).normalize(), to.subVectors(wanted, at).normalize());
  face(joint, turn.multiply(joint.getWorldQuaternion(world)));
}
function face(joint: Object3D, wanted: Quaternion) {
  joint.quaternion.copy(joint.parent!.getWorldQuaternion(parent).invert().multiply(wanted)).normalize();
  joint.updateWorldMatrix(false, true);
}

/** Bends each leg so that its paw is as far above the snow under it as the clip has it above flat ground. Visual only. */
export class PawLevel {
  private readonly legs: Leg[] = [];

  constructor(private readonly model: Object3D) {
    const find = (name: string) => model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
    for (const names of LEGS) for (const side of ['L', 'R']) {
      const [upper, lower, foot, toes] = names.map((name) => find(`${name}.${side}`));
      if (upper && lower && foot && toes) this.legs.push({ upper, lower, foot, toes, offset: 0, pose: [upper.quaternion.clone(), lower.quaternion.clone(), foot.quaternion.clone()] });
    }
  }

  reset() { for (const leg of this.legs) leg.offset = 0; }

  /** Call before the clips are applied, like the springs. */
  release() { for (const { upper, lower, foot, pose } of this.legs) { upper.quaternion.copy(pose[0]); lower.quaternion.copy(pose[1]); foot.quaternion.copy(pose[2]); } }

  /** Call after the clips and the position of the bear are set. `higher` tells how much higher than under the bear the snow lies at a place; null off the ice. */
  apply(higher: ((x: number, z: number) => number) | null, seconds: number) {
    const share = 1 - Math.exp(-Math.max(0, seconds) / FOLLOW);
    this.model.updateMatrixWorld(true);
    for (const leg of this.legs) {
      const { upper, lower, foot, toes, pose } = leg;
      pose[0].copy(upper.quaternion); pose[1].copy(lower.quaternion); pose[2].copy(foot.quaternion);
      toes.getWorldPosition(toe);
      leg.offset += ((higher ? higher(toe.x, toe.z) : 0) - leg.offset) * share;
      if (Math.abs(leg.offset) < 5e-4) continue;
      upper.getWorldPosition(root); lower.getWorldPosition(knee); foot.getWorldPosition(end);
      const a = root.distanceTo(knee), b = knee.distanceTo(end), before = root.distanceTo(end);
      // The knee keeps to its side of the line from hip to foot.
      bend.subVectors(knee, root);
      end.y += leg.offset;
      axis.subVectors(end, root);
      const reach = Math.min(Math.max(axis.length(), Math.abs(a - b) + 1e-3), Math.max(before, STRAIGHT * (a + b)));
      axis.normalize();
      end.copy(root).addScaledVector(axis, reach);
      bend.addScaledVector(axis, -bend.dot(axis));
      if (bend.lengthSq() < 1e-8) continue;
      const along = (a * a - b * b + reach * reach) / (2 * reach), out = Math.sqrt(Math.max(0, a * a - along * along));
      const goal = root.clone().addScaledVector(axis, along).addScaledVector(bend.normalize(), out);
      foot.getWorldQuaternion(flat);
      point(upper, root, knee, goal);
      point(lower, lower.getWorldPosition(knee), foot.getWorldPosition(toe), end);
      face(foot, flat);
    }
  }
}
