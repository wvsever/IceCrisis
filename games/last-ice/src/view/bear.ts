import { DoubleSide, Group, MathUtils, Mesh, Quaternion, SkinnedMesh, Vector3, type AnimationClip, type MeshStandardMaterial, type Object3D } from 'three';
import { Coat } from '../../../../arctic-engine/creatures/coat.ts';
import { Mover } from '../../../../arctic-engine/creatures/mover.ts';
import { raycast, type V3 } from '../sim/solid';
import { TUNE, type Game } from '../sim/game';
import type { Effects } from './effects';
import type { Prints } from './light-prints';
import { COAT } from './bear-coat';
import { LIGHTS } from './light-shade';
import { own, solid, Solid, type Skin } from './solid';
import { dot, mix, smoothstep, texture, uniform, uv, vec3, vec4, type N } from './tsl';

export const SCALE = 1.7;
/** Metres covered by one cycle of the gaits at this size. */
const WALK_STRIDE = 0.72, RUN_STRIDE = 2.1;
const { clamp, damp, lerp } = MathUtils;

/** Makes a bear move: its clips, with belly, ears and tail that swing after them, breath after a run, and a shake after a swim. Give it its size first. */
export function enliven(model: Object3D, clips: AnimationClip[], size: number): Mover {
  // No clip takes her out of this ball, and it saves working out where every hair is.
  model.updateMatrixWorld(true); // The bones of a copy are still where the bear last stood, and the ball would be there too.
  model.traverse((o) => { if (o instanceof SkinnedMesh) { o.computeBoundingSphere(); o.boundingSphere!.radius *= 1.6; } });
  model.animations = clips; const mover = new Mover(model, { walkSpeed: 0.65 * size, runSpeed: 2.4 * size, swimSpeed: 1.6 * size }); mover.pose({ idle: 1 }, 0); return mover;
}

/** 0 to 1: how much of the light around her has come through blue ice. Snow in the caves is tinted the same way (see materials.ts); without it she would look yellow there. */
export const CAVE = uniform(0);
/** Paler and warmer than the picture that was painted for her; wet, the fur is darker, greyer and shines. */
const FUR: Skin = ({ color, rough }) => {
  const wet = own('wet.value', 'float'), grey = (c: N) => dot(c, vec3(0.333)), c = color.rgb.toVar();
  c.assign(mix(vec3(grey(c)), c, 0.62)); c.assign(mix(c, mix(vec3(grey(c)), c, 0.7).mul(grey(c)).mul(1.42), 0.5));
  color.rgb.assign(mix(c, mix(vec3(grey(c)), c, 0.6).mul(vec3(0.7, 0.7, 0.67)).mul(mix(0.82, 1, c.g)), wet));
  color.rgb.mulAssign(mix(vec3(1), vec3(0.84, 0.97, 1.04), CAVE)); rough.assign(mix(rough, 0.42, wet.mul(0.8)));
};
/** Single hairs and locks: bright where they catch the light, warm and dark where one looks between them. Skin without hair stays as it is. */
const HAIR: Skin = ({ color, rough }) => {
  const high = own('coat', 'texture').sample(uv()).a.toVar(), pale = smoothstep(0.12, 0.4, dot(color.rgb, vec3(0.333)));
  color.rgb.mulAssign(mix(vec3(1), mix(vec3(0.76, 0.72, 0.67), vec3(1.08, 1.08, 1.07), smoothstep(0.2, 0.75, high)), pale)); rough.addAssign(high.sub(0.6).mul(-0.12));
};
/** Makes the model fit for this light: it was painted for a darker scene. The number that comes back is how wet the fur is, 0 to 1. */
export function dress(model: Object3D, but: readonly string[] = []): { value: number } {
  const wet = { value: 0 }, made = new Map<string, Solid>();
  model.traverse((o) => {
    if (!(o instanceof Mesh) || but.includes((o.material as MeshStandardMaterial).name)) return;
    o.castShadow = o.receiveShadow = true;
    // Each bear has its own materials, so that only the one that swam is wet.
    const from = o.material as MeshStandardMaterial; let m = made.get(from.name);
    if (!m) {
      made.set(from.name, m = solid(from.clone())); m.envMapIntensity = 0.7; m.shadowSide = DoubleSide; // Or light would leak in under her paws.
      if (m.name === 'bear-fur') { m.alphaTest = 0.4; m.alphaToCoverage = true; }
      // Lamps close by never drown the shading of fur (see light-shade).
      if (m.name === 'bear-fur' || m.name === 'bear-coat') { m.fur = true; m.skins = []; m.wear(FUR, { wet }); }
      if (m.name === 'bear-coat' && COAT.map) { m.normalMap = COAT.map; m.wear(HAIR, { coat: COAT.map }); }
    }
    o.material = m; if (m.name === 'bear-fur') o.castShadow = false;
  });
  return wet;
}

