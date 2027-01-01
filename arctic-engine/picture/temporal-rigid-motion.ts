import { Matrix4 } from 'three';
import { clipReprojection } from './temporal-reprojection.ts';
import { TemporalSequence, type TemporalSample } from './temporal-sequence.ts';

/** For a rigid surface with unchanged local geometry, the current clip
 * coordinates can be mapped to previous clip via the two object MVPs.
 * Includes camera and object motion, translation, rotation and scale.
 * This is NOT a valid substitute for skinning, morphing or shader deformation. */
export function rigidClipReprojection(currentVP: Matrix4, currentWorld: Matrix4,
  previousVP: Matrix4, previousWorld: Matrix4): Matrix4 | null {
  return clipReprojection(currentVP.clone().multiply(currentWorld), previousVP.clone().multiply(previousWorld));
}

interface Snapshot { clip: Matrix4; }

/** One explicitly admitted rigid object's CPU history, bounded by the
 * presentation sequence. The caller must replace this owner when geometry,
 * material coverage or object identity changes. No scene traversal or GPU
 * resources. Untracked objects are never implicitly treated as static. */
export class RigidMotionHistory {
  private generation=-1;
  private readonly snapshots=new Map<number, Snapshot>();

  private readonly sequence: TemporalSequence;

  constructor(sequence: TemporalSequence) { this.sequence = sequence; }

  /** Snapshot matrices at main-pass submission, before asynchronous fences
   * or a later simulation update can mutate them. Return a transform only
   * if the exact immediately preceding sample is already committed.
   * In-flight predecessors deliberately produce no eligible history. */
  stage(ticket: TemporalSample, viewProjection: Matrix4, world: Matrix4): Matrix4 | null {
    if (!this.sequence.isPending(ticket)) return null;
    const state=this.sequence.diagnostics();
    if (this.generation!==state.generation) {
      this.snapshots.clear();
      this.generation=state.generation;
    }
    if (this.snapshots.has(ticket.index)) throw Error('Duplicate rigid motion snapshot');
    for (const index of this.snapshots.keys())
      if (index<ticket.index-1) this.snapshots.delete(index);
    const clip=viewProjection.clone().multiply(world);
    // Validate the actual product, not just its individual factors.
    if (!clipReprojection(clip,clip)) return null;
    const previous=this.snapshots.get(ticket.index-1);
    this.snapshots.set(ticket.index,{clip});
    return previous && ticket.index>0 && state.acceptedSamples===ticket.index
      ? clipReprojection(clip,previous.clip) : null;
  }

  /** For diagnostics/tests, not an authorization or GPU-history receipt. */
  get retainedSnapshots() {
    return this.generation===this.sequence.diagnostics().generation ? this.snapshots.size : 0;
  }
}
