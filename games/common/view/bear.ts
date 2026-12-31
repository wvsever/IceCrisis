import { AnimationMixer, Group, MathUtils, Mesh, type AnimationAction, type AnimationClip, type MeshStandardMaterial, type Object3D } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Pose } from '../net/pilot.ts';
import type { Walker } from '../../../arctic-engine/sim/walker.ts';
import { Coat } from './coat.ts';
import { release } from '../../../arctic-engine/ice/floes.ts';

const { clamp, damp, lerp } = MathUtils;
/** Metres in one cycle of each gait, for a bear of size 1. */
const WALK = 0.42, RUN = 1.24;
export interface BearModel { scene: Group; animations: AnimationClip[] }

/** The approved bear, moved by the state of a walker. Every bear has a full coat; `fur` is for the one that is watched, which gets finer layers. */
export class BearView {
  readonly root = new Group(); private readonly tilt = new Group(); private readonly size: number; private readonly mixer: AnimationMixer;
  private readonly clips = new Map<string, { action: AnimationAction; weight: number; length: number }>();
  private stride = 0; private pitch = 0; /** How far it lies in the water. */ private sunk = 0; private landed = 9; private mode = 'ground'; private time = Math.random() * 9;
  /** A paw came down since the last picture. */ stepped = false;
  /** Water and snow in its hair. */ readonly coat: Coat; private readonly body: Group;
  /** How far the snow that is drawn under it lies over the height of the rules. */ ground = 0;
  constructor(model: BearModel, size: number, fur: boolean) {
    this.size = size; const body = this.body = clone(model.scene) as Group; this.mixer = new AnimationMixer(body);
    body.traverse((o: Object3D) => { o.frustumCulled = false; if (!(o instanceof Mesh)) return; const m = o.material as MeshStandardMaterial; m.envMapIntensity = 0.75; o.receiveShadow = true; o.castShadow = true; });
    this.coat = new Coat(body, size, fur);
    for (const c of model.animations) { const action = this.mixer.clipAction(c); action.play(); const weight = c.name === 'idle' ? 1 : 0; action.setEffectiveWeight(weight); this.clips.set(c.name, { action, weight, length: c.duration }); }
    body.scale.setScalar(size); this.tilt.add(body); this.root.add(this.tilt); this.mixer.update(0);
  }
  private at(name: string, time: number, loop: boolean) { const c = this.clips.get(name)!; c.action.time = loop ? ((time % c.length) + c.length) % c.length : clamp(time, 0, c.length - 1e-3); }

  /** `lift` is how much the sea raises what it stands or swims in. `climbs` is how many ticks a climb takes. */
  update(w: Walker, pose: Pose, lift: number, climbs: number, seconds: number) {
    const speed = Math.hypot(w.vx, w.vz), want: Record<string, number> = {}; this.time += seconds; this.landed += seconds; this.stepped = false;
    if (w.mode === 'ground' && this.mode === 'air') this.landed = 0; this.mode = w.mode;
    let pitch = 0, dy = 0; this.at('idle', this.time, true);
    if (w.mode === 'climb') { const u = clamp(w.since / climbs, 0, 1); this.at('climb', 0.42 + u * (this.clips.get('climb')!.length - 0.42), false); want.climb = 1; pitch = -0.7 * (1 - u) ** 1.4; }
    else if (w.mode === 'swim' || w.mode === 'out') { this.at('swim', this.time * (w.mode === 'out' ? 0.35 : 0.75 + speed * 0.2), true); want.swim = 1; dy = -0.17 * this.size; if (w.mode === 'out') pitch = -0.35; }
    else if (w.mode === 'air') { const t = w.since / 60; if (t < 0.28 && w.vy > 0) { this.at('launch', t + 0.08, false); want.launch = 1; } else { this.at('airborne', clamp(t * 0.7, 0, 0.5), false); want.airborne = 1; } pitch = clamp(-w.vy * 0.035, -0.28, 0.3); }
    else if (this.landed < 0.26 && speed < 1.5) { this.at('land', 0.17 + this.landed, false); want.land = 1; }
    else {
      const s = this.size, walk = clamp(speed / (0.65 * s), 0, 1), run = clamp((speed - 1 * s) / (1.4 * s), 0, 1), before = this.stride; this.stride += (seconds * speed) / (lerp(WALK, RUN, run) * s);
      this.stepped = speed > 0.3 && Math.floor(before * 2) !== Math.floor(this.stride * 2);
      this.at('walk', this.stride * this.clips.get('walk')!.length, true); this.at('run', this.stride * this.clips.get('run')!.length, true); Object.assign(want, { idle: 1 - walk, walk: walk * (1 - run), run: walk * run });
    }
    const k = 1 - Math.exp(-seconds / 0.06); for (const [name, c] of this.clips) { c.weight = lerp(c.weight, want[name] ?? 0, k); c.action.setEffectiveWeight(c.weight); } this.mixer.update(0);
    this.sunk = damp(this.sunk, dy, 7, seconds); this.pitch = damp(this.pitch, pitch, 11, seconds); this.tilt.rotation.x = this.pitch; this.root.position.set(pose.x, pose.y + lift + this.sunk + this.ground, pose.z); this.root.rotation.y = pose.yaw;
    this.coat.update(w, -pose.y / this.size + 0.1, seconds);
  }
  /** Gives back what this bear alone had. The model and the coat are shared with the others. */
  dispose() { release(this.root); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.body); this.coat.dispose(); this.root.removeFromParent(); this.root.clear(); }
}
