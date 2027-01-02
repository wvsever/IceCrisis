import { Quaternion, Vector3, type Object3D } from 'three';

const LEGS = [['upperarm', 'forearm', 'paw', 'fingers'], ['thigh', 'shin', 'foot', 'toes']] as const;
/** Seconds in which a leg follows a step in the snow. */
const FOLLOW = 0.05;
/** Straighter than this share of its length a leg is not made. */
const STRAIGHT = 0.995;
/** Ignore sub-millimetre bend directions: the authored plane is unstable near extension. */
const BEND_EPS = 1e-4;

interface Leg { upper: Object3D; lower: Object3D; foot: Object3D; toes: Object3D; pose: [Quaternion, Quaternion, Quaternion]; pole: Vector3; offset: number }

const root = new Vector3(), knee = new Vector3(), end = new Vector3(), toe = new Vector3(), axis = new Vector3(), bend = new Vector3(), from = new Vector3(), to = new Vector3();
const originalAxis = new Vector3(), goal = new Vector3();
const world = new Quaternion(), parent = new Quaternion(), turn = new Quaternion(), flat = new Quaternion(), modelTurn = new Quaternion();

/** Project a bend direction into the plane perpendicular to the leg's reach. */
function perpendicular(direction: Vector3, along: Vector3) {
  return direction.addScaledVector(along, -direction.dot(along));
}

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

  private readonly model: Object3D;

  constructor(model: Object3D) {
    this.model = model;
    const find = (name: string) => model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
    model.updateMatrixWorld(true);
    model.getWorldQuaternion(modelTurn).invert();
    for (const names of LEGS) for (const side of ['L', 'R']) {
      const [upper, lower, foot, toes] = names.map((name) => find(`${name}.${side}`));
      if (!upper || !lower || !foot || !toes || !upper.parent || lower.parent !== upper || foot.parent !== lower) continue;
      // Record the rig's resting bend in model space, not in world space.
      // A perfectly straight rest leg has no plane: hind knees bend forward,
      // fore elbows back, along the bear's canonical local +Z forward axis.
      upper.getWorldPosition(root); lower.getWorldPosition(knee); foot.getWorldPosition(end);
      originalAxis.subVectors(end, root).normalize();
      const pole = perpendicular(new Vector3().subVectors(knee, root), originalAxis);
      if (pole.lengthSq() < BEND_EPS * BEND_EPS) pole.set(0, 0, names[0] === 'thigh' ? 1 : -1);
      else pole.normalize().applyQuaternion(modelTurn);
      this.legs.push({ upper, lower, foot, toes, pole, offset: 0, pose: [upper.quaternion.clone(), lower.quaternion.clone(), foot.quaternion.clone()] });
    }
  }

  reset() { for (const leg of this.legs) leg.offset = 0; }

  /** How far the leg that ends in these toes is lifted now, for who wants to know when its paw is down. */
  raised(toes: Object3D) { return this.legs.find((leg) => leg.toes === toes)?.offset ?? 0; }

  /** Call before the clips are applied, like the springs. */
  release() { for (const { upper, lower, foot, pose } of this.legs) { upper.quaternion.copy(pose[0]); lower.quaternion.copy(pose[1]); foot.quaternion.copy(pose[2]); } }

  /** Call after the clips and the position of the bear are set. `higher` tells how much higher than under the bear the snow lies at a place; null off the ice. `level` makes up at once for a body that leans; it is no part of `raised`. */
  apply(higher: ((x: number, z: number) => number) | null, seconds: number, level: ((x: number, z: number) => number) | null = null) {
    const share = 1 - Math.exp(-Math.max(0, seconds) / FOLLOW);
    this.model.updateMatrixWorld(true);
    for (const leg of this.legs) {
      const { upper, lower, foot, toes, pose } = leg;
      pose[0].copy(upper.quaternion); pose[1].copy(lower.quaternion); pose[2].copy(foot.quaternion);
      toes.getWorldPosition(toe);
      leg.offset += ((higher ? higher(toe.x, toe.z) : 0) - leg.offset) * share;
      const lift = leg.offset + (level ? level(toe.x, toe.z) : 0);
      if (Math.abs(lift) < 5e-4) continue;
      upper.getWorldPosition(root); lower.getWorldPosition(knee); foot.getWorldPosition(end);
      const a = root.distanceTo(knee), b = knee.distanceTo(end), before = root.distanceTo(end);
      if (Math.min(a, b) < 1e-6) continue; // no usable two-bone chain
      // Preserve the authored bend side. Project against the original axis
      // first; the changed target must not manufacture a reversed knee plane.
      originalAxis.subVectors(end, root).normalize();
      perpendicular(bend.subVectors(knee, root), originalAxis);
      const authoredBend = bend.lengthSq() >= BEND_EPS * BEND_EPS;
      end.y += lift;
      axis.subVectors(end, root);
      const distance = axis.length();
      if (distance < 1e-8) {
        if (before < 1e-8) continue;
        axis.copy(originalAxis);
      } else axis.divideScalar(distance);
      const maximum = Math.min(a + b, Math.max(before, STRAIGHT * (a + b)));
      const minimum = Math.min(maximum, Math.abs(a - b) + Math.min(1e-3, Math.min(a, b) * 0.1));
      const reach = Math.min(Math.max(distance, minimum), maximum);
      end.copy(root).addScaledVector(axis, reach);
      perpendicular(bend, axis);
      if (!authoredBend || bend.lengthSq() < BEND_EPS * BEND_EPS) {
        this.model.getWorldQuaternion(modelTurn);
        perpendicular(bend.copy(leg.pole).applyQuaternion(modelTurn), axis);
        // If the rest pole itself lies on the new reach axis, choose another
        // model-relative direction instead of normalizing a zero vector.
        if (bend.lengthSq() < 1e-8) perpendicular(bend.set(1, 0, 0).applyQuaternion(modelTurn), axis);
        if (bend.lengthSq() < 1e-8) perpendicular(bend.set(0, 1, 0).applyQuaternion(modelTurn), axis);
      }
      if (bend.lengthSq() < 1e-8) continue;
      const along = (a * a - b * b + reach * reach) / (2 * reach), out = Math.sqrt(Math.max(0, a * a - along * along));
      goal.copy(root).addScaledVector(axis, along).addScaledVector(bend.normalize(), out);
      foot.getWorldQuaternion(flat);
      point(upper, root, knee, goal);
      point(lower, lower.getWorldPosition(knee), foot.getWorldPosition(toe), end);
      face(foot, flat);
    }
  }
}
