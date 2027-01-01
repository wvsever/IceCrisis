import { AnimationMixer, MathUtils, Matrix4, Mesh, Object3D, Vector3, type AnimationClip } from 'three';
import type { ClipBlender } from './clips.ts';

const { clamp, lerp } = MathUtils;
const TIPS = ['fingersL', 'fingersR', 'toesL', 'toesR'] as const;
/** How far above its lowest place a paw still stands, in metres for a bear of size 1. */
const STANDS = 0.002;
/** The joints alone, to be moved without touching the bear. */
function joints(o: Object3D): Object3D { const copy = new Object3D().copy(o, false); for (const child of o.children) if (!(child instanceof Mesh)) copy.add(joints(child)); return copy; }
const known = new WeakMap<AnimationClip, number>();

/**
 * Metres that a bear of size 1 covers in one cycle of a clip, measured in the clip itself: a paw on the ground goes back under the body exactly as fast
 * as the body goes forward. A bear that is moved by this length never slides, whatever the factory makes of the clip. 0 where there is no such clip.
 */
export function cycleLength(model: Object3D, name: string): number {
  const clip = model.animations.find((c) => c.name === name); if (!clip) return 0;
  const before = known.get(clip); if (before !== undefined) return before;
  const body = joints(model), mixer = new AnimationMixer(body), action = mixer.clipAction(clip), at = new Vector3(), into = new Matrix4(), ways: number[] = []; action.play();
  const tips = TIPS.flatMap((tip) => body.getObjectByName(tip) ?? []), paths = tips.map(() => [] as [number, number][]);
  // At the poses that the factory made: between two of them a standing paw rises and sinks a little.
  const times = clip.tracks.map((t) => t.times).reduce((a, b) => (b.length > a.length ? b : a));
  for (const time of times) {
    action.time = Math.min(time, clip.duration - 1e-4); mixer.update(0); body.updateMatrixWorld(true); into.copy(body.matrixWorld).invert();
    tips.forEach((tip, k) => { at.setFromMatrixPosition(tip.matrixWorld).applyMatrix4(into); paths[k]!.push([at.y, at.z]); });
  }
  for (const path of paths) {
    const low = Math.min(...path.map(([y]) => y)) + STANDS;
    for (let n = 1; n < path.length; n++) { const [y, z] = path[n - 1]!, [up, on] = path[n]!; if (y < low && up < low) ways.push(((z - on) * clip.duration) / (times[n]! - times[n - 1]!)); }
  }
  mixer.stopAllAction(); mixer.uncacheRoot(body); const length = ways.sort((a, b) => a - b)[ways.length >> 1] ?? 0;
  if (!(length > 0)) throw new Error(`The clip ${name} does not go anywhere`); known.set(clip, length); return length;
}

/** Speeds in metres a second, for a bear of size 1, between which one gait goes over into the next. The speeds at which the games let a bear walk and run lie outside them. */
const LOPES = [0.8, 1.3] as const, GALLOPS = [1.95, 2.85] as const;
const over = (speed: number, [from, to]: readonly [number, number]) => clamp((speed - from) / (to - from), 0, 1);

/** Carries a bear over the ground: it walks, lopes and gallops by the way that it covers. All gaits share one phase, so they can be mixed. */
export class Gait {
  /** Cycles so far; a paw comes down about twice in each. */ phase = 0;
  private readonly clips: ClipBlender; private readonly size: number; private readonly long: { walk: number; run: number; gallop: number };
  constructor(model: Object3D, clips: ClipBlender, size: number) { this.clips = clips; this.size = size; this.long = { walk: cycleLength(model, 'walk'), run: cycleLength(model, 'run'), gallop: cycleLength(model, 'gallop') }; }
  /** `speed` is in metres a second, below 0 for backwards; `walks`: it only walks, however fast, as when it pushes something. Returns how much it wears of each clip. */
  go(speed: number, seconds: number, walks = false): Record<string, number> {
    const { long, size, clips } = this, u = Math.abs(speed) / size, moves = clamp(u / 0.12, 0, 1), lopes = walks ? 0 : over(u, LOPES), gallops = walks || !long.gallop ? 0 : over(u, GALLOPS);
    this.phase += (seconds * speed) / (lerp(lerp(long.walk, long.run, lopes), long.gallop, gallops) * size);
    for (const name of ['walk', 'run', 'gallop']) clips.at(name, this.phase * clips.length(name), true);
    return { idle: 1 - moves, walk: moves * (1 - lopes), run: moves * lopes * (1 - gallops), gallop: moves * lopes * gallops };
  }
}
