import { AnimationMixer, Group, Mesh, Quaternion, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Models } from './models';

const SIZE = 1.75, RIGHT = new Vector3(1, 0, 0), UP = new Vector3(0, 1, 0);

/** Where the paws hold the wheel, measured from the floor of the boat under the bear. */
const WHEEL = new Vector3(0.19, 0.93, 0.2);

/** The approved bear, standing on its hind legs with its paws on the wheel. */
export class Driver {
  readonly root = new Group();
  private readonly model: Object3D;
  private readonly rest = new Map<Object3D, Quaternion>();

  /** The fur costs a lot to draw, so only the player's own bear has it. */
  constructor(bear: Models['bear'], fur: boolean) {
    const model = this.model = clone(bear.scene);
    const mixer = new AnimationMixer(model); mixer.clipAction(bear.animations.find((a) => a.name === 'idle')!).play(); mixer.update(0);
    model.traverse((o) => {
      o.frustumCulled = false;
      if (!(o instanceof Mesh)) return;
      const m = o.material as MeshStandardMaterial; m.envMapIntensity = 0.7;
      o.receiveShadow = true; o.castShadow = m.name !== 'bear-fur';
      if (m.name === 'bear-fur') { m.alphaTest = 0.4; o.visible = fur; }
    });
    model.scale.setScalar(SIZE);
    this.root.add(model);
    // Upright: the whole bear leans back, then its hind paws are put on the floor and its front paws on the wheel.
    model.rotation.x = -0.95; model.position.set(0, 0.29 * SIZE, 0.58 * SIZE - 0.62);
    for (const [side, x] of [['L', 1], ['R', -1]] as const) {
      this.reach([`shin${side}`, `thigh${side}`], `foot${side}`, new Vector3(0.24 * x, 0.15, -0.68)); this.aim(`foot${side}`, `toes${side}`, new Vector3(0.1 * x, -0.3, 1));
      this.reach([`forearm${side}`, `upperarm${side}`], `paw${side}`, new Vector3(WHEEL.x * x, WHEEL.y, WHEEL.z)); this.aim(`paw${side}`, `fingers${side}`, new Vector3(-0.15 * x, -0.25, 1));
    }
    this.bend('neck1', 0.32); this.bend('neck2', 0.26); this.bend('head', 0.2);
    model.traverse((o) => this.rest.set(o, o.quaternion.clone()));
  }

  /** Between the jaws, in the world. */
  mouth(to: Vector3) { const jaw = this.bone('jaw'), tongue = this.bone('tongue'); if (jaw && tongue) { jaw.getWorldPosition(to); to.lerp(tongue.getWorldPosition(new Vector3()), 2.3); } return to; }
  /** Looks into the bend; `helm` is -1 to 1, right is positive. */
  look(helm: number) {
    for (const [name, part] of [['neck1', 0.12], ['neck2', 0.16], ['head', 0.22]] as const) { const b = this.bone(name); if (b) { b.quaternion.copy(this.rest.get(b)!); this.turn(b, UP, -helm * part); } }
  }
  // The loader removes dots from names.
  private bone(name: string) { return this.model.getObjectByName(name); }
  private bend(name: string, angle: number) { const b = this.bone(name); if (b) this.turn(b, RIGHT, angle); }
  /** Turns two bones until the end of the limb is at a point. */
  private reach(chain: string[], end: string, goal: Vector3) {
    for (let n = 0; n < 30; n++) for (const name of chain) this.swing(this.bone(name), this.bone(end), (from) => goal.clone().sub(from));
  }
  /** Points a bone, seen to its child, in a direction. */
  private aim(name: string, child: string, direction: Vector3) { this.swing(this.bone(name), this.bone(child), () => direction.clone()); }
  private swing(b: Object3D | undefined, end: Object3D | undefined, to: (from: Vector3) => Vector3) {
    if (!b || !end) return;
    this.root.updateMatrixWorld(true);
    const from = b.getWorldPosition(new Vector3()), now = end.getWorldPosition(new Vector3()).sub(from).normalize(), turn = new Quaternion().setFromUnitVectors(now, to(from).normalize());
    const above = b.parent!.getWorldQuaternion(new Quaternion());
    b.quaternion.premultiply(above.clone().invert().multiply(turn).multiply(above));
  }
  /** Turns a bone around an axis of the boat. */
  private turn(b: Object3D, axis: Vector3, angle: number) {
    let q = new Quaternion();
    for (let p = b.parent; p && p !== this.root; p = p.parent) q = p.quaternion.clone().multiply(q);
    b.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis.clone().applyQuaternion(q.invert()), angle));
  }
}
