import { Vector3, type Object3D } from 'three';
import type { Doing, Pace } from './breathing.ts';
import { ClipBlender } from './clips.ts';
import { PawLevel } from './paw-level.ts';
import { Shake } from './shake.ts';
import { Springs } from './springs.ts';
import { Turning } from './turning.ts';

/** An animal that is moved by its clips, with everything that makes it look alive on top, in the one order that works. */
export class Mover {
  readonly clips: ClipBlender;
  readonly shake: Shake;
  /** The bend of its body in a turn. It stays straight unless the game calls `turning.follow`. */
  readonly turning: Turning;
  private readonly springs: Springs;
  private readonly paws: PawLevel;
  private readonly model: Object3D;

  /** Make it while the model still has its resting pose. */
  constructor(model: Object3D, pace: Pace) {
    this.model = model;
    // Springs and paws measure in the world, so the size has to be known.
    model.updateWorldMatrix(true, true);
    this.clips = new ClipBlender(model);
    this.shake = new Shake(model, pace);
    this.turning = new Turning(model);
    this.springs = new Springs(model, model.getWorldScale(new Vector3()).y);
    this.paws = new PawLevel(model);
  }

  /** The animal was put somewhere else, or was not drawn for a while. */
  reset() { this.springs.reset(); this.turning.reset(); this.shake.reset(); this.paws.reset(); }

  /** First: which clips it wears, after `clips.at` has set their times. */
  pose(wanted: Readonly<Record<string, number>>, seconds: number) {
    this.springs.release();
    this.turning.release();
    this.shake.release();
    this.paws.release();
    this.clips.show(wanted, seconds);
  }

  /** Last, when the animal stands where this picture has it. `higher` tells how far the snow at a place lies above that under the animal; null when it stands on nothing uneven. `level` is how far a paw at a place has to go up or down because the body leans. */
  settle(doing: Doing, speed: number, seconds: number, higher: ((x: number, z: number) => number) | null, level: ((x: number, z: number) => number) | null = null) {
    this.model.parent?.updateWorldMatrix(true, false);
    this.shake.apply(doing, speed, seconds);
    this.turning.apply();
    this.springs.apply(seconds);
    this.paws.apply(higher, seconds, level);
  }

  /** How far the snow lifts the leg that ends in these toes. */
  raised(toes: Object3D) { return this.paws.raised(toes); }

  dispose() { this.clips.dispose(); }
}
