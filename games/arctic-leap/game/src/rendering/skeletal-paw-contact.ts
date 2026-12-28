import { Bone, Object3D, Quaternion, Vector3 } from 'three';
import type { Paw } from '../feedback/moments';
import { floePose, toLocal, type Floe } from '../simulation/course';
import type { BearMode } from '../simulation/simulation';
import { PawContacts, type ContactLimits, type LegPose } from './paw-contact';

const PAWS = ['FL', 'FR', 'HL', 'HR'] as const;
const EPS = 1e-5;
interface Limb {
  upper: Bone; lower: Bone; foot: Bone; tip: Bone;
  /** Sole proxy in the tip bone frame, calibrated from the canonical rest pose. */
  sole: Vector3;
}
export interface AppliedContact {
  /** Distances in metres, sampled after actual bone updates, not solver predictions. */
  errorBefore: number;
  errorAfter: number;
  penetrationBefore: number;
  penetrationAfter: number;
  sliding: number | null;
  /** True when a requested correction was rejected by the rig adapter. */
  rejected: boolean;
}
type Rotations = [Quaternion, Quaternion, Quaternion];
const bones = (l: Limb) => [l.upper, l.lower, l.foot] as const;
const save = (l: Limb): Rotations => [l.upper.quaternion.clone(), l.lower.quaternion.clone(), l.foot.quaternion.clone()];
const restore = (l: Limb, q: Rotations) => bones(l).forEach((b, i) => b.quaternion.copy(q[i]!));

/** Reject non-rigid parent transforms (including shear and reflections), rather than
 * applying a world-space quaternion as though it were a valid local correction. */
function rigid(o: Object3D): boolean {
  const x = new Vector3().setFromMatrixColumn(o.matrixWorld, 0);
  const y = new Vector3().setFromMatrixColumn(o.matrixWorld, 1);
  const z = new Vector3().setFromMatrixColumn(o.matrixWorld, 2);
  return [x, y, z].every(v => Math.abs(v.lengthSq() - 1) < EPS) &&
    Math.abs(x.dot(y)) < EPS && Math.abs(y.dot(z)) < EPS &&
    Math.abs(z.dot(x)) < EPS && x.clone().cross(y).dot(z) > 0;
}
function sole(l: Limb): Vector3 { return l.tip.localToWorld(l.sole.clone()); }
function sample(l: Limb): LegPose {
  return { root: l.upper.getWorldPosition(new Vector3()), joint: l.lower.getWorldPosition(new Vector3()),
    end: l.foot.getWorldPosition(new Vector3()), sole: sole(l) };
}
function worldRotation(b: Bone, desired: Quaternion) {
  const parent = b.parent!.getWorldQuaternion(new Quaternion());
  b.quaternion.copy(parent.invert().multiply(desired)).normalize();
  b.updateWorldMatrix(false, true);
}
function aim(b: Bone, child: Bone, target: Vector3): boolean {
  const origin = b.getWorldPosition(new Vector3());
  const from = child.getWorldPosition(new Vector3()).sub(origin), to = target.clone().sub(origin);
  if (from.lengthSq() < EPS*EPS || to.lengthSq() < EPS*EPS) return false;
  const delta = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
  worldRotation(b, delta.multiply(b.getWorldQuaternion(new Quaternion())));
  return true;
}

/** Recognizes only the canonical producer hierarchy (bear_rig.py). GLTFLoader may
 * strip dots. Reject missing/ambiguous names, wrong parentage, incompatible
 * rest-pose marker height and non-rigid transforms. Call before animation starts. */
function bind(model: Object3D, paw: Paw): Limb | undefined {
  const side = paw[1]!, names = paw[0] === 'F'
    ? ['upperarm', 'forearm', 'paw', 'fingers'] : ['thigh', 'shin', 'foot', 'toes'];
  const found = names.map(name => {
    const matches: Bone[] = [];
    model.traverse(o => {
      if (o instanceof Bone && (o.name === name + '.' + side || o.name === name + side)) matches.push(o);
    });
    return matches.length === 1 ? matches[0] : undefined;
  });
  const [upper, lower, foot, tip] = found;
  if (!upper?.parent || !lower || !foot || !tip || lower.parent !== upper || foot.parent !== lower || tip.parent !== foot ||
      ![upper.parent, upper, lower, foot, tip].every(rigid)) return undefined;
  const rest = model.worldToLocal(tip.getWorldPosition(new Vector3()));
  // Canonical FBALL/HBALL are 0.026 m above the ground. This is a geometric
  // proxy, not a measured skinned mesh extremum. Other rig revisions fail closed.
  if (!Number.isFinite(rest.y) || Math.abs(rest.y - 0.026) > 0.001) return undefined;
  const marker = tip.worldToLocal(model.localToWorld(rest.setY(0)));
  return { upper, lower, foot, tip, sole: marker };
}

