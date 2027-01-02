/**
 * The open sea around the islands of a stage: swell from the ocean that breaks on the rocks, calmer water behind them, spray, and the ferries with their wakes.
 * Only for the eye; the rules know a flat sea. All of it comes from the parts in arctic-engine/water/.
 */
import { roadOf } from '../../../../arctic-engine/sim/road.ts';
import { Group, Mesh, Vector4, type DirectionalLight, type Object3D, type PerspectiveCamera, type Scene, type Vector3 } from 'three';
import { MeshStandardNodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { cameraPosition, dot, exp, float, Fn, length, max, mix, modelWorldMatrix, normalize, positionGeometry, positionWorld, property, sin, smoothstep, specularColor, specularColorBlended, specularF90, texture, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { litDrop, SHADE } from '../../../../arctic-engine/effects/particles.ts';
import { SUN } from '../../../../arctic-engine/picture/film.ts';
import { lightOf, shownOf } from '../../../../arctic-engine/picture/film.ts';
import { makeSea, seaHigh } from '../../../../arctic-engine/sim/sea.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import { NOISE, slopeOf } from '../../../../arctic-engine/tsl/noise.ts';
import { DROP, MIST, SHEET } from '../../../../arctic-engine/water/jets.ts';
import { Spray } from '../../../../arctic-engine/water/spray.ts';
import { FlatMirror } from '../../../../arctic-engine/water/flat-mirror.ts';
import { lace as laceOf, mirrorsLikeWater, roughWater, seenSlope, STRAIGHT, tilted, windWaves } from '../../../../arctic-engine/water/surface.ts';
import { waveTexture } from '../../../../arctic-engine/water/water-waves.ts';
import { cellAt, crests, disc, trainsAt } from '../../../../arctic-engine/water/wave-trains.ts';
import type { Stage } from '../sim/stage.ts';
import { CARRY, gustAt, RISES, TRAINS, type Wind } from '../sim/wind.ts';
import { FERRIES, Ferries, FJORD, GEIRANGER, HALF, type Ship } from './ferry.ts';
import { FLATTENS, LEFT, OFFING, Shore } from './shore.ts';

type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>; type Float = Node<'float'>;
/** A rough winter day: long swell from the ocean, which lies at -x, and the waves of the wind over it. */
export const SWELL = makeSea([{ long: 64, high: 0.78, way: 0.18 }, { long: 41, high: 0.42, way: -0.24 }, { long: 24, high: 0.3, way: 0.52 }, { long: 14, high: 0.17, way: -0.05 }]);
/** Where the wind blows to, from x to z. */ const WAY = 0.14;
/** The picture of waves at four sizes. */
const LAYERS = [{ size: 31, turn: 0.2, speed: 2.5, steep: 0.06 }, { size: 14.3, turn: -0.52, speed: 1.7, steep: 0.075 }, { size: 5.7, turn: 0.71, speed: 1.05, steep: 0.08 }, { size: 2.3, turn: -0.17, speed: 0.62, steep: 0.085 }] as const;
/** Metres to the rim of the sea. */ const REACH = 15_000;
/** From here on nobody sees a wave break on a rock. */ const SEEN = 210;
/** Seconds between two frames, at most, in which a wave can pass a rock unseen. */ const JUMP = 1.5;

/** `gustAt` of the rules, for the graphics card. */
function squalls(w: Wind, p: Vec2, run: Float): Float {
  const late = run.sub(p.x.mul(w.x).add(p.y.mul(w.z)).div(CARRY)), across = p.y.mul(w.x).sub(p.x.mul(w.z)); let sum = float(0) as unknown as Float;
  for (const [often, wide, from, share] of TRAINS) { const t = late.mul(often).add(across.mul(wide)).add(from).fract(); sum = sum.add(smoothstep(0, 1, t.mul(2).sub(1).abs().oneMinus()).mul(2).sub(1).mul(share)) as Float; }
  return smoothstep(RISES[0], RISES[1], sum) as Float;
}

export class Sea {
  readonly root = new Group(); readonly shore: Shore; readonly ferries: Ferries;
  /** Wind that pushes the car, and how long the run has gone on, which says where its gusts are. */ private readonly wind: Wind | null; private readonly run = uniform(0); private readonly place: Stage; /** Ferries sail here. */ private readonly sails: boolean; private drift = 0;
  /** What stands around calm water, seen in it. On a rough sea nobody would see it. */ private readonly mirror: FlatMirror | null;
  private readonly time = uniform(0); private readonly water: Mesh; private readonly picture = waveTexture(); private readonly spray: Spray; private readonly ships = Array.from({ length: FERRIES }, () => new Vector4(0, 1e6, 0, 1)); private readonly was: Float32Array; private readonly seed: Float32Array; private clock = NaN;
  constructor(renderer: WebGPURenderer, stage: Stage, whole: boolean, dark: number) {
    this.wind = stage.wind; this.place = stage; this.mirror = stage.hills?.still ? new FlatMirror({ shrink: 2, light: lightOf }) : null; const shore = this.shore = new Shore(stage, whole); this.ferries = new Ferries(dark, stage.hills?.ferry ? roadOf(stage.hills.ferry) : stage.hills?.afar ? GEIRANGER : stage.hills?.fjord ? FJORD : undefined); /* Between islands with low bridges no ferry sails. */ this.sails = !(stage.hills?.fjord && stage.hills.around && !stage.hills.afar && !stage.hills.ferry); this.ferries.root.visible = this.sails; this.was = new Float32Array(shore.rocks.length).fill(NaN); this.seed = Float32Array.from(shore.rocks, (_, n) => Math.abs(Math.sin(n * 127.1) * 43758.5) % 1);
    const water = this.water = new Mesh(disc(REACH), this.material()); water.rotation.x = -Math.PI / 2; water.frustumCulled = false; water.receiveShadow = true; water.renderOrder = 5; water.name = 'open sea';
    const { time } = this; this.spray = new Spray({ wind: [5.5, 0.8], time, torn: slopeOf(NOISE), lit: litDrop, shade: SHADE, shown: (light) => shownOf(light).mul(NOW.air) as Vec3 });
    this.spray.level = (x, z) => this.high(x, z); this.spray.open = (x, z) => shore.much(x, z); this.spray.under(renderer, (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true, null, SWELL);
    this.root.add(water, this.spray.root, this.ferries.root);
  }
  /** Height of the water at a place, now. */
  high(x: number, z: number) { return seaHigh(SWELL, this.time.value, x, z) * this.shore.much(x, z) * (this.place.hills?.still ? 0.35 : 1); }

  private material() {
    const { time, picture, shore, wind: push, run, mirror } = this, seen = property('vec4', 'seaSeen') as unknown as Vec4 & { assign(v: unknown): void }, m = new MeshStandardNodeMaterial({ color: 0x0a252c, roughness: 0.13, metalness: 0 }); m.name = 'Open sea'; mirrorsLikeWater(m);
    /** How much the wind roughens the water. */ const ruffled = this.place.hills?.still ? 0.3 : 1, trains = trainsAt(SWELL, time), ships = uniformArray<'vec4'>(this.ships, 'vec4');
    /** Metres to the land, share of the swell, and depth. Beyond the map the sea is open. */
    const land = (p: Vec2) => { const at = p.sub(vec2(shore.x, shore.z)).div(vec2(shore.w, shore.h)).toVar(), side = at.sub(0.5).abs(), on = smoothstep(0.485, 0.499, max(side.x, side.y)).oneMinus(); return mix(vec3(OFFING, shore.open, 9), texture(shore.map, at).level(float(0)).xyz, on) as unknown as Vec3; };
    const open = (l: Vec3) => l.y.mul(Math.max(0.35, ruffled)).mul(mix(float(LEFT), float(1), smoothstep(...FLATTENS, l.x))) as Float;
    const foam = property('float', 'seaFoam') as unknown as Float & { assign(v: unknown): void }, wave = property('vec3', 'seaWave') as unknown as Vec3 & { assign(v: unknown): void }, tilt = property('vec2', 'seaTilt') as unknown as Vec2 & { assign(v: unknown): void }, rough = property('float', 'seaRough') as unknown as Float & { assign(v: unknown): void };
    m.positionNode = Fn(() => { const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar(), l = land(p).toVar(); return positionGeometry.add(vec3(0, 0, trains(p, cellAt(length(positionGeometry.xy))).x.mul(open(l)))); })();
    m.colorNode = Fn(() => {
      const p = positionWorld.xz.toVar(), l = land(p).toVar(), much = open(l).toVar(), eye = cameraPosition.sub(positionWorld).toVar();
      const c0 = Math.cos(WAY), s0 = Math.sin(WAY), puffs = float(texture(NOISE, vec2(p.x.mul(c0).add(p.y.mul(s0)), p.y.mul(c0).sub(p.x.mul(s0))).mul(vec2(0.0075, 0.0125)).sub(time.mul(vec2(0.008, 0)))).r);
      // Seen from a height the picture of the gusts would repeat like a weave: far off a larger one, turned another way, takes its place.
      const gust = (this.place.hills?.around ? mix(puffs, texture(NOISE, vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8))).mul(vec2(0.00047, 0.00081)).sub(time.mul(vec2(0.0005, 0)))).r, smoothstep(200, 750, length(eye))) as unknown as typeof puffs : puffs).toVar();
      // The gusts that reach the road darken the water on their way there and make it break.
      const squall = push ? squalls(push, p, run).toVar() : null, blown = squall ? (gust.mul(0.78).add(squall.mul(0.4)).toVar() as unknown as typeof gust) : gust, wind = smoothstep(0.34, 0.62, blown).mul(l.y.mul(0.6).add(0.4)).toVar();
      const { froth, old, young, covered } = laceOf(picture, p, time, 0.41);
      const { slope, lost } = windWaves(p, { picture, way: WAY, time, layers: LAYERS, much: () => wind.mul(0.8 * ruffled).add(0.45 * ruffled) as Float });
      // ---- Colour: dark and green in the deep, lighter over the rock of the shore ----
      const c = vec3(0.007, 0.034, 0.043).mul(squall ? gust.mul(0.5).add(0.9).sub(squall.mul(0.55)) : gust.mul(0.5).add(0.75)).toVar(); c.assign(mix(c, vec3(0.016, 0.085, 0.085), smoothstep(6, 0.3, l.z).mul(0.8)));
      wave.assign(trains(p).mul(much)); foam.assign(0);
      crests(SWELL, SUN, { p, c, foam, wave, lost, eye, gust: blown, old, young, covered, froth } as unknown as Parameters<typeof crests>[2]);
      c.mulAssign(vec3(0.8, 0.62, 0.66));
      // ---- The shore: waves break before it, and what they leave drifts there as a white belt ----
      const wet = l.z.add(wave.x).toVar(), lap = sin(time.mul(0.8).add(gust.mul(40)).add(p.x.add(p.y).mul(0.13))).mul(0.5).add(0.5).toVar(), crest = smoothstep(-0.25, 0.75, wave.x.div(SWELL.top)).toVar(), surf = smoothstep(float(5).add(l.y.mul(26)), 1, l.x).mul(l.y.mul(1.15).add(0.1)).toVar();
      const near = smoothstep(float(3).add(l.y.mul(9)), 1, l.x).mul(l.y.mul(0.8).add(0.1)).toVar(), white = max(max(surf.mul(crest.mul(0.8).add(0.34)), near.mul(crest.mul(0.45).add(0.6))), smoothstep(lap.mul(0.7).add(0.9), 0.1, wet).mul(0.95)).clamp(0, 1).toVar();
      foam.assign(max(foam, covered(white as Float).mul(smoothstep(0.03, 0.3, white)).mul(froth(p.mul(1.37) as Vec2).mul(0.5).add(0.6)).min(1)));
      c.assign(mix(c, vec3(0.05, 0.2, 0.21), surf.mul(0.3).add(near.mul(0.35)).min(0.6)));
      // ---- Ferries: water pushed aside along the hull, two arms of waves, and a long boiling trail ----
      for (let n = 0; n < FERRIES; n++) {
        const s = ships.element(n), d = p.sub(s.xy).toVar(), along = d.dot(s.zw).toVar(), side = d.x.mul(s.w).sub(d.y.mul(s.z)).abs().toVar(), astern = along.negate().sub(HALF - 4).toVar(), torn = old.sub(0.5).mul(3.5).toVar();
        const hull = smoothstep(-HALF - 4, -HALF + 16, along).mul(smoothstep(HALF + 2, HALF - 3, along)), from = float(HALF).sub(along).toVar(), off = side.sub(8.2).toVar();
        const wash = hull.mul(smoothstep(from.mul(0.035).add(2.6), 0.2, off.add(torn.mul(0.5)))), arm = side.sub(from.max(0).mul(0.3).add(5)).add(torn).abs(), arms = smoothstep(from.max(0).mul(0.012).add(2.2), 0, arm).mul(smoothstep(0, 10, from)).mul(exp(from.max(0).mul(-0.0075)));
        const wide = astern.max(0).mul(0.035).add(7).toVar(), trail = smoothstep(wide, wide.mul(0.35), side.add(torn)).mul(smoothstep(-6, 4, astern)).mul(exp(astern.max(0).mul(-0.0042))).toVar();
        const churned = max(max(wash, arms.mul(0.8)), trail.mul(0.95)).clamp(0, 1).toVar();
        foam.assign(max(foam, covered(churned as Float).mul(smoothstep(0.03, 0.25, churned)).mul(0.95))); c.assign(mix(c, vec3(0.06, 0.27, 0.27), trail.mul(0.85).add(wash.mul(0.4)).min(0.9)));
      }
      foam.assign(foam.clamp(0, 1)); tilt.assign(seenSlope(slope as unknown as Vec2, lost as unknown as Float, eye as unknown as Vec3)); rough.assign(roughWater(lost as unknown as Float, 0.13, float(0)));
      // A wave that leans shows another place of the picture; far off the waves lie too close to tell apart, and draw it out upwards.
      if (mirror) { const away = length(eye).toVar(), bent = positionWorld.add(vec3(slope.x, 0, slope.y).mul(away.mul(0.55).min(26))), blur = gust.mul(0.012).add(0.003).add(smoothstep(30, 600, away).mul(0.012)); seen.assign(mirror.at(bent as unknown as Vec3, vec2(blur.mul(0.3), blur) as unknown as Vec2).mul(foam.oneMinus())); }
      return vec4(mix(c, vec3(0.78, 0.84, 0.87).mul(young.mul(0.25).add(0.8)), foam), 1);
    })();
    m.roughnessNode = mix(rough, 0.9, foam); m.normalNode = Fn(() => tilted(tilt.mul(foam.mul(0.5).oneMinus()).add(wave.yz) as unknown as Vec2))();
    if (!mirror) return m;
    m.emissiveNode = Fn(() => { const c = max(dot(normalize(cameraPosition.sub(positionWorld)), normalize(vec3(tilt.x.negate(), 1, tilt.y.negate()))), 0); return seen.rgb.mul(float(STRAIGHT).add(c.oneMinus().pow(5).mul(1 - STRAIGHT))); })();
    // What that picture shows is not mirrored a second time from the map of the sky.
    Object.assign(m, { setupSpecular() { const left = seen.w.mul(0.97).oneMinus(); specularColor.assign(vec3(STRAIGHT).mul(left)); specularColorBlended.assign(vec3(STRAIGHT).mul(left)); specularF90.assign(left); } });
    return m;
  }

  /** Before each picture: the land, the houses and the sky as they stand in the water. `hidden`: what is not to be seen in it. */
  reflect(renderer: WebGPURenderer, scene: Scene, eye: PerspectiveCamera, sun: DirectionalLight, hidden: readonly Object3D[]) { this.mirror?.render(renderer, scene, eye, { hidden: [this.water, this.spray.root, ...hidden], lamps: [sun] }); }
  /** Something fell in. */
  plunge(x: number, z: number, hard: number) { this.spray.plume(x, z, Math.min(1.1, 0.35 + hard * 0.03)); this.spray.splash(x, z, 8 + hard); }
  /** `run`: seconds into the run. */
  update(time: number, seconds: number, eye: Vector3, run = 0) {
    this.run.value = run; if (this.wind && seconds) this.torn(this.wind, seconds, run, eye);
    this.time.value = time; this.water.position.set(eye.x, 0, eye.z); this.ferries.update(time, (x, z) => this.high(x, z));
    if (this.sails) this.ferries.ships.forEach((s: Ship, n) => this.ships[n]!.set(s.x, s.z, s.fx, s.fz));
    this.breaks(time, eye); this.spray.update(seconds, eye);
  }
  /** A gust tears water off the sea and carries it along, where it comes towards the road. */
  private torn(w: Wind, seconds: number, run: number, eye: Vector3) {
    for (this.drift += seconds * 40; this.drift > 1; this.drift--) {
      const x = eye.x - w.x * (8 + Math.random() * 110) + (Math.random() - 0.5) * 40, z = eye.z + (Math.random() - 0.5) * 190, much = this.shore.much(x, z), g = gustAt(w, x, z, run); if (g < 0.35 || much < 0.15 || this.place.bed.height(x, z) > -0.5) continue;
      this.spray.jet({ kind: MIST, x, y: 0.2, z, ax: w.x * 5, az: w.z * 5, mx: w.x * w.gust * 0.6, mz: w.z * w.gust * 0.6, carry: 1, up: 0.9 + g, count: 5 + 13 * g * much, loose: 0.9, wide: 1.2, size: 1.1 + g, life: 1.6 + g });
    }
  }
  /** Waves that reach a rock in this frame throw up spray, the higher the farther they came over open water. */
  private breaks(time: number, eye: Vector3) {
    const { rocks } = this.shore, jump = !(time > this.clock && time < this.clock + JUMP); this.clock = time;
    for (let n = 0; n < rocks.length; n++) {
      const r = rocks[n]!; if (Math.abs(r.z - eye.z) > SEEN || Math.abs(r.x - eye.x) > SEEN) { this.was[n] = NaN; continue; }
      const h = seaHigh(SWELL, time, r.x, r.z) / SWELL.top, before = this.was[n]!, at = 0.02 + this.seed[n]! * 0.3; this.was[n] = h; if (jump || !(before < at && h >= at)) continue;
      // Few waves go high.
      const hard = r.much * (0.3 + 0.7 * Math.random() ** 2.2) * (this.wind ? 0.8 + 0.45 * gustAt(this.wind, r.x, r.z, this.run.value) : 1), up = 3 + 10 * hard, from = { x: r.x + r.tx, y: 0.3, z: r.z + r.tz, ax: -r.tz * 7, az: r.tx * 7, ox: r.tx * 2.4, oz: r.tz * 2.4, wide: 1.4 };
      this.spray.jet({ ...from, kind: DROP, count: 500 + 2600 * hard, up: up * 1.1, loose: 2 + hard * 1.5, size: 0.1, life: 1 + hard * 1.8 }); this.spray.jet({ ...from, kind: SHEET, count: 50 + 170 * hard, up: up * 0.85, loose: 1.6, size: 0.9 + 0.9 * hard, life: 0.9 + hard });
      this.spray.jet({ ...from, kind: MIST, count: 22 + 80 * hard, up: up * 0.62, loose: 1.4, size: 1.7 + 2.4 * hard, life: 2 + 2.2 * hard });
    }
  }
  dispose() { this.mirror?.dispose(); this.shore.dispose(); this.spray.dispose(); this.picture.dispose(); this.ferries.dispose(); this.water.geometry.dispose(); (this.water.material as MeshStandardNodeMaterial).dispose(); }
}
