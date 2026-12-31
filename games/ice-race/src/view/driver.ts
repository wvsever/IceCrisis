import { AnimationMixer, Group, Mesh, Quaternion, SkinnedMesh, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { breath } from './breath.ts';
import { Forms } from './bear-forms.ts';
import { Coat, FUR, type Fur } from './fur.ts';
import type { Models } from './models.ts';

const SIZE = 1.75, RIGHT = new Vector3(1, 0, 0), UP = new Vector3(0, 1, 0), AHEAD = new Vector3(0, 0, 1);

const SIDES = [['L', 1], ['R', -1]] as const, goal = new Vector3();
/** Height of the floor in a boat. */
export const FLOOR = 0.12;
/** What the bear steers with, measured from the floor under it: where its left paw holds it (the right one mirrors that), the line that it turns around, and how far it turns at full helm, in radians. */
export interface Hold { paw: Vector3; middle: Vector3; axis: Vector3; turn: number }
/** The wheel of a boat; it stands in the boat as `boat.ts` puts it there. */
export const WHEEL_AT = new Vector3(0, 1.08, 0.36), WHEEL_LEAN = -0.5, WHEEL_TURN = 1.3;
const WHEEL: Hold = { paw: new Vector3(0.19, 0.93, 0.2), middle: WHEEL_AT.clone().setY(WHEEL_AT.y - FLOOR), axis: new Vector3(0, 0, 1).applyAxisAngle(RIGHT, WHEEL_LEAN), turn: WHEEL_TURN };
/** The arms are worked out once, for this many places of the wheel from hard left to hard right. In between they are mixed. */
const PLACES = 9, LEAN = { roll: 0.16, yaw: 0.2 };
type Arms = readonly (readonly (readonly [string, Quaternion])[])[];
const known = new WeakMap<Object3D, Map<Hold, Arms>>();

/** The approved bear, standing on its hind legs with its paws on the wheel. */
export class Driver {
  readonly root = new Group();
  private readonly model: Object3D;
  private readonly rest = new Map<Object3D, Quaternion>(); private readonly bones = new Map<string, Object3D>();
  private air: ReturnType<typeof breath> | null = null;

  /** Real fur, where the graphics can do that. */
  private readonly coat: Coat | null = null; readonly fur: Fur | null = null; private readonly forms: Forms;
  private upright?: Quaternion;
  private readonly arms: { bone: Object3D; places: Quaternion[] }[];
  private readonly grip: Hold;

  /** Without real fur, only the player's own bear has the fur of the model, as that costs a lot to draw. */
  constructor(bear: Models['bear'], mine: boolean, hold: Hold = WHEEL) {
    this.grip = hold;
    const model = this.model = clone(bear.scene);
    const mixer = new AnimationMixer(model); mixer.clipAction(bear.animations.find((a) => a.name === 'idle')!).play(); mixer.update(0);
    model.traverse((o) => {
      o.frustumCulled = false;
      if (!(o instanceof Mesh)) return;
      const m = o.material as MeshStandardMaterial; m.envMapIntensity = 0.7;
      o.receiveShadow = true; o.castShadow = m.name !== 'bear-fur';
      if (m.name === 'bear-fur') { m.alphaTest = 0.4; o.visible = mine && !FUR.on; }
    });
    model.scale.setScalar(SIZE);
    this.root.add(model);
    // Upright: the whole bear leans back, then its hind paws are put on the floor and its front paws on the wheel.
    model.rotation.x = -0.95; model.position.set(0, 0.29 * SIZE, 0.58 * SIZE - 0.62);
    for (const [side, x] of SIDES) {
      this.reach([`shin${side}`, `thigh${side}`], `foot${side}`, new Vector3(0.24 * x, 0.15, -0.68)); this.aim(`foot${side}`, `toes${side}`, new Vector3(0.1 * x, -0.3, 1));
    }
    this.bend('neck1', 0.32); this.bend('neck2', 0.26); this.bend('head', 0.2);
    // All bears are alike, so the first one finds out for the others how to hold the wheel.
    const all = known.get(bear.scene) ?? new Map<Hold, Arms>(); known.set(bear.scene, all);
    const arms = all.get(hold) ?? Array.from({ length: PLACES }, (_, n) => this.hold(hold, (n / (PLACES - 1)) * 2 - 1)); all.set(hold, arms);
    this.arms = arms[0]!.map(([name], k) => ({ bone: this.bone(name)!, places: arms.map((a) => a[k]![1]) }));
    this.steer(0);
    model.traverse((o) => this.rest.set(o, o.quaternion.clone()));
    // Its simulated locks up close, and layers of hair from afar.
    const small: SkinnedMesh[] = []; model.traverse((o) => { if (o instanceof SkinnedMesh && !['bear-fur', 'bear-coat'].includes((o.material as MeshStandardMaterial).name)) small.push(o); });
    if (FUR.on) { this.coat = new Coat(model as Group, SIZE, true, this.root, mine); this.fur = this.coat.locks; }
    const skins: SkinnedMesh[] = []; model.traverse((o) => { if (o instanceof SkinnedMesh && (o.material as MeshStandardMaterial).name !== 'bear-fur') skins.push(o); }); this.forms = new Forms(FUR.on ? small : skins, SIZE, !!this.fur);
  }

  /** Between the jaws, in the world. */
  mouth(to: Vector3) { const jaw = this.bone('jaw'), tongue = this.bone('tongue'); if (jaw && tongue) { jaw.getWorldPosition(to); to.lerp(tongue.getWorldPosition(new Vector3()), 2.3); } return to; }
  /** Both arms with the paws on the wheel, when that is turned to `helm`. */
  private hold({ paw, middle, axis, turn }: Hold, helm: number) {
    const moved: [string, Quaternion][] = [], keep = (name: string) => { const b = this.bone(name); if (b) moved.push([name, b.quaternion.clone()]); }, chest = this.bone('chest');
    // The shoulders go into the bend, so the arms can be seen to steer from behind as well.
    if (chest) { this.upright ??= chest.quaternion.clone(); chest.quaternion.copy(this.upright); this.turn(chest, AHEAD, helm * LEAN.roll); this.turn(chest, UP, -helm * LEAN.yaw); keep('chest'); }
    for (const [side, x] of [['L', 1], ['R', -1]] as const) {
      const on = (v: Vector3) => v.applyAxisAngle(axis, helm * turn);
      // With the elbows out, as someone who holds on to a wheel in the waves.
      this.aim(`upperarm${side}`, `forearm${side}`, new Vector3(x, -0.25, 0.1)); this.aim(`forearm${side}`, `paw${side}`, new Vector3(-0.2 * x, -0.1, 1));
      this.reach([`forearm${side}`, `upperarm${side}`], `paw${side}`, on(new Vector3(paw.x * x, paw.y, paw.z).sub(middle)).add(middle));
      // The paw goes along with the rim for a part, as a wrist does.
      this.aim(`paw${side}`, `fingers${side}`, new Vector3(-0.15 * x, -0.25, 1).applyAxisAngle(axis, helm * turn * 0.5));
      for (const name of [`upperarm${side}`, `forearm${side}`, `paw${side}`]) keep(name);
    }
    return moved;
  }
  /** Moves the arms with the wheel; `helm` is -1 to 1, right is positive. */
  steer(helm: number) {
    const at = Math.max(0, Math.min(PLACES - 1, ((helm + 1) / 2) * (PLACES - 1))), n = Math.min(PLACES - 2, Math.floor(at));
    for (const { bone, places } of this.arms) bone.quaternion.slerpQuaternions(places[n]!, places[n + 1]!, at - n);
  }
  /**
   * Looks into the bend; `helm` is -1 to 1, right is positive. `gaze`: where it looks besides, in radians to the left. `brace`: how hard the boat speeds
   * up, 1, or brakes, -1; the back bends against that. It comes after `steer`: seen from near by (`close`) the paws then find the wheel again.
   */
  look(helm: number, gaze: number, brace: number, time: number, close: boolean) {
    const back = -brace * 0.1 + Math.sin(time * 2.6) * 0.012, chest = this.bone('chest'); if (chest) this.turn(chest, RIGHT, back);
    for (const [name, part, yaw, nod] of [['neck1', 0.12, 0.2, back * -0.3], ['neck2', 0.16, 0.26, back * -0.3], ['head', 0.22, 0.34, back * -0.4 + Math.abs(gaze) * 0.05]] as const) {
      const b = this.bone(name); if (!b) continue; b.quaternion.copy(this.rest.get(b)!); this.turn(b, RIGHT, nod); this.turn(b, UP, gaze * yaw - helm * part);
    }
    const { paw, middle, axis, turn } = this.grip;
    if (close) { this.root.updateWorldMatrix(true, true); for (const [side, x] of SIDES) this.reach([`forearm${side}`, `upperarm${side}`], `paw${side}`, this.root.localToWorld(goal.set(paw.x * x, paw.y, paw.z).sub(middle).applyAxisAngle(axis, helm * turn).add(middle)), 3); }
  }
  /** From how far it is seen decides how much of it is drawn. */
  seen(far: number) { this.forms.seen(far); if (this.fur) this.coat!.state.set(this.fur.wet, 1, 0, 0); }
  dispose() { this.coat?.dispose(); this.forms.dispose(); }
  /** Its breath shows in the cold air. */
  breathe(time: number, fast: number) { if (!this.air) { this.air = breath(); this.root.add(this.air.mesh); } this.air.update(this.root.worldToLocal(this.mouth(goal)), time, fast); }
  // The loader removes dots from names.
  private bone(name: string) { let b = this.bones.get(name); if (!b) { b = this.model.getObjectByName(name); if (b) this.bones.set(name, b); } return b; }
  private bend(name: string, angle: number) { const b = this.bone(name); if (b) this.turn(b, RIGHT, angle); }
  /** Turns two bones until the end of the limb is at a point. */
  private reach(chain: string[], end: string, goal: Vector3, times = 30) {
    for (let n = 0; n < times; n++) for (const name of chain) this.swing(this.bone(name), this.bone(end), (from) => goal.clone().sub(from));
  }
  /** Points a bone, seen to its child, in a direction. */
  private aim(name: string, child: string, direction: Vector3) { this.swing(this.bone(name), this.bone(child), () => direction.clone()); }
  private swing(b: Object3D | undefined, end: Object3D | undefined, to: (from: Vector3) => Vector3) {
    if (!b || !end) return;
    b.updateWorldMatrix(true, true);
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