/** Puts a material of the engine's coat in the light of this game. It was made for brighter scenes, and is lifted as much as the painted coat; in the caves it turns blue with it. */
function inOurLight(m: N) {
  const plain = m.colorNode ?? texture(m.map), tone = mix(vec3(1), vec3(0.84, 0.97, 1.04), CAVE).mul(1.85), c = vec4(plain); m.colorNode = vec4(c.rgb.mul(tone), m.colorNode ? c.a : 1);
  Object.assign(m, { lightsNode: LIGHTS, fur: true, within: true });
}

/** Draws the bear from the state of the game. */
export class BearView {
  readonly root = new Group();
  private readonly tilt = new Group();
  private readonly mover: Mover;
  /** Head, neck and jaw without a roar, which is put on top of everything else and taken off again before the next picture. */
  private readonly quiet: { joint: Object3D; turn: Quaternion }[] = [];
  private readonly head: Object3D | undefined;
  private readonly neck: Object3D | undefined;
  private readonly jaw: Object3D | undefined;
  private stride = 0;
  private back = 0;
  private pitch = 0;
  private landed = 9;
  private yaw = 0; private deep = 0;
  /** Set when a paw comes down, for prints and steps. */
  stepped = false;
  private readonly wet: { value: number };
  /** Each paw: where it is, how high it rests, whether it is up. Front paws first. */
  private readonly paws: { bone: Object3D; toes: Object3D; side: number; front: boolean; up: boolean; at: Vector3 }[] = [];
  private readonly wetParts: Object3D[] = [];
  private breath = 1; private touched = false; private swam = false;

  /** The engine's coat of layers and swinging locks. Without it she wears her own, painted one. */
  private readonly coat: Coat | null = null;

  /** `furry`: with the engine's coat, which takes WebGPU and a good graphics card. */
  constructor(model: Object3D, clips: AnimationClip[], furry = false) {
    this.wet = dress(model, furry ? ['bear-coat', 'bear-fur'] : []);
    this.head = model.getObjectByName('head'); this.neck = model.getObjectByName('neck1'); this.jaw = model.getObjectByName('jaw');
    for (const [name, tip, side, front] of [['pawL', 'fingersL', -1, true], ['pawR', 'fingersR', 1, true], ['footL', 'toesL', -1, false], ['footR', 'toesR', 1, false]] as const) { const bone = model.getObjectByName(name), toes = model.getObjectByName(tip); if (bone && toes) this.paws.push({ bone, toes, side, front, up: false, at: new Vector3() }); }
    for (const name of ['chest', 'belly', 'pelvis', 'neck1', 'forearmL', 'forearmR', 'shinL', 'shinR']) { const bone = model.getObjectByName(name); if (bone) this.wetParts.push(bone); }
    for (const joint of [this.head, this.neck, this.jaw]) if (joint) this.quiet.push({ joint, turn: joint.quaternion.clone() });
    model.scale.setScalar(SCALE);
    this.tilt.add(model);
    this.root.add(this.tilt);
    this.mover = enliven(model, clips, SCALE);
    if (furry) {
      this.coat = new Coat(model as Group, SCALE, true, this.root);
      const worn = new Set<N>(); this.root.traverse((o) => { if (o instanceof Mesh && !(o.material instanceof Solid)) worn.add(o.material); });
      for (const m of worn) inOurLight(m);
    }
  }

  land() { this.landed = 0; this.touched = true; }