/** Rendering-only adapter. Lifecycle: construct in rest pose; release BEFORE
 * mixer/secondary animation updates; apply AFTER them. Never write translations,
 * scale, root/body transforms, simulation state, or geometry. */
export class SkeletalPawContacts {
  private readonly contacts = new PawContacts();
  private readonly limbs = new Map<Paw, Limb>();
  private readonly saved = new Map<Paw, Rotations>();
  private previous = new Map<Paw, { x: number; z: number }>();

  constructor(private readonly model: Object3D) {
    model.updateWorldMatrix(true, true);
    for (const paw of PAWS) {
      const limb = bind(model, paw);
      if (limb) this.limbs.set(paw, limb);
    }
  }
  get supportedPaws(): readonly Paw[] { return PAWS.filter(paw => this.limbs.has(paw)); }
  release() {
    for (const [paw, q] of this.saved) restore(this.limbs.get(paw)!, q);
    this.saved.clear();
    this.model.updateWorldMatrix(true, true);
  }
  reset() { this.release(); this.contacts.reset(); this.previous.clear(); }

  apply(mode: BearMode, floe: Floe | undefined, time: number,
    stance: Readonly<Record<Paw, boolean>>, limits: Readonly<Partial<Record<Paw, ContactLimits>>>): Partial<Record<Paw, AppliedContact>> {
    // Refuse a second application without a fresh evaluated pose. Do not layer corrections.
    if (this.saved.size) return {};
    this.model.updateWorldMatrix(true, true);
    const poses: Partial<Record<Paw, LegPose>> = {};
    for (const [paw, limb] of this.limbs) {
      if ([limb.upper.parent!, limb.upper, limb.lower, limb.foot, limb.tip].every(rigid)) poses[paw] = sample(limb);
    }
    const corrections = this.contacts.update(mode, floe, time, stance, poses, limits);
    const report: Partial<Record<Paw, AppliedContact>> = {};
    const next = new Map<Paw, { x: number; z: number }>();
    const platform = floe && Number.isFinite(time) ? floePose(floe, time) : undefined;
    for (const paw of PAWS) {
      const c = corrections[paw], limb = this.limbs.get(paw), pose = poses[paw];
      if (!c || !limb || !pose) continue;
      const q = save(limb), footWorld = limb.foot.getWorldQuaternion(new Quaternion());
      const target = c.end.clone().add(pose.sole.clone().sub(pose.end));
      const top = target.y;
      // Preserve the animated foot orientation in world space, including heel
      // peel and toe articulation. Sole-normal alignment is a separate policy.
      const ok = aim(limb.upper, limb.lower, c.joint) && aim(limb.lower, limb.foot, c.end);
      if (ok) worldRotation(limb.foot, footWorld);
      let actual = sole(limb);
      const rejected = !ok || !Number.isFinite(actual.distanceTo(target)) ||
        actual.distanceTo(target) > EPS ||
        limb.lower.getWorldPosition(new Vector3()).distanceTo(c.joint) > EPS ||
        limb.foot.getWorldPosition(new Vector3()).distanceTo(c.end) > EPS;
      if (rejected) {
        restore(limb, q);
        limb.upper.updateWorldMatrix(false, true);
        actual = sole(limb);
      } else this.saved.set(paw, q);
      const local = !rejected && platform ? toLocal(platform, actual.x, actual.z) : undefined;
      const prior = c.sliding !== null ? this.previous.get(paw) : undefined;
      if (local) next.set(paw, local);
      report[paw] = {
        errorBefore: pose.sole.distanceTo(target), errorAfter: actual.distanceTo(target),
        penetrationBefore: Math.max(0, top - pose.sole.y), penetrationAfter: Math.max(0, top - actual.y),
        sliding: local && prior ? Math.hypot(local.x - prior.x, local.z - prior.z) : null, rejected,
      };
    }
    // Never bridge swing, reset, failed or unsupported samples.
    this.previous = next;
    return report;
  }
}
