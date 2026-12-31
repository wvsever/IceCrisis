import { Vector3, type Object3D } from 'three';

/** A rounded stick: every point within `radius` of the line between `a` and `b`. */
export interface Limb { readonly a: Vector3; readonly b: Vector3; readonly radius: number }

type End = readonly [joint: string, along: number];
/** The drawn bear, coat included, as limbs between points along its joints (metres from the start of the joint). */
const LIMBS: readonly (readonly [End, End, number])[] = [
  [['pelvis', 0.14], ['chest', 0], 0.21],
  [['chest', 0], ['neck1', 0], 0.20],
  [['neck1', 0], ['neck2', 0], 0.17],
  [['neck2', 0], ['head', 0], 0.15],
  [['head', 0], ['head', 0.22], 0.10],
  ...['L', 'R'].flatMap((side) => [
    [[`upperarm.${side}`, 0], [`forearm.${side}`, 0], 0.10], [[`forearm.${side}`, 0], [`paw.${side}`, 0], 0.08], [[`paw.${side}`, 0], [`fingers.${side}`, 0.04], 0.09],
    [[`thigh.${side}`, 0], [`shin.${side}`, 0], 0.13], [[`shin.${side}`, 0], [`foot.${side}`, 0], 0.08], [[`foot.${side}`, 0], [`toes.${side}`, 0.04], 0.09],
  ] as const),
];

/** Where the drawn bear is. For drawing only: the rules have their own, simpler shape. */
export class BearBody {
  readonly limbs: Limb[] = [];
  private readonly ends: { joint: Object3D; along: Vector3; at: Vector3 }[] = [];

  constructor(model: Object3D) {
    const add = (joint: Object3D, along: Vector3) => { const at = new Vector3(); this.ends.push({ joint, along, at }); return at; };
    // The loader leaves the dots out of names.
    const find = (name: string) => model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
    for (const [[from, start], [to, end], radius] of LIMBS) {
      const a = find(from), b = find(to);
      if (a && b) this.limbs.push({ a: add(a, new Vector3(0, start, 0)), b: add(b, new Vector3(0, end, 0)), radius });
    }
    // Temporary shapes have no such joints: one limb along the whole bear.
    if (!this.limbs.length) this.limbs.push({ a: add(model, new Vector3(0, 0.45, -0.25)), b: add(model, new Vector3(0, 0.5, 0.45)), radius: 0.24 });
  }

  /** Call after the bear has its pose for this picture. */
  update() { for (const { joint, along, at } of this.ends) joint.localToWorld(at.copy(along)); }
}
