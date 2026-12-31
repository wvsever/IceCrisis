import { AnimationMixer, MathUtils, type AnimationAction, type Object3D } from 'three';

const { clamp } = MathUtils;
/** Seconds to blend from one clip to the next. */
export const BLEND = 0.12;

/** CPU-only clip state. No mixer, action, skeleton or renderer is shared. */
export interface ClipBlendSnapshot {
  clips: { name: string; duration: number; time: number; weight: number }[];
}

/** Plays factory clips at chosen times and weights. The game state decides both, so nothing can drift out of step. */
export class ClipBlender {
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private readonly weights = new Map<string, number>();

  constructor(model: Object3D) {
    this.mixer = new AnimationMixer(model);
    for (const clip of model.animations) {
      const action = this.mixer.clipAction(clip);
      action.play();
      action.setEffectiveWeight(0);
      this.actions.set(clip.name, action);
      this.weights.set(clip.name, 0);
    }
  }

  /** Forgets the model. */
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }

  length(name: string) { return this.actions.get(name)?.getClip().duration ?? 1; }

  snapshot(): ClipBlendSnapshot {
    return { clips: Array.from(this.actions, ([name, action]) => ({
      name, duration: this.length(name), time: action.time, weight: this.weights.get(name)!,
    })) };
  }

  /** Refuse mismatched asset clips rather than apply a plausible but wrong pose. */
  restore(snapshot: ClipBlendSnapshot): void {
    const byName = new Map(snapshot.clips.map(clip => [clip.name, clip]));
    if (byName.size !== snapshot.clips.length || byName.size !== this.actions.size ||
        [...this.actions].some(([name]) => {
          const clip = byName.get(name);
          return !clip || clip.duration !== this.length(name) || !Number.isFinite(clip.time) ||
            clip.time < 0 || clip.time > clip.duration || !Number.isFinite(clip.weight) ||
            clip.weight < 0 || clip.weight > 1;
        })) throw Error('recovery animation clip mismatch');
    for (const [name, action] of this.actions) {
      const clip = byName.get(name)!;
      action.time = clip.time;
      action.setEffectiveWeight(clip.weight);
      this.weights.set(name, clip.weight);
    }
    this.mixer.update(0);
  }

  /** Sets a clip's time; loops wrap around, other clips stop on their last pose. */
  at(name: string, time: number, loop = false) {
    const action = this.actions.get(name), length = this.length(name);
    if (action) action.time = loop ? ((time % length) + length) % length : clamp(time, 0, length - 1e-4);
  }

  /** Moves along a single convex blend of the current and desired poses, including on interruption. */
  show(wanted: Readonly<Record<string, number>>, seconds: number) {
    let total = 0, current = 0;
    for (const [name, weight] of this.weights) {
      total += wanted[name] ?? 0;
      current += weight;
    }
    // A missing target must not fade the visible pose to the bind pose.
    if (total > 0) {
      let distance = 0;
      for (const [name, weight] of this.weights)
        distance = Math.max(distance, Math.abs((wanted[name] ?? 0) / total - weight));
      // One shared interpolation fraction preserves the relative outgoing weights.
      // Moving at a bounded rate along this segment is invariant to subdivisions
      // while the target is unchanged. The first picture has no outgoing pose.
      const fraction = current === 0 || distance === 0 ? 1 : clamp(seconds / (BLEND * distance), 0, 1);
      for (const [name, weight] of this.weights) {
        const goal = (wanted[name] ?? 0) / total;
        this.weights.set(name, fraction === 1 ? goal : weight + (goal - weight) * fraction);
      }
    }
    for (const [name, action] of this.actions) action.setEffectiveWeight(this.weights.get(name)!);
    this.mixer.update(0);
  }
}
