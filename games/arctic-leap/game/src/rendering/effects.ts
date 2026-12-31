import { Group, InstancedBufferGeometry, Mesh, PlaneGeometry, Vector2, Vector4 } from 'three';
import type { ComputeBursts } from './effects/burst-compute';
import type { Spindrift } from './effects/spindrift-compute';
import { spindriftRadius } from './effects/spindrift-support';
import type { Moment, Paw } from '../feedback/moments';
import type { SwimWake } from '../feedback/swim-wake';
import { directionToWorld, floePose, floeTop, toLocal, toWorld, type Course, type FloePose } from '../simulation/course';
import { createRandom, type Vec3 } from '../simulation/math';
import { edgeInfo, FLOE_SHAPES } from '../simulation/shapes';
import { RECOVERY } from '../simulation/constants';
import type { Bear } from '../simulation/simulation';
import { DAYLIGHT, type LightProfile } from './light';
import { SHAKE_LENGTH, SHAKE_RATE } from '../../../../../arctic-engine/creatures/shake.ts';
import { BREATH, DROP, POWDER, SNOW, SPRAY, type EffectUniforms } from './effects/materials';
import { legacyEffectMaterials, type EffectMaterialFactory, type EffectMaterialPass } from './effects/material-factory';
import { Pool } from './effects/pool';
import type { BurstAmounts } from './effects/burst-kinds';
import { icePlanes } from './effects/ice-planes';
import { snowfallPool } from './effects/snowfall';
import { spriteTexture } from './effects/texture';
import { outwardStrokeVelocity, strokeWaterContact } from './effects/stroke-contact';
import type { QualityName } from './quality';

export interface EffectLevel {
  /** Sprites in the air, pieces of foam and paw prints that can exist at once. */
  air: number; foam: number; prints: number;
  /** Reserved persistent wake slots in the existing foam mesh. */
  wake: number;
  /** Drops and foam when the bear or a fish hits the water, snow in a landing or take-off and per running step. */
  splash: number; splashFoam: number; fish: number; fishFoam: number; kick: number; puff: number;
  /** Drops per second from a wet coat, puffs in one breath, and flakes in the air. */
  drips: number; breath: number; flakes: number;
}

export const EFFECTS: Record<QualityName, EffectLevel> = {
  low: { air: 90, foam: 14, prints: 24, wake: 5, splash: 24, splashFoam: 6, fish: 8, fishFoam: 2, kick: 10, puff: 1, drips: 4, breath: 0, flakes: 0 },
  medium: { air: 220, foam: 28, prints: 64, wake: 10, splash: 60, splashFoam: 11, fish: 16, fishFoam: 3, kick: 24, puff: 2, drips: 9, breath: 2, flakes: 250 },
  high: { air: 400, foam: 40, prints: 96, wake: 12, splash: 110, splashFoam: 15, fish: 28, fishFoam: 4, kick: 40, puff: 3, drips: 16, breath: 3, flakes: 600 },
};

const WET_SECONDS = 5, PRINT_SECONDS = 12;
/** A bear that pulls itself out: this many times more water runs off it at first than drips later, for this many seconds. */
const POUR = 17, POURING = 1.3;
/** A climbing bear is drawn this far ahead of its place, in metres. */
const HAULED = 0.16;
/** The water heaves as it throws itself onto the edge, and where its hind legs kick: seconds from the start of the climb, metres behind its place and to the side, share of a full splash, force and width. */
const HEAVES = [[0.10, 0.10, 0, 0.8, 0.8, 0.46], [0.32, 0.40, 0.14, 0.4, 0.75, 0.16], [0.54, 0.34, -0.14, 0.4, 0.75, 0.16]] as const;
/** Where the paws come down in the `climb` clip: seconds from its start to touching and leaving the snow, metres inside the edge and to the left, share of the snow of a landing. */
export const GRIPS = [
  [0.29, 0.88, 'FL', 0.23, 0.18, 0.4], [0.38, 1.00, 'FR', 0.22, -0.18, 0.4], [1.00, 1.50, 'FL', 0.50, 0.13, 0.25], [1.00, 1.33, 'HL', 0.02, 0.25, 0.35],
  [1.17, 2, 'FR', 0.62, -0.10, 0.25], [1.21, 1.54, 'HR', 0.05, -0.19, 0.25], [1.46, 2, 'HL', 0.21, 0.14, 0.12], [1.58, 2, 'FL', 0.63, 0.10, 0.12],
] as const;
/** Its chest and belly slide over the edge and push loose snow off it, from and until these seconds, in so many goes. */
const SLIDE = { from: 0.5, until: 0.98, goes: 6, share: 0.14 };
/** How long a paw stays down, so that its print appears as the paw leaves. */
const STANCE = { running: 0.17, walking: 0.66 };
/** Where the paws come down in a landing: to the left, and ahead. */
const LANDING = [['FL', 0.13, 0.32], ['FR', -0.13, 0.28], ['HL', 0.13, -0.16], ['HR', -0.13, -0.2]] as const;
/** Prints stay this far inside the line where the bear can stand; the ice reaches a little further. */
const PRINT_INSET = 0.04;

