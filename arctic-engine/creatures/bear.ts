import { Group, MathUtils, Mesh, type AnimationClip, type EventDispatcher, type MeshStandardMaterial, type Object3D } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Walker } from '../sim/walker.ts';
import { Mover } from './mover.ts';
import { Coat } from './coat.ts';

const { clamp, damp, lerp } = MathUtils;
/** Metres in one cycle of each gait, for a bear of size 1. */
export const WALK = 0.42, RUN = 1.24;
/** The same for a cub, which steps shorter: YOUNG_WALK and YOUNG_RUN in 3d-factory/producer/bear_motion.py. */
export const CUB_WALK = 0.3, CUB_RUN = 0.95;
/** Metres per second, for a bear of size 1, at which it walks and runs in full strides, and swims as hard as it can. */
const PACE = { walkSpeed: 0.65, runSpeed: 2.4, swimSpeed: 1.6 };
/** What the engine calls the ways in which a walker moves. */
const DOING = { ground: 'ice', air: 'air', swim: 'swim', out: 'swim', climb: 'climb' } as const;
/** Where a bear is drawn: between two steps of the rules, or a little beside them after a correction. */
type Pose = Pick<Walker, 'x' | 'y' | 'z' | 'yaw'>;
/** Lets go of what the renderer keeps for something that is drawn no more. Its material lives on, so the renderer cannot know by itself. */
const release = (o: Object3D) => o.traverse((m) => { if (m instanceof Mesh) (m as unknown as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); });
export interface BearModel { scene: Group; animations: AnimationClip[] }

/** The approved bear, moved by the state of a walker. Every bear has a full coat; `fur` is for the one that is watched, which gets finer layers. */
export class BearView {
  readonly root = new Group(); private readonly tilt = new Group(); private readonly size: number; private readonly strides: readonly [number, number]; readonly mover: Mover;
  private stride = 0; private pitch = 0; /** How far it lies in the water. */ private sunk = 0; private landed = 9; private mode = 'ground'; private time = Math.random() * 9;
  /** A paw came down since the last picture. */ stepped = false;
  /** Water and snow in its hair. */ readonly coat: Coat;
  /** How far the snow that is drawn under it lies over the height of the rules. */ ground = 0;
  /** How far the drawn snow at a place lies above that under the bear; null where nobody measured it. */ higher: ((x: number, z: number) => number) | null = null;
  constructor(model: BearModel, size: number, fur: boolean, cub = false) {
    this.size = size; this.strides = cub ? [CUB_WALK, CUB_RUN] : [WALK, RUN]; const body = clone(model.scene) as Group; body.animations = model.animations;
    body.traverse((o: Object3D) => { o.frustumCulled = false; if (!(o instanceof Mesh)) return; const m = o.material as MeshStandardMaterial; m.envMapIntensity = 0.75; o.receiveShadow = true; o.castShadow = true; });
    this.coat = new Coat(body, size, fur, this.root);
    body.scale.setScalar(size); this.tilt.add(body); this.root.add(this.tilt); this.mover = new Mover(body, { walkSpeed: PACE.walkSpeed * size, runSpeed: PACE.runSpeed * size, swimSpeed: PACE.swimSpeed * size }); this.mover.pose({ idle: 1 }, 0);
  }
  private at(name: string, time: number, loop: boolean) { this.mover.clips.at(name, time, loop); }

  /** `lift` is how much the sea raises what it stands or swims in. `climbs` is how many ticks a climb takes. */
  update(w: Walker, pose: Pose, lift: number, climbs: number, seconds: number) {
    const speed = Math.hypot(w.vx, w.vz), want: Record<string, number> = {}; this.time += seconds; this.landed += seconds; this.stepped = false;
    if (w.mode === 'ground' && this.mode === 'air') this.landed = 0; this.mode = w.mode;
    let pitch = 0, dy = 0; this.at('idle', this.time, true);
    if (w.mode === 'climb') { const u = clamp(w.since / climbs, 0, 1); this.at('climb', 0.42 + u * (this.mover.clips.length('climb') - 0.42), false); want.climb = 1; pitch = -0.7 * (1 - u) ** 1.4; }
    else if (w.mode === 'swim' || w.mode === 'out') { this.at('swim', this.time * (w.mode === 'out' ? 0.35 : 0.75 + speed * 0.2), true); want.swim = 1; dy = -0.17 * this.size; if (w.mode === 'out') pitch = -0.35; }
    else if (w.mode === 'air') { const t = w.since / 60; if (t < 0.28 && w.vy > 0) { this.at('launch', t + 0.08, false); want.launch = 1; } else { this.at('airborne', clamp(t * 0.7, 0, 0.5), false); want.airborne = 1; } pitch = clamp(-w.vy * 0.035, -0.28, 0.3); }
    else if (this.landed < 0.26 && speed < 1.5) { this.at('land', 0.17 + this.landed, false); want.land = 1; }
    else {
      const s = this.size, walk = clamp(speed / (0.65 * s), 0, 1), run = clamp((speed - 1 * s) / (1.4 * s), 0, 1), before = this.stride; this.stride += (seconds * speed) / (lerp(...this.strides, run) * s);
      this.stepped = speed > 0.3 && Math.floor(before * 2) !== Math.floor(this.stride * 2);
      this.at('walk', this.stride * this.mover.clips.length('walk'), true); this.at('run', this.stride * this.mover.clips.length('run'), true); Object.assign(want, { idle: 1 - walk, walk: walk * (1 - run), run: walk * run });
    }
    this.mover.pose(want, seconds);
    this.sunk = damp(this.sunk, dy, 7, seconds); this.pitch = damp(this.pitch, pitch, 11, seconds); this.tilt.rotation.x = this.pitch; this.root.position.set(pose.x, pose.y + lift + this.sunk + this.ground, pose.z); this.root.rotation.y = pose.yaw;
    this.mover.settle({ mode: DOING[w.mode], charge: -1 }, speed, seconds, w.mode === 'ground' ? this.higher : null);
    this.coat.update(w, -pose.y / this.size + 0.1, seconds);
  }
  /** Gives back what this bear alone had. The model and the coat are shared with the others. */
  dispose() { release(this.root); this.mover.dispose(); this.coat.dispose(); this.root.removeFromParent(); this.root.clear(); }
}
