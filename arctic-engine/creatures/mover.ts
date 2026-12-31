import { Vector3, type Object3D } from 'three';
import type { Doing, Pace } from './breathing.ts';
import { ClipBlender } from './clips.ts';
import { PawLevel } from './paw-level.ts';
import { Shake } from './shake.ts';
import { Springs } from './springs.ts';

/** An animal that is moved by its clips, with everything that makes it look alive on top, in the one order that works. */
export class Mover {
  readonly clips: ClipBlender;
  readonly shake: Shake;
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
    this.springs = new Springs(model, model.getWorldScale(new Vector3()).y);
    this.paws = new PawLevel(model);
  }

  /** The animal was put somewhere else, or was not drawn for a while. */
  reset() { this.springs.reset(); this.shake.reset(); this.paws.reset(); }

  /** First: which clips it wears, after `clips.at` has set their times. */
  pose(wanted: Readonly<Record<string, number>>, seconds: number) {
    this.springs.release();
    this.shake.release();
    this.paws.release();
    this.clips.show(wanted, seconds);
  }

  /** Last, when the animal stands where this picture has it. `higher` tells how far the snow at a place lies above that under the animal; null when it stands on nothing uneven. */
  settle(doing: Doing, speed: number, seconds: number, higher: ((x: number, z: number) => number) | null) {
    this.model.parent?.updateWorldMatrix(true, false);
    this.shake.apply(doing, speed, seconds);
    this.springs.apply(seconds);
    this.paws.apply(higher, seconds);
  }

  /** How far the snow lifts the leg that ends in these toes. */
  raised(toes: Object3D) { return this.paws.raised(toes); }

  dispose() { this.clips.dispose(); }
}
