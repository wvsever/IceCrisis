import { AnimationMixer, Group, MathUtils, Mesh, MeshStandardMaterial, type AnimationAction, type AnimationClip, type Object3D } from 'three';
import { raycast, type V3 } from '../sim/solid';
import { TUNE, type Game } from '../sim/game';

export const SCALE = 1.7;
/** Metres covered by one cycle of the gaits at this size. */
const WALK_STRIDE = 0.72, RUN_STRIDE = 2.1;
const { clamp, damp, lerp } = MathUtils;

/** Plays clips of the approved bear at chosen times and weights. */
export class Clips {
  private readonly mixer: AnimationMixer;
  private readonly actions = new Map<string, AnimationAction>();
  private readonly weights = new Map<string, number>();
  constructor(model: Object3D, clips: AnimationClip[]) {
    this.mixer = new AnimationMixer(model);
    for (const c of clips) { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(c.name === 'idle' ? 1 : 0); this.actions.set(c.name, a); this.weights.set(c.name, c.name === 'idle' ? 1 : 0); }
    model.traverse((o) => { o.frustumCulled = false; });
  }
  length(name: string) { return this.actions.get(name)!.getClip().duration; }
  at(name: string, time: number, loop = false) { const l = this.length(name); this.actions.get(name)!.time = loop ? ((time % l) + l) % l : clamp(time, 0, l - 1e-3); }
  show(wanted: Record<string, number>, seconds: number, blend = 0.1) {
    const k = 1 - Math.exp(-seconds / (blend * 0.5));
    for (const [n, w] of this.weights) { const next = lerp(w, wanted[n] ?? 0, k); this.weights.set(n, next); this.actions.get(n)!.setEffectiveWeight(next); }
    this.mixer.update(0);
  }
}

/** Makes the model fit for this light: it was painted for a darker scene. */
export function dress(model: Object3D) {
  model.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material as MeshStandardMaterial;
    m.envMapIntensity = 0.7;
    if (m.name === 'bear-fur') { o.castShadow = false; m.alphaTest = 0.4; }
  });
}

/** Draws the bear from the state of the game. */
export class BearView {
  readonly root = new Group();
  private readonly tilt = new Group();
  private readonly clips: Clips;
  private readonly head: Object3D | undefined;
  private readonly neck: Object3D | undefined;
  private readonly jaw: Object3D | undefined;
  private stride = 0;
  private back = 0;
  private pitch = 0;
  private landed = 9;
  private yaw = 0;
  /** Set when a paw comes down, for prints and steps. */
  stepped = false;

  constructor(model: Object3D, clips: AnimationClip[]) {
    dress(model);
    this.clips = new Clips(model, clips);
    this.head = model.getObjectByName('head'); this.neck = model.getObjectByName('neck1'); this.jaw = model.getObjectByName('jaw');
    model.scale.setScalar(SCALE);
    this.tilt.add(model);
    this.root.add(this.tilt);
  }

  land() { this.landed = 0; }

  update(game: Game, at: V3, seconds: number) {
    const { mode, modeTime, vel } = game, speed = Math.hypot(vel[0], vel[2]), clips = this.clips, wanted: Record<string, number> = {};
    this.landed += seconds;
    this.stepped = false;
    clips.at('idle', game.time, true);
    let pitch = 0, dy = 0, reach = 0, moving = speed, sink = 0;
    if (mode === 'grip') moving = game.shove ? 2 / TUNE.push : 0;
    const direction = mode === 'grip' && game.shove && game.shove.dir[0] * game.wall[0] + game.shove.dir[2] * game.wall[1] < 0 ? -1 : 1;
    if (mode === 'hang' || mode === 'climb') {
      // The clip starts with the paws reaching for the edge; hanging holds it there.
      const t = mode === 'hang' ? 0.42 + Math.sin(game.time * 1.7) * 0.02 : 0.42 + clamp(modeTime / TUNE.climbTime, 0, 1) * (clips.length('climb') - 0.42);
      clips.at('climb', t); wanted.climb = 1;
      const u = mode === 'hang' ? 0 : clamp(modeTime / TUNE.climbTime, 0, 1);
      pitch = -0.75 * (1 - u) ** 1.5; dy = 0.12 * (1 - u); reach = -0.1 * (1 - u);
    } else if (mode === 'swim') {
      clips.at('swim', game.time * (0.7 + speed * 0.18), true); wanted.swim = 1;
      pitch = game.under ? clamp(-vel[1] * 0.22, -0.6, 0.6) : 0; dy = game.under ? 0 : 0.02;
    } else if (mode === 'air') {
      if (modeTime < 0.3 && vel[1] > 0) { clips.at('launch', modeTime + 0.08); wanted.launch = 1; } else { clips.at('airborne', clamp(modeTime * 0.7, 0, 0.5)); wanted.airborne = 1; }
      pitch = clamp(-vel[1] * 0.035, -0.28, 0.3);
    } else if (this.landed < 0.28 && speed < 1.5) { clips.at('land', 0.17 + this.landed); wanted.land = 1; }
    else {
      const walk = clamp(moving / 1.1, 0, 1), run = clamp((moving - 1.6) / 2.2, 0, 1), before = this.stride;
      this.stride += (seconds * moving * direction) / lerp(WALK_STRIDE, RUN_STRIDE, run);
      if (Math.floor(before * 2) !== Math.floor(this.stride * 2)) this.stepped = moving > 0.3;
      clips.at('walk', this.stride * clips.length('walk'), true); clips.at('run', this.stride * clips.length('run'), true);
      Object.assign(wanted, { idle: 1 - walk, walk: walk * (1 - run), run: walk * run });
      if (mode === 'grip') { pitch = 0.05; reach = 0.05; }
    }
    if (mode === 'dead') { sink = clamp(modeTime * 1.6, 0, 0.35); }
    clips.show(wanted, seconds);

    if (game.roaring > 0) {
      const t = TUNE.roarTime - game.roaring, open = clamp(t * 7, 0, 1) * clamp(game.roaring * 4, 0, 1), shake = Math.sin(t * 55) * 0.025 * open;
      if (this.jaw) this.jaw.rotation.x += 0.62 * open;
      if (this.neck) this.neck.rotation.x -= 0.2 * open;
      if (this.head) { this.head.rotation.x -= 0.22 * open; this.head.rotation.z += shake; }
    }

    // Her body is longer than the box the rules use, so she stands back from a wall in front of her.
    const fx = Math.sin(game.yaw), fz = Math.cos(game.yaw), ahead = mode === 'climb' || mode === 'hang' ? 9 : raycast(game.level.boxes, [at[0], at[1] + 0.9, at[2]], [fx, 0, fz], 1.25);
    this.back = damp(this.back, clamp(1.12 - ahead, 0, 0.62), 14, seconds);
    this.pitch = damp(this.pitch, pitch, 12, seconds);
    this.yaw = game.yaw;
    this.root.position.set(at[0] - fx * (this.back - reach), at[1] + dy - sink, at[2] - fz * (this.back - reach));
    this.root.rotation.y = this.yaw;
    this.tilt.rotation.x = this.pitch;
  }
}
