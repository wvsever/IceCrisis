import { MathUtils, Quaternion, Vector3, type Object3D } from 'three';
import { turn } from '../core/angles.ts';

const { clamp, damp } = MathUtils;
/** Shares of the bend that the joints take, as seen from above. The body goes back by the share of the chest, so the chest keeps the heading, the hindquarters trail and the head is ahead. */
const SHARES = [['pelvis', -0.25], ['chest', 0.45], ['neck1', 0.18], ['neck2', 0.17], ['head', 0.15]] as const, BODY = -0.45;
/** How fast the hindquarters come after the head, a second, the largest bend in radians, and how fast it shows. */
const AFTER = 6, MOST = 0.6, SHOWS = 14;
/** How much of the lean that would hold a runner upright in its turn, and the most of it in radians: an animal on four legs needs little. */
const LEANS = 0.3, LEAN_MOST = 0.13, GRAVITY = 9.8;

/** A long animal does not turn in one piece: the head goes first, the spine bends, the hindquarters follow, and at speed it leans into the turn. For the eye only. */
export class Turning {
  /** Bend from tail to chest in radians, above 0 when it turns to its left. */ bend = 0;
  /** To set on what holds the model, about its own axes: how far the body trails the heading, and how far it leans. */ yaw = 0; roll = 0;
  private hind: number | null = null; /** The joints are turned away from the clips. */ private bent = false;
  private readonly joints: { joint: Object3D; share: number; pose: Quaternion }[] = [];
  private readonly up = new Vector3(0, 1, 0); private readonly part = new Quaternion(); private readonly world = new Quaternion();

  constructor(model: Object3D) { for (const [name, share] of SHARES) { const joint = model.getObjectByName(name); if (joint) this.joints.push({ joint, share, pose: joint.quaternion.clone() }); } }

  /** Before the animal is placed. `heading` is where the rules have it look, `free` is false while something else holds its body, as when it climbs. */
  follow(heading: number, speed: number, seconds: number, free = true) {
    this.hind ??= heading; this.hind += turn(heading - this.hind) * (1 - Math.exp(-AFTER * Math.max(0, seconds)));
    const behind = clamp(turn(heading - this.hind), -MOST, MOST); this.hind = heading - behind;
    this.bend = damp(this.bend, free ? behind : 0, SHOWS, seconds); this.yaw = this.bend * BODY;
    // Hindquarters that stay this far behind tell how fast it turns.
    this.roll = damp(this.roll, free ? -clamp(((speed * this.bend * AFTER) / GRAVITY) * LEANS, -LEAN_MOST, LEAN_MOST) : 0, SHOWS, seconds);
  }
  /** How far a paw at (x, z) has to go up or down again, because the body above it leans. `root` is where the animal stands. */
  level(x: number, z: number, root: { x: number; z: number }, heading: number) { const way = heading + this.yaw; return -Math.sin(this.roll) * ((x - root.x) * Math.cos(way) - (z - root.z) * Math.sin(way)); }
  reset() { this.hind = null; this.bend = this.yaw = this.roll = 0; }

  /** Before the clips, like the springs. */
  release() { if (!this.bent) return; this.bent = false; for (const { joint, pose } of this.joints) joint.quaternion.copy(pose); }
  /** After the clips, before the paws. Parents come before their children in the list. */
  apply() {
    if (Math.abs(this.bend) < 1e-3) return;
    this.bent = true; for (const { joint, pose } of this.joints) pose.copy(joint.quaternion);
    for (const { joint, share } of this.joints) {
      // A turn about the vertical of the world, written in that of the parent.
      this.part.setFromAxisAngle(this.up, this.bend * share); joint.parent!.getWorldQuaternion(this.world);
      joint.quaternion.premultiply(this.part.multiply(this.world).premultiply(this.world.invert())); joint.updateWorldMatrix(false, false);
    }
  }
}
