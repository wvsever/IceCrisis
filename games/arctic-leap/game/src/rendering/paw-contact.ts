import { Vector3 } from 'three';
import { floePose, floeTop, toLocal, toWorld, type Floe } from '../simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../simulation/shapes';
import type { BearMode } from '../simulation/simulation';
import type { Paw } from '../feedback/moments';

export interface LegPose {
  readonly root: Vector3;
  readonly joint: Vector3;
  /** Ankle/wrist pivot, not the mesh sole. */
  readonly end: Vector3;
  /** World-space sole marker supplied by the rig adapter. */
  readonly sole: Vector3;
}
export interface ContactLimits {
  /** Maximum displacement of the end pivot, in metres. */
  readonly reach: number;
  /** Anatomical joint flexion range in radians: zero is straight. */
  readonly minFlex: number;
  readonly maxFlex: number;
  /** Maximum angular departure of either segment from the animated pose. */
  readonly maxCorrection: number;
}
export interface LegCorrection {
  readonly joint: Vector3;
  readonly end: Vector3;
  /** Sole normal for a supported top; orientation application belongs to the rig adapter. */
  readonly normal: Vector3;
  readonly errorBefore: number;
  readonly errorAfter: number;
  readonly penetrationBefore: number;
  readonly penetrationAfter: number;
  /** Residual contact motion relative to the locked platform, in metres per sample. */
  readonly sliding: number | null;
}
const finite = (v: Vector3) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const EPS = 1e-6;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const paws: readonly Paw[] = ['FL', 'FR', 'HL', 'HR'];

/** Analytic two-link solution in world space. Never mutates the input pose.
 * Keep lengths and animated bend plane; reject singular or out-of-budget corrections.
 * Bounds are adapter supplied, not inferred anatomical guarantees. */
export function solveLeg(pose: LegPose, target: Vector3, limits: ContactLimits): { joint: Vector3; end: Vector3 } | null {
  const { root, joint, end, sole } = pose;
  const { reach, minFlex, maxFlex, maxCorrection } = limits;
  if (![root, joint, end, sole, target].every(finite) ||
      ![reach, minFlex, maxFlex, maxCorrection].every(Number.isFinite) ||
      reach < 0 || minFlex < 0 || maxFlex > Math.PI || minFlex > maxFlex ||
      maxCorrection < 0 || maxCorrection > Math.PI) return null;
  const upper = joint.clone().sub(root), lower = end.clone().sub(joint);
  const a = upper.length(), b = lower.length();
  if (a < EPS || b < EPS) return null;
  const delta = target.clone().sub(end);
  if (delta.length() > reach) return null;
  const axis = target.clone().sub(root), d = axis.length();
  if (d < EPS || d > a + b || d < Math.abs(a - b)) return null;
  const flex = Math.acos(clamp((d*d - a*a - b*b) / (2*a*b), -1, 1));
  if (flex < minFlex || flex > maxFlex) return null;
  axis.divideScalar(d);
  const bend = upper.clone().addScaledVector(axis, -upper.dot(axis));
  const along = (a*a - b*b + d*d) / (2*d), height = Math.sqrt(Math.max(0, a*a - along*along));
  if (height < EPS || bend.lengthSq() < EPS*EPS) return null;
  const nextJoint = root.clone().addScaledVector(axis, along).addScaledVector(bend.normalize(), height);
  if (upper.angleTo(nextJoint.clone().sub(root)) > maxCorrection ||
      lower.angleTo(target.clone().sub(nextJoint)) > maxCorrection) return null;
  return { joint: nextJoint, end: target.clone() };
}

interface Anchor { floe: number; x: number; z: number; lastResidual?: Vector3 }
interface PawState { stance: boolean; anchor?: Anchor }
/** One instance per rendered bear; call reset on restart or rig replacement.
 * Input phase comes from evaluated clip contact metadata, not visual proximity alone.
 * The current authoritative collision top is horizontal, not the decorative snow mesh.
 * This module is deliberately independent of the animation mixer and simulation writes. */
export class PawContacts {
  private readonly states = new Map<Paw, PawState>();
  private lastTime = -Infinity;
  reset() { this.states.clear(); this.lastTime = -Infinity; }

  update(mode: BearMode, floe: Floe | undefined, time: number,
    stance: Readonly<Record<Paw, boolean>>, poses: Readonly<Partial<Record<Paw, LegPose>>>,
    limits: Readonly<Partial<Record<Paw, ContactLimits>>>): Partial<Record<Paw, LegCorrection>> {
    if (!Number.isFinite(time) || time < this.lastTime || !floe || (mode !== 'ice' && mode !== 'climb')) {
      this.reset();
      return {};
    }
    this.lastTime = time;
    const surface = floePose(floe, time), top = floeTop(floe), outline = FLOE_SHAPES[floe.model].outline;
    const result: Partial<Record<Paw, LegCorrection>> = {};
    for (const paw of paws) {
      const pose = poses[paw], bounds = limits[paw], previous = this.states.get(paw);
      // A caller must explicitly authorize forepaw stance during climb. No hindpaw
      // top contacts before the simulation returns to ice.
      const planted = stance[paw] && (mode !== 'climb' || paw === 'FL' || paw === 'FR');
      if (!planted || !pose || !bounds || !finite(pose.sole)) { this.states.delete(paw); continue; }
      let anchor = previous?.anchor;
      if (anchor && anchor.floe !== floe.id) { this.states.delete(paw); anchor = undefined; }
      if (!anchor && (!previous?.stance || previous.anchor?.floe !== undefined && previous.anchor.floe !== floe.id)) {
        const local = toLocal(surface, pose.sole.x, pose.sole.z);
        // No snapping to another floe or to open water, including forgiven landing edges.
        if (edgeInfo(outline, local.x, local.z).inset >= 0)
          anchor = { floe: floe.id, ...local };
      }
      this.states.set(paw, { stance: true, anchor });
      if (!anchor) continue;
      const world = toWorld(surface, anchor.x, anchor.z);
      const target = new Vector3(world.x, top, world.z);
      const offset = pose.sole.clone().sub(pose.end);
      const solved = solveLeg(pose, target.clone().sub(offset), bounds);
      if (!solved) {
        // Do not chase an unreachable planted point or recapture it each frame.
        this.states.set(paw, { stance: true });
        continue;
      }
      const after = solved.end.clone().add(offset);
      const actualLocal = toLocal(surface, after.x, after.z);
      const residual = new Vector3(actualLocal.x - anchor.x, after.y - top, actualLocal.z - anchor.z);
      result[paw] = {
        ...solved, normal: new Vector3(0, 1, 0),
        errorBefore: pose.sole.distanceTo(target), errorAfter: after.distanceTo(target),
        penetrationBefore: Math.max(0, top - pose.sole.y), penetrationAfter: Math.max(0, top - after.y),
        sliding: anchor.lastResidual ? Math.hypot(residual.x - anchor.lastResidual.x, residual.z - anchor.lastResidual.z) : null,
      };
      anchor.lastResidual = residual;
    }
    return result;
  }
}