/** As many quads as the graphics card moves by itself. */
function quads(count: number): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry(), quad = new PlaneGeometry(1, 1);
  geometry.setIndex(quad.index).setAttribute('position', quad.getAttribute('position')).setAttribute('uv', quad.getAttribute('uv'));
  geometry.instanceCount = count;
  return geometry;
}

/** Splashes, snow, prints, breath and snowfall. Decoration only: it hears what happened and draws it. */
export class Effects {
  /** Keep this out of the mirrored scene. Nothing in it casts a shadow. */
  readonly group = new Group();
  private readonly level: EffectLevel;
  private readonly uniforms: EffectUniforms = { uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() }, uPixels: { value: 720 }, uSprites: { value: spriteTexture() } };
  readonly air: Pool;
  readonly foam: Pool;
  readonly prints: Pool;
  private readonly meshes: { pool: Pool; mesh: Mesh }[];
  private readonly floes: Vector4[];
  private readonly size = new Vector2();
  private snowfallPrepare?: (time: number) => void;
  private readonly tracks?: EffectMaterialFactory['tracks'];
  private nativeBursts?: { workload: ComputeBursts; mesh: Mesh };
  /** How much of everything an event throws up: more where the graphics card moves it. */
  private readonly amounts: EffectLevel & BurstAmounts;
  private readonly disposals: (() => void)[] = [];
  private nativeDrift?: { workload: Spindrift; mesh: Mesh };
  private random = createRandom(1);
  private wakeRandom = createRandom(1);
  private shakeRandom = createRandom(1);
  private shakePulse = 0;
  private wetUntil = 0;
  /** How many of the heaves of this climb are done. */
  private heaved: number = HEAVES.length;
  /** How many paws have come down in this climb, and how often the belly has pushed snow off the edge. */
  private gripped: number = GRIPS.length;
  private slid = SLIDE.goes;
  private lastDrip = 0;
  private nextBreath = 1;
  /** Breaths so far, for the sound. */
  breaths = 0;
  /** Rises to 1 while running and settles again. */
  effort = 0;
  private last = 0;

  constructor(private readonly course: Course, quality: QualityName, private readonly snowAt?: (floe: number, x: number, z: number) => number | null, light: LightProfile = DAYLIGHT, materials: EffectMaterialFactory = legacyEffectMaterials) {
    const level = (this.level = EFFECTS[quality]);
    this.amounts = { ...level, stroke: Math.ceil(level.fish / 4), shake: Math.ceil(level.drips / 3) };
    this.floes = course.floes.map(() => new Vector4(0, 0, 1, 0));
    this.air = new Pool(level.air, ['from', 'go', 'look', 'more']);
    this.foam = new Pool(level.foam + level.wake, ['from', 'go', 'look'], level.wake);
    this.prints = new Pool(level.prints, ['from', 'go', 'look']);
    this.meshes = [
      ...(!materials.tracks ? [{ pool: this.prints, mesh: this.add(this.prints, materials('prints', this.uniforms, this.floes, light), 1) }] : []),
      { pool: this.foam, mesh: this.add(this.foam, materials('foam', this.uniforms, this.floes, light), 0.5) },
      { pool: this.air, mesh: this.add(this.air, materials('air', this.uniforms, this.floes, light), 3) },
    ];
    const flakes = materials.flakes ?? level.flakes;
    if (flakes) {
      const pass = materials('snowfall', this.uniforms, this.floes, light, flakes);
      this.snowfallPrepare = pass.prepare;
      this.add(pass.prepare ? { geometry: quads(flakes) } : snowfallPool(flakes), pass, 2);
    }
    this.tracks = materials.tracks;
    if (materials.burst) {
      const pass = materials.burst(this.uniforms, light);
      this.nativeBursts = { workload: pass.workload, mesh: this.add({ geometry: quads(pass.workload.capacity) }, pass, 3) };
      Object.assign(this.amounts, pass.amounts);
    }
    if (materials.spindrift) {
      const pass = materials.spindrift(this.uniforms, light);
      const geometry = new InstancedBufferGeometry(), quad = new PlaneGeometry(1, 1);
      geometry.setIndex(quad.index).setAttribute('position', quad.getAttribute('position')).setAttribute('uv', quad.getAttribute('uv'));
      geometry.instanceCount = pass.workload.capacity;
      this.nativeDrift = { workload: pass.workload, mesh: this.add({ geometry }, pass, 1.5) };
    }
    this.reset();
  }

  private add(pool: { geometry: InstancedBufferGeometry }, pass: EffectMaterialPass, order: number): Mesh {
    if (pass.dispose) this.disposals.push(pass.dispose);
    const mesh = new Mesh(pool.geometry, pass.material);
    mesh.frustumCulled = false;
    // Water is drawn at 0 and would cover anything transparent beyond the bear.
    mesh.renderOrder = order;
    mesh.onBeforeRender = (renderer) => {
      this.uniforms.uPixels.value = renderer.getDrawingBufferSize(this.size).y;
      pass.sync?.();
    };
    this.group.add(mesh);
    return mesh;
  }

  /** Geometry and materials are released with the scene; the textures are not part of either. */
  dispose() { this.uniforms.uSprites.value.dispose(); for (const dispose of this.disposals.splice(0)) dispose(); }

  /** Clears the last run. */
  reset() {
    for (const { pool, mesh } of this.meshes) { pool.clear(); mesh.visible = false; }
    this.tracks?.reset();
    this.uniforms.uTime.value = 0;
    this.snowfallPrepare?.(0);
    if (this.nativeDrift) { this.nativeDrift.workload.prepare(0); this.nativeDrift.mesh.visible = false; }
    if (this.nativeBursts) { this.nativeBursts.workload.reset(); this.nativeBursts.mesh.visible = false; }
    this.uniforms.uWaterOrigin.value.set(0, 0);
    for (let i = 0; i < this.floes.length; i++) {
      const p = floePose(this.course.floes[i]!, 0);
      this.floes[i]!.set(p.x, p.z, p.cos, p.sin);
    }
    this.random = createRandom((this.course.seed ^ 0x5ea) >>> 0);
    this.wakeRandom = createRandom((this.course.seed ^ 0x57a9e) >>> 0);
    this.shakeRandom = createRandom((this.course.seed ^ 0x5a4e) >>> 0);
    this.shakePulse = 0;
    this.wetUntil = this.lastDrip = this.effort = this.last = 0;
    this.nextBreath = 1;
    this.breaths = 0;
    this.heaved = HEAVES.length;
    this.gripped = GRIPS.length;
    this.slid = SLIDE.goes;
  }

  /** `time` is the game time at which it happened. */
  handle(moment: Moment, time: number) {
    const level = this.amounts;
    switch (moment.type) {
      case 'splash': {
        const force = Math.min(1.25, 0.6 + moment.speed / 14);
        this.splash(moment.position, time, level.splash, level.splashFoam, force, 0.5);
        this.wetUntil = 0;
        this.shakePulse = 0;
        break;
      }
      case 'fish-out': this.splash(moment.position, time, level.fish, level.fishFoam, 0.6, 0.09); break;
      case 'fish-in': this.splash(moment.position, time, Math.ceil(level.fish * 0.7), level.fishFoam, 0.44, 0.09); break;
      case 'stroke': this.stroke(moment.position, moment.yaw, moment.paw, time); this.wakeFoam(moment.position, moment.wake, time); break;
      case 'launch': this.kick(moment.position, moment.yaw, time, moment.floe, Math.ceil(level.kick * 0.6), -1.3, 0.8); break;
      case 'land': this.kick(moment.position, moment.yaw, time, moment.floe, level.kick, 0.7, Math.min(1.25, 0.65 + moment.speed / 14)); this.landed(moment.position, moment.yaw, moment.floe, time); break;
      case 'step': this.step(moment, time); break;
      case 'climb': this.shakePulse = 0; this.wetUntil = Infinity; this.lastDrip = time; this.heaved = this.gripped = this.slid = 0; break;
      case 'climbed': this.wetUntil = time + WET_SECONDS; break;
      default: break;
    }
  }

  /** `at` and `yaw` place the bear as drawn; `mouth` is where its breath starts. Everything follows the game time, so a pause freezes it. */
  update(time: number, poses: readonly FloePose[], at: Vec3, yaw: number, mouth: Vec3, bear: Bear, shakePhase = 0) {
    const seconds = Math.min(0.25, Math.max(0, time - this.last));
    this.last = time;
    this.uniforms.uTime.value = time;
    this.snowfallPrepare?.(time);
    this.uniforms.uWaterOrigin.value.set(at.x, at.z);
    for (let i = 0; i < poses.length; i++) { const p = poses[i]!; this.floes[i]!.set(p.x, p.z, p.cos, p.sin); }
    if (seconds > 0) {
      const speed = Math.hypot(bear.velocity.x, bear.velocity.z), busy = bear.mode === 'ice' ? Math.min(1, speed / 1.8) : 1;
      this.effort += (busy - this.effort) * Math.min(1, seconds * (busy > this.effort ? 0.5 : 0.18));
      this.heave(time, at, yaw, bear);
      this.haul(time, bear);
      this.drip(time, at, yaw, bear);
      this.shakeSpray(time, at, yaw, bear, shakePhase);
      this.breathe(time, yaw, mouth, bear);
    }
    if (this.nativeBursts) {
      const { mesh, workload } = this.nativeBursts;
      mesh.visible = workload.busy(time);
      (mesh.geometry as InstancedBufferGeometry).instanceCount = workload.used;
    }
    if (this.nativeDrift) {
      const { workload, mesh } = this.nativeDrift;
      const floe = this.course.floes[bear.floe], pose = poses[bear.floe];
      if (bear.mode === 'ice' && floe && pose) {
        const radius = spindriftRadius(floe.model);
        workload.prepare(time, pose.x, floeTop(floe), pose.z, radius);
        mesh.visible = radius > 0;
      } else {
        mesh.visible = false;
        workload.prepare(time);
      }
    }
    for (const { pool, mesh } of this.meshes) {
      const count = pool.drawCount(time);
      pool.geometry.instanceCount = count;
      mesh.visible = count > 0;
    }
  }

  private between(low: number, high: number) { return low + (high - low) * this.random(); }

  private sprite(kind: number, birth: number, life: number, x: number, y: number, z: number, vx: number, vy: number, vz: number,
    small: number, large: number, opacity: number, ground: number, drag: number, turn = this.between(0, 2 * Math.PI)) {
    const slot = this.air.add(birth, life);
    this.air.set(slot, 0, x, y, z);
    this.air.set(slot, 1, vx, vy, vz);
    this.air.set(slot, 2, small, large, kind, opacity);
    this.air.set(slot, 3, ground, drag, turn, 0);
  }

  /** Tells the graphics card on which ice the next particles can fall: that of `floe`, or the one nearest to this place. */
  private iceNear(x: number, z: number, time: number, floe = -1) {
    let near = floe, best = -3;
    if (near < 0) this.course.floes.forEach((f, i) => {
      const local = toLocal(floePose(f, time), x, z), { inset } = edgeInfo(FLOE_SHAPES[f.model].outline, local.x, local.z);
      if (inset > best) { best = inset; near = i; }
    });
    const on = this.course.floes[near];
    this.nativeBursts!.workload.ice(on ? floeTop(on) : -1, on && ((planes) => icePlanes(on.model, floePose(on, time), planes)));
  }

  /** A crown of drops thrown up and out, a little spray in the middle, and torn foam that stays behind. */
  private splash(at: Vec3, time: number, drops: number, foam: number, force: number, radius: number) {
    if (this.nativeBursts) {
      this.iceNear(at.x, at.z, time);
      this.nativeBursts.workload.splash(at.x, at.z, time, drops, radius, force);
      this.foamPatch(at, time, foam, radius * 1.5, Math.min(0.62, 0.62 * force));
      return;
    }
    // A body throws up a wall of white water, a fish mostly loose drops.
    const body = radius > 0.3, spray = Math.ceil(drops * (body ? 0.42 : 0.24)), lean = this.between(0, 2 * Math.PI);
    for (let i = 0; i < drops; i++) {
      const angle = this.between(0, 2 * Math.PI), out = 0.55 + 0.45 * this.random(), birth = time + this.between(0, 0.07);
      const x = at.x + Math.sin(angle) * radius * out, z = at.z + Math.cos(angle) * radius * out;
      // Uneven: one side throws higher than the other.
      const side = 0.72 + 0.28 * Math.cos(angle - lean);
      if (i < spray) {
        const wide = this.between(0.2, 0.42) * force * (body ? 1.15 : 1), away = (body ? this.between(1.6, 3) : 1.5) * force;
        this.sprite(SPRAY, birth, this.between(0.25, 0.48), x, 0.02, z, Math.sin(angle) * away, (body ? this.between(1.3, 3.1) : this.between(2.2, 4.6)) * force * side, Math.cos(angle) * away,
          wide * 0.4, wide * 1.4, body ? 0.85 : 0.6, 0, body ? 1.6 : 2.4);
      } else {
        const speed = this.between(0.5, 1.05) * force, up = this.between(3, 5.6) * speed * side, away = this.between(0.7, 2.6) * speed;
        const size = this.random() < 0.25 ? this.between(0.026, 0.044) : this.between(0.012, 0.032);
        this.sprite(DROP, birth, 1.1, x, 0.01, z, Math.sin(angle) * away, up, Math.cos(angle) * away, size * Math.min(1, force * 1.6), size * 0.8, 1, 0, 0.35);
      }
    }
    this.foamPatch(at, time, foam, radius * 1.5, Math.min(0.62, 0.62 * force));
  }

  /** The water around a bear that pulls itself out. Placed by where the bear is then, for it turns to the ice as it climbs. */
  private heave(time: number, at: Vec3, yaw: number, bear: Bear) {
    if (bear.mode !== 'climb') return;
    const level = this.amounts, sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (let next = HEAVES[this.heaved]; next && bear.climb.time >= next[0]; next = HEAVES[++this.heaved]) {
      const [, back, side, share, force, radius] = next;
      this.splash({ x: at.x - sin * back + cos * side, y: 0, z: at.z - cos * back - sin * side }, time, Math.ceil(level.splash * share), Math.ceil(level.splashFoam * share), force, radius);
    }
  }

  /** Snow that the paws and the belly of a climbing bear push away, and the prints it leaves. Placed on the floe, so that both drift with it. */
  private haul(time: number, bear: Bear) {
    const floe = this.course.floes[bear.floe];
    if (bear.mode !== 'climb' || !floe) return;
    const { from, to, time: since } = bear.climb, level = this.amounts, pose = floePose(floe, time), top = floeTop(floe);
    const path = Math.hypot(to.x - from.x, to.z - from.z) || 1, x = (to.x - from.x) / path, z = (to.z - from.z) / path;
    // The climb ends this far inside the edge.
    const spot = (inside: number, left: number) => { const on = inside - RECOVERY.climbInset; return toWorld(pose, to.x + x * on + z * left, to.z + z * on - x * left); };
    const ahead = directionToWorld(pose, x, z);
    for (let next = GRIPS[this.gripped]; next && since >= next[0]; next = GRIPS[++this.gripped]) {
      const [down, up, paw, inside, left, share] = next, at = spot(inside, left);
      this.crumbs(at, ahead, time, Math.ceil(level.kick * share), top, top, 0.10, 0.5);
      this.print(at.x, at.z, Math.atan2(ahead.x, ahead.z), paw, bear.floe, time, up - down);
    }
    for (; this.slid < SLIDE.goes && since >= SLIDE.from + (SLIDE.until - SLIDE.from) * this.slid / (SLIDE.goes - 1); this.slid++)
      this.crumbs(spot(-0.03, this.between(-0.2, 0.2)), ahead, time, Math.ceil(level.kick * SLIDE.share), top, 0, 0.12, -0.5);
  }

  /** Lumps of loose snow, and a little powder between them. `along` is their speed in the direction the bear faces. */
  private crumbs(at: { x: number; z: number }, ahead: { x: number; z: number }, time: number, count: number, top: number, ground: number, spread: number, along: number) {
    if (this.nativeBursts) {
      this.iceNear(at.x, at.z, time);
      this.nativeBursts.workload.snow(at.x, top, at.z, time, count, Math.atan2(ahead.x, ahead.z), along, 0.36);
      return;
    }
    for (let i = 0; i < count; i++) {
      const angle = this.between(0, 2 * Math.PI), sin = Math.sin(angle), cos = Math.cos(angle), out = this.between(0.3, 1.1), birth = time + this.between(0, 0.06);
      const x = at.x + sin * spread, z = at.z + cos * spread, vx = sin * out + ahead.x * along, vz = cos * out + ahead.z * along;
      if (i % 4) {
        const size = this.between(0.016, 0.05);
        this.sprite(SNOW, birth, this.between(0.4, 0.6), x, top + 0.02, z, vx, this.between(0.5, 1.6), vz, size, size * 0.8, 1, ground, 1.4);
      } else this.sprite(POWDER, birth, this.between(0.35, 0.6), x, top + 0.04, z, vx, this.between(0.2, 0.7), vz, 0.08, this.between(0.18, 0.3), 0.5, ground, 6);
    }
  }

  private foamPatch(at: Vec3, time: number, pieces: number, spread: number, size: number) {
    for (let i = 0; i < pieces; i++) {
      const angle = this.between(0, 2 * Math.PI), out = spread * Math.sqrt(this.random());
      const slot = this.foam.add(time + 0.04 + this.between(0, 0.1), this.between(1.1, 2));
      this.foam.set(slot, 0, at.x + Math.sin(angle) * out, 0.02, at.z + Math.cos(angle) * out);
      this.foam.set(slot, 1, Math.sin(angle) * this.between(0.1, 0.5), 0, Math.cos(angle) * this.between(0.1, 0.5));
      this.foam.set(slot, 2, size * this.between(0.6, 1.4), this.between(0, 2 * Math.PI), this.random(), 0.75);
    }
  }

  /** Where a forepaw reaches the water, half a metre ahead of the bear, it leaves drops and foam. */
  private stroke(at: Vec3, yaw: number, paw: 'FL' | 'FR' | undefined, time: number) {
    const side = paw === 'FR' ? -0.16 : 0.16, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const contact = strokeWaterContact(this.course, time, at.x + sin * 0.5 + cos * side, at.z + cos * 0.5 - sin * side);
    if (!contact) return;
    const { x, z } = contact;
    if (this.nativeBursts) { this.iceNear(x, z, time); this.nativeBursts.workload.splash(x, z, time, this.amounts.stroke, 0.06, 0.32); }
    else for (let i = 0; i < Math.ceil(this.level.fish / 4); i++) {
      const birth = time + this.between(0, 0.1), vx = this.between(-0.5, 0.5), vy = this.between(0.6, 1.4), vz = this.between(-0.5, 0.5);
      const velocity = outwardStrokeVelocity(contact, vx, vz);
      this.sprite(DROP, birth, 0.5, x, 0.02, z, velocity.x, vy, velocity.z, 0.014, 0.01, 0.7, 0, 0.5);
    }
    for (let i = 0; i < (this.level.fishFoam > 2 ? 2 : 1); i++) {
      // The pull throws it outwards, or the bear, whose back lies hardly above the water, would swim through it.
      const life = this.between(1.1, 1.7), out = Math.sign(side) * this.between(0.7, 0.9), ahead = this.between(-0.1, 0.1);
      const px = x + sin * this.between(-0.05, 0.05), pz = z + cos * this.between(-0.05, 0.05);
      const size = 0.2 * this.between(0.6, 1.2), turn = this.between(0, 2 * Math.PI), pattern = this.random();
      const water = strokeWaterContact(this.course, time, px, pz);
      if (!water) continue;
      const normal = water.nx === 0 && water.nz === 0 ? contact : water;
      const velocity = outwardStrokeVelocity(normal, cos * out + sin * ahead, -sin * out + cos * ahead);
      const slot = this.foam.add(time + 0.04, life);
      this.foam.set(slot, 0, water.x, 0.02, water.z);
      this.foam.set(slot, 1, velocity.x, 0, velocity.z);
      this.foam.set(slot, 2, size, turn, pattern, 0.75);
    }
  }

  /** Foam left at the stroke's world position, not attached to the bear. */
  private wakeFoam(at: Vec3, wake: SwimWake | undefined, time: number) {
    if (!wake || wake.strength <= 0) return;
    const { x, z, strength } = wake;
    const count = this.level.wake > 5 ? 2 : 1;
    const first = this.wakeRandom() < 0.5 ? -1 : 1;
    for (let i = 0; i < count; i++) {
      const side = i === 0 ? first : -first;
      const back = 0.38 + this.wakeRandom() * 0.18;
      const width = 0.20 + this.wakeRandom() * 0.12;
      const px = at.x - x * back + z * side * width, pz = at.z - z * back - x * side * width;
      // Reject origins inside a moving floe's authoritative outline at emission.
      if (this.course.floes.some(f => {
        const local = toLocal(floePose(f, time), px, pz);
        return edgeInfo(FLOE_SHAPES[f.model].outline, local.x, local.z).inset >= 0;
      })) continue;
      const slot = this.foam.addReserved(time, 2.4 + 0.6 * strength);
      this.foam.set(slot, 0, px, 0.02, pz);
      // Slow outward spread and residual backward motion, both cosmetic.
      this.foam.set(slot, 1, (z * side * 0.34 - x * 0.15) * strength, 2.0, (-x * side * 0.34 - z * 0.15) * strength);
      this.foam.set(slot, 2, 0.28 + 0.16 * strength, Math.atan2(-x, z), this.wakeRandom(), 0.55 * strength);
    }
  }

  /** Powder pushed out by the paws. `along` is its speed in the direction the bear faces. */
  private kick(at: Vec3, yaw: number, time: number, floe: number, count: number, along: number, force = 1) {
    const ground = floe >= 0 ? floeTop(this.course.floes[floe]!) : at.y;
    if (this.nativeBursts) { this.iceNear(at.x, at.z, time, floe); this.nativeBursts.workload.snow(at.x, ground, at.z, time, count, yaw, along, force); return; }
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (let i = 0; i < count; i++) {
      const angle = this.between(0, 2 * Math.PI), ahead = Math.cos(angle), aside = Math.sin(angle), out = this.between(1, 2.8);
      // From around the paws outwards, or the body would hide all of it from the camera behind.
      const x = at.x + sin * ahead * 0.42 + cos * aside * 0.24, z = at.z + cos * ahead * 0.42 - sin * aside * 0.24;
      const vx = (sin * ahead + cos * aside) * out + sin * along, vz = (cos * ahead - sin * aside) * out + cos * along;
      // Mostly clumps that fall back; a few soft puffs of powder low between them.
      if (i % 3) {
        const size = this.between(0.03, 0.085) * (this.random() < 0.2 ? 1.4 : 1);
        this.sprite(SNOW, time + this.between(0, 0.05), this.between(0.4, 0.65), x, ground + 0.02, z, vx, this.between(1, 2.9), vz, size, size * 0.8, 1, ground, 1.4);
      } else this.sprite(POWDER, time + this.between(0, 0.04), this.between(0.45, 0.8), x, ground + 0.1, z, vx * 1.8, this.between(0.7, 1.7), vz * 1.8, 0.16, this.between(0.4, 0.7), 0.65, ground, 7);
    }
  }

  /** Marks one paw in the snow, unless it came down beyond the edge. The print shows once the paw has left it. */
  private print(x: number, z: number, yaw: number, paw: Paw, on: number, time: number, delay: number, force = 1): boolean {
    const floe = this.course.floes[on]!, pose = floePose(floe, time), local = toLocal(pose, x, z);
    if (edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z).inset < PRINT_INSET) return false;
    // Paws turn in a little, and no two prints lie quite alike.
    const left = paw[1] === 'L', turn = yaw - pose.yaw + (left ? -0.12 : 0.12) + this.between(-0.08, 0.08);
    // Real tracks in the snow, where the renderer has them, instead of a picture on top of it.
    if (this.tracks) { this.tracks.add({ floe: on, x: local.x, z: local.z, turn, left, hind: paw[0] === 'H', force, born: time + delay }); return true; }
    const slot = this.prints.add(time + delay, PRINT_SECONDS);
    this.prints.set(slot, 0, local.x, (this.snowAt?.(on, local.x, local.z) ?? floeTop(floe)) + 0.006, local.z);
    this.prints.set(slot, 1, on, paw[0] === 'H' ? 0.185 : 0.16, turn);
    this.prints.set(slot, 2, this.between(0.6, 0.8), 0.145, left ? 1 : -1, 0);
    return true;
  }

  private landed(at: Vec3, yaw: number, floe: number, time: number) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (const [paw, side, ahead] of LANDING) this.print(at.x + cos * side + sin * ahead, at.z - sin * side + cos * ahead, yaw, paw, floe, time, 0.3, 1.3);
  }

  private step(moment: { position: Vec3; yaw: number; paw: Paw; floe: number; running: boolean }, time: number) {
    const { position, yaw, paw, running } = moment;
    if (!this.print(position.x, position.z, yaw, paw, moment.floe, time, running ? STANCE.running : STANCE.walking)) return;
    if (!running) return;
    // As the paw pushes off, backwards.
    if (this.nativeBursts) { this.kick(position, yaw, time + 0.08, moment.floe, this.amounts.puff, -0.7, 0.42); return; }
    const ground = floeTop(this.course.floes[moment.floe]!);
    for (let i = 0; i < this.level.puff; i++) {
      const back = this.between(-1.1, -0.2), side = this.between(-0.8, 0.8), sin = Math.sin(yaw), cos = Math.cos(yaw), size = this.between(0.018, 0.042);
      this.sprite(SNOW, time + this.between(0.08, 0.17), 0.42, position.x, ground + 0.02, position.z, sin * back + cos * side, this.between(0.5, 1.3), cos * back - sin * side, size, size * 0.8, 0.9, ground, 1.6);
    }
  }

  /** Water running out of the coat, less and less: it pours while the bear pulls itself out, then drips. */
  private drip(time: number, at: Vec3, yaw: number, bear: Bear) {
    if (time >= this.wetUntil || (bear.mode !== 'climb' && bear.mode !== 'ice')) { this.lastDrip = time; return; }
    const climbing = bear.mode === 'climb', left = climbing ? 1 : (this.wetUntil - time) / WET_SECONDS, sin = Math.sin(yaw), cos = Math.cos(yaw), { drips } = this.amounts;
    const pour = climbing ? Math.max(0, 1 - bear.climb.time / POURING) : 0, gap = 1 / (drips * (0.15 + 0.85 * left * left + POUR * pour));
    const floe = this.course.floes[bear.floe], pose = floe && floePose(floe, time);
    if (this.nativeBursts) {
      // A few at a time, or every picture would need its own dispatch for a handful of drops.
      const seconds = time - this.lastDrip, count = Math.floor(seconds / gap);
      if (count < 12) return;
      this.lastDrip = time;
      this.iceNear(at.x, at.z, time, bear.floe);
      this.nativeBursts.workload.pour(at.x, at.y, at.z, time, count, yaw, pour, Math.min(0.3, seconds));
      return;
    }
    while (time - this.lastDrip >= gap) {
      this.lastDrip += gap;
      // From the flanks, the belly and the legs; the back sheds towards them.
      const length = this.between(-0.38, 0.38) + HAULED * pour, side = this.random() < 0.5 ? -1 : 1, width = side * this.between(climbing ? 0.1 : 0.02, 0.17), size = this.between(0.010, 0.018) * (1 + 1.1 * pour);
      const x = at.x + sin * length + cos * width, z = at.z + cos * length - sin * width, y = at.y + this.between(0.22, climbing ? 0.55 : 0.42);
      const local = pose && toLocal(pose, x, z), ground = floe && local && edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z).inset > 0 ? floeTop(floe) : 0;
      if (y <= ground) continue;
      const away = side * pour * this.between(0.1, 0.5);
      if (pour > 0.2 && this.random() < 0.16) this.sprite(SPRAY, this.lastDrip, 0.36, x, y, z, cos * away, -0.7, -sin * away, 0.07, 0.18, 0.7, ground, 1);
      else this.sprite(DROP, this.lastDrip, 0.7, x, y, z, this.between(-0.15, 0.15) + cos * away, 0, this.between(-0.15, 0.15) - sin * away, size, size, 0.85, ground, 0.4);
    }
  }

  /** Shed droplets at the actual animation's alternating half-cycles. No
   * independent shake timer, wall clock, draw call or additional particle pool.
   * Each crossed pulse is consumed once, even when frames are dropped. */
  private shakeSpray(time: number, at: Vec3, yaw: number, bear: Bear, phase: number) {
    if (!Number.isFinite(phase) || phase <= 0 || phase >= SHAKE_LENGTH ||
        !Number.isFinite(this.wetUntil) || time >= this.wetUntil ||
        bear.mode !== 'ice' || bear.charge >= 0 || Math.hypot(bear.velocity.x, bear.velocity.z) >= 0.05) return;
    const floe = this.course.floes[bear.floe];
    if (!floe) return;
    const pose = floePose(floe, time), sin = Math.sin(yaw), cos = Math.cos(yaw);
    const crossed = Math.floor(phase * SHAKE_RATE * 2);
    const count = this.level.drips <= 4 ? 2 : this.level.drips <= 9 ? 4 : 6;
    const random = this.shakeRandom;
    for (; this.shakePulse < crossed; this.shakePulse++) {
      const pulse = this.shakePulse + 1, t = pulse / (SHAKE_RATE * 2);
      const envelope = Math.sin(Math.PI * t / SHAKE_LENGTH);
      const side = pulse % 2 === 0 ? 1 : -1;
      const birth = Math.max(0, time - (phase - t));
      if (this.nativeBursts) {
        this.iceNear(at.x, at.z, birth, bear.floe);
        this.nativeBursts.workload.shake(at.x, at.y, at.z, birth, this.amounts.shake, yaw, side * envelope);
        continue;
      }
      for (let i = 0; i < count; i++) {
        const length = (random() - 0.5) * 0.74, width = side * (0.12 + random() * 0.12);
        const x = at.x + sin * length + cos * width, z = at.z + cos * length - sin * width;
        const y = at.y + 0.28 + random() * 0.29;
        const local = toLocal(pose, x, z);
        const ground = edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z).inset > 0 ? floeTop(floe) : 0;
        if (y <= ground) continue;
        const outward = side * (0.6 + random() * 1.8) * envelope;
        const forward = (random() - 0.5) * 0.65, size = 0.009 + random() * 0.012;
        this.sprite(DROP, birth, 0.56, x, y, z, cos * outward + sin * forward,
          (0.3 + random() * 1.0) * envelope, -sin * outward + cos * forward,
          size, size * 0.8, 0.7, ground, 0.45, random() * 2 * Math.PI);
      }
    }
  }

  private breathe(time: number, yaw: number, mouth: Vec3, bear: Bear) {
    if (time < this.nextBreath) return;
    this.nextBreath = time + (3.1 - 1.9 * this.effort) * this.between(0.9, 1.1);
    // The bear holds its breath to jump and in the air.
    if (bear.mode === 'air' || bear.mode === 'climb' || bear.charge >= 0) return;
    this.breaths++;
    // Not in front of the landing marker or the fish while the player aims or flies, nor in the water.
    if (bear.mode !== 'ice') return;
    if (this.nativeBursts) {
      this.nativeBursts.workload.breath(mouth.x, mouth.y, mouth.z, time, this.amounts.breath, yaw, Math.hypot(bear.velocity.x, bear.velocity.z));
      return;
    }
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (let i = 0; i < this.level.breath; i++) {
      const push = this.between(0.7, 1.1), along = bear.velocity;
      this.sprite(BREATH, time + i * 0.11, this.between(0.9, 1.3), mouth.x + along.x * i * 0.11, mouth.y, mouth.z + along.z * i * 0.11,
        sin * push + along.x, this.between(-0.1, 0.1), cos * push + along.z, 0.07, this.between(0.24, 0.34), 0.3, 0, 3);
    }
  }
}
