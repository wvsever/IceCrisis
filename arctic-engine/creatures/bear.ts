import { Group, MathUtils, Mesh, type AnimationClip, type EventDispatcher, type MeshStandardMaterial, type Object3D } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Walker } from '../sim/walker.ts';
import { Mover } from './mover.ts';
import { Coat } from './coat.ts';
import { Gait } from './gait.ts';
import { climbing } from './climb.ts';

const { clamp, damp } = MathUtils;
/** Metres per second, for a bear of size 1, at which it walks and runs in full strides, and swims as hard as it can. */
const PACE = { walkSpeed: 0.65, runSpeed: 2.4, swimSpeed: 1.6 };
/** How far its paws go into packed snow, in metres for a bear of size 1. */
const SINKS = 0.014;
/** How high the water stands on a swimming bear of size 1, above the soles it stands on: the mouth stays clear, and a strip of the back. Bears swim low and nearly flat. */
const FLOATS = 0.53;
/** What the engine calls the ways in which a walker moves. */
const DOING = { ground: 'ice', air: 'air', swim: 'swim', out: 'swim', climb: 'climb' } as const;
/** Where a bear is drawn: between two steps of the rules, or a little beside them after a correction. */
type Pose = Pick<Walker, 'x' | 'y' | 'z' | 'yaw'>;
/** Lets go of what the renderer keeps for something that is drawn no more. Its material lives on, so the renderer cannot know by itself. */
const release = (o: Object3D) => o.traverse((m) => { if (m instanceof Mesh) (m as unknown as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); });
export interface BearModel { scene: Group; animations: AnimationClip[] }

/** The approved bear, moved by the state of a walker. Every bear has a full coat; `fur` is for the one that is watched, which gets finer layers. */
export class BearView {
  readonly root = new Group(); private readonly tilt = new Group(); private readonly size: number; private readonly gait: Gait; readonly mover: Mover;
  private pitch = 0; /** How far it lies in the water. */ private sunk = 0; private landed = 9; private mode = 'ground'; /** Ticks that it has climbed, also between two steps of the rules. */ private climbed = 0; /** How far it is drawn from where the rules have it. */ private readonly beside = { x: 0, z: 0 }; private time = Math.random() * 9;
  /** A paw came down since the last picture. */ stepped = false;
  /** Water and snow in its hair. */ readonly coat: Coat;
  /** How far the snow that is drawn under it lies over the height of the rules. */ ground = 0;
  /** How far it stands in the snow. */ deep = 0;
  /** How far the drawn snow at a place lies above that under the bear; null where nobody measured it. */ higher: ((x: number, z: number) => number) | null = null;
  constructor(model: BearModel, size: number, fur: boolean) {
    this.size = size; const body = clone(model.scene) as Group; body.animations = model.animations;
    body.traverse((o: Object3D) => { o.frustumCulled = false; if (!(o instanceof Mesh)) return; const m = o.material as MeshStandardMaterial; m.envMapIntensity = 0.75; o.receiveShadow = true; o.castShadow = true; });
    this.coat = new Coat(body, size, fur, this.root);
    body.scale.setScalar(size); this.tilt.add(body); this.root.add(this.tilt); this.mover = new Mover(body, { walkSpeed: PACE.walkSpeed * size, runSpeed: PACE.runSpeed * size, swimSpeed: PACE.swimSpeed * size }); this.gait = new Gait(body, this.mover.clips, size); this.mover.pose({ idle: 1 }, 0);
  }
  /** A body that leans takes its paws along; this puts them back on the snow. */
  private readonly level = (x: number, z: number) => { const { roll, yaw } = this.mover.turning, way = this.root.rotation.y + yaw; return -Math.sin(roll) * ((x - this.root.position.x) * Math.cos(way) - (z - this.root.position.z) * Math.sin(way)); };
  private at(name: string, time: number, loop: boolean) { this.mover.clips.at(name, time, loop); }

  /** `lift` is how much the sea raises what it stands or swims in. `climbs` is how many ticks a climb takes. */
  update(w: Walker, pose: Pose, lift: number, climbs: number, seconds: number) {
    const speed = Math.hypot(w.vx, w.vz), want: Record<string, number> = {}; this.time += seconds; this.landed += seconds; this.stepped = false;
    if (w.mode === 'ground' && this.mode === 'air') this.landed = 0; if (w.mode === 'climb' && this.mode !== 'climb') this.climbed = 0; this.mode = w.mode;
    let pitch = 0, dy = 0, { y } = pose; this.at('idle', this.time, true);
    if (w.mode === 'climb') {
      this.climbed = clamp(this.climbed + seconds * 60, w.since, w.since + 1); const way = climbing(w, pose.y + this.sunk, this.climbed, climbs, this.size);
      this.at('climb', way.part * this.mover.clips.length('climb'), false); want.climb = 1; y = way.y - this.sunk; this.beside.x = Math.sin(w.yaw) * way.ahead; this.beside.z = Math.cos(w.yaw) * way.ahead;
    }
    else if (w.mode === 'swim' || w.mode === 'out') { this.at('swim', this.time * (w.mode === 'out' ? 0.35 : 0.75 + speed * 0.2), true); want.swim = 1; if (w.mode === 'out') { dy = -0.17 * this.size; pitch = -0.35; } else { dy = -FLOATS * this.size - pose.y; pitch = 0.05; } }
    else if (w.mode === 'air') { const t = w.since / 60; if (t < 0.28 && w.vy > 0) { this.at('launch', t + 0.08, false); want.launch = 1; } else { this.at('airborne', clamp(t * 0.7, 0, 0.5), false); want.airborne = 1; } pitch = clamp(-w.vy * 0.035, -0.28, 0.3); }
    else if (this.landed < 0.26 && speed < 1.5) { this.at('land', 0.17 + this.landed, false); want.land = 1; }
    else {
      const before = this.gait.phase; Object.assign(want, this.gait.go(speed, seconds));
      this.stepped = speed > 0.3 && Math.floor(before * 2) !== Math.floor(this.gait.phase * 2);
    }
    // After a climb it goes on from where its paws are, and comes to its place on the way.
    if (w.mode !== 'climb') { this.beside.x = damp(this.beside.x, 0, 4, seconds); this.beside.z = damp(this.beside.z, 0, 4, seconds); }
    this.mover.pose(want, seconds);
    this.sunk = damp(this.sunk, dy, 7, seconds); this.deep = damp(this.deep, w.mode === 'ground' ? SINKS * this.size : 0, 14, seconds); this.pitch = damp(this.pitch, pitch, 11, seconds); const { turning } = this.mover; turning.follow(pose.yaw, speed, seconds, w.mode !== 'climb' && w.mode !== 'out'); if (w.mode !== 'ground') turning.roll = damp(turning.roll, 0, 11, seconds); this.tilt.rotation.set(this.pitch, turning.yaw, turning.roll, 'YXZ'); this.root.position.set(pose.x + this.beside.x, y + lift + this.sunk + this.ground - this.deep, pose.z + this.beside.z); this.root.rotation.y = pose.yaw;
    this.mover.settle({ mode: DOING[w.mode], charge: -1 }, speed, seconds, w.mode === 'ground' ? this.higher : null, w.mode === 'ground' && Math.abs(turning.roll) > 0.004 ? this.level : null);
    this.coat.update(w, -(y + this.sunk) / this.size + 0.1, seconds);
  }
  /** Gives back what this bear alone had. The model and the coat are shared with the others. */
  dispose() { release(this.root); this.mover.dispose(); this.coat.dispose(); this.root.removeFromParent(); this.root.clear(); }
}