  /** What she leaves behind: prints, kicked snow, breath, and water after a swim. `still`: ground that keeps a print. */
  marks(game: Game, effects: Effects, prints: Prints, snowy: boolean, cold: boolean, seconds: number) {
    const { mode } = game, speed = Math.hypot(game.vel[0], game.vel[2]), floor = game['floor'], ground = game.pos[1], keeps = !!floor && !floor.delta;
    const shaking = this.mover.shake.sprayPhase > 0;
    this.wet.value = mode === 'swim' ? Math.min(1, this.wet.value + seconds * 1.5) : Math.max(0, this.wet.value - seconds * (shaking ? 0.35 : 1 / 40));
    this.root.updateMatrixWorld(true);
    if (this.coat) { const { state, locks } = this.coat; state.x = this.wet.value; state.y = mode === 'swim' ? Math.max(state.y, game.under ? 1 : 0.6) : state.x ? state.y : 0; if (locks) { locks.feel(seconds); locks.wet = state.x; } }
    const wet = this.wet.value, at = new Vector3(), way = this.yaw;
    for (const p of this.paws) {
      at.setFromMatrixPosition(p.bone.matrixWorld); const high = at.y - ground, was = p.at.clone(); p.at.copy(at);
      if (mode !== 'ground' && mode !== 'grip') { p.up = true; continue; }
      if (high > 0.19) p.up = true;
      const slow = Math.hypot(at.x - was.x, at.z - was.z) < Math.max(0.6, speed * 0.5) * seconds;
      if (!p.up || !(high < 0.168) || !(slow || this.touched)) continue;
      p.up = false; if (!keeps) continue;
      const run = clamp((speed - 1.6) / 2.4, 0, 1), sole = new Vector3().setFromMatrixPosition(p.toes.matrixWorld), here: V3 = [(at.x + sole.x) / 2 + Math.sin(way) * 0.03, ground, (at.z + sole.z) / 2 + Math.cos(way) * 0.03], turn = way + p.side * 0.1 + (Math.random() - 0.5) * 0.12;
      if (this.touched) prints.press('scuff', here, turn, 0.34, 0.05, wet, p.side);
      if (snowy && speed > 0.4 && Math.random() < 0.4) prints.press('drag', [here[0] - Math.sin(way) * 0.2, ground, here[2] - Math.cos(way) * 0.2], way, 0.13 + run * 0.03, 0.012 + run * 0.008, 0, p.side);
      if (run > 0.4 && Math.random() < 0.5) prints.press('scuff', [here[0] - Math.sin(way) * 0.12, ground, here[2] - Math.cos(way) * 0.12], turn, 0.25, 0.028, 0, p.side);
      prints.press('paw', here, turn, p.front ? 0.225 : 0.21, 0.042 + run * 0.016, wet, p.side);
      if (snowy && run > 0.3) effects.kick(here, way, speed);
    }
    if (mode === 'ground') this.touched = false;
    if (wet > 0.05 && mode !== 'swim') for (let n = shaking ? Math.ceil(seconds * 240) : Math.random() < seconds * 46 * wet ** 1.5 ? 1 : 0; n > 0; n--) { at.setFromMatrixPosition(this.wetParts[Math.floor(Math.random() * this.wetParts.length)]!.matrixWorld); effects.drip([at.x + (Math.random() - 0.5) * 0.35, Math.max(ground + 0.1, at.y - (shaking ? -0.2 : 0.22)), at.z + (Math.random() - 0.5) * 0.35], shaking ? 2.6 : 0.15); }
    this.breath -= seconds * (1 + clamp(speed / 4, 0, 1) * 1.6);
    if (cold && this.root.visible && !game.under && mode !== 'dead' && this.head && (this.breath <= 0 || game.roaring > 0.35)) {
      if (this.breath <= 0) this.breath = 2.3 + Math.random() * 0.5;
      // Out of the nose, which lies ahead of the joint of the head.
      const e = this.head.matrixWorld.elements, l = Math.hypot(e[4]!, e[5]!, e[6]!); at.setFromMatrixPosition(this.head.matrixWorld);
      const nose: V3 = [at.x + (e[4]! / l) * 0.44, at.y + (e[5]! / l) * 0.44 - 0.04, at.z + (e[6]! / l) * 0.44]; effects.breath(nose, Math.atan2(e[4]!, e[6]!), game.roaring > 0.35 ? 2.4 : 1);
    }
  }

  update(game: Game, at: V3, seconds: number) {
    const { mode, modeTime, vel } = game, speed = Math.hypot(vel[0], vel[2]), clips = this.mover.clips, wanted: Record<string, number> = {};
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
    for (const { joint, turn } of this.quiet) joint.quaternion.copy(turn);
    this.mover.pose(wanted, seconds);

    // Her body is longer than the box the rules use, so she stands back from a wall in front of her.
    const fx = Math.sin(game.yaw), fz = Math.cos(game.yaw), ahead = mode === 'climb' || mode === 'hang' ? 9 : raycast(game.level.boxes, [at[0], at[1] + 0.9, at[2]], [fx, 0, fz], 1.25);
    this.back = damp(this.back, clamp(1.12 - ahead, 0, 0.62), 14, seconds);
    this.pitch = damp(this.pitch, pitch, 12, seconds);
    this.yaw = game.yaw;
    // She stands in the snow, not on it.
    this.deep = damp(this.deep, mode === 'ground' && (game.footing === 'ice' || game.footing === 'floe') ? 0.03 : 0, 10, seconds); sink += this.deep;
    this.root.position.set(at[0] - fx * (this.back - reach), at[1] + dy - sink, at[2] - fz * (this.back - reach));
    this.root.rotation.y = this.yaw;
    this.tilt.rotation.x = this.pitch;
    // She only shakes when she comes out of water, not after every ledge.
    const out = mode !== 'swim' && (mode === 'hang' || mode === 'climb' || this.swam) && this.wet.value > 0.3; this.swam = mode === 'swim';
    this.mover.settle({ mode: mode === 'swim' ? 'swim' : out ? 'climb' : mode === 'ground' && game.roaring <= 0 ? 'ice' : 'air', charge: -1 }, speed, seconds, null);
    for (const { joint, turn } of this.quiet) turn.copy(joint.quaternion);
    if (game.roaring > 0) {
      const t = TUNE.roarTime - game.roaring, open = clamp(t * 7, 0, 1) * clamp(game.roaring * 4, 0, 1), shake = Math.sin(t * 55) * 0.025 * open;
      if (this.jaw) this.jaw.rotation.x += 0.62 * open;
      if (this.neck) this.neck.rotation.x -= 0.2 * open;
      if (this.head) { this.head.rotation.x -= 0.22 * open; this.head.rotation.z += shake; }
    }
  }
}
