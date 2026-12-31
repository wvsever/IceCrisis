/**
 * What hangs in the cold air over the water. Sea smoke: open water steams when the air is far colder, in a thin fog that curls along the surface and glows
 * towards the sun. It is worked out along each look through a layer of air, up to whatever stands there, so it has no edges. And the plume of the ship.
 */
import { BackSide, BoxGeometry, BufferAttribute, DoubleSide, Group, InstancedBufferGeometry, Mesh, PlaneGeometry, type Object3D, type Vector3 } from 'three';
import { NodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import {
  cameraPosition, cameraProjectionMatrixInverse, cameraWorldMatrix, dot, exp, float, Fn, getViewPosition, If, instanceIndex, interleavedGradientNoise, length, log2, Loop, max, min, mix, normalize, positionGeometry, positionWorld, pow, screenCoordinate, screenUV, select, sin, smoothstep, sqrt, texture, varying, vec2, vec3, vec4, viewportDepthTexture,
} from 'three/tsl';
import { SHIP } from '../sim/passage.ts';
import type { Course, Obstacle } from '../sim/track.ts';
import { fairway, fairwayAt, sail, SAILING, type Fairway } from './brash.ts';
import { pictureOf, type Veil } from '../../../../arctic-engine/picture/picture.ts';
import { hazed, horizon, shownOf } from '../../../../arctic-engine/picture/film.ts';
import { clouds } from '../../../../arctic-engine/ice/frozen.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import type { Ground, Traffic } from './setting.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** The fog ends at this height, and this far away; nearer than `CLEAR` metres there is hardly any. All in metres. */
const TOP = 2.7, FAR = 210, CLEAR = 7;
/** It never takes away more of the view than this, so ramps, floes and boats stay in sight. */
const MOST = 0.46;
const STEPS = 16, SHEETS = 7;
/** Share of the light that the thickest of it takes away in a metre. */
const DENSE = 0.5;
/** Where the smoke leaves the ship: metres ahead of its middle and above the water. */
export interface Funnel { along: number; high: number }
const PUFFS = 130, LIFE = 30;

/** Its light in this direction: from the sky all around, and from the sun through it, as small drops send most of the light on nearly the way it came. */
const lit = (way: Vec3) => { const ahead = max(way.dot(NOW.sun), 0).toVar(), glow = ahead.mul(ahead).toVar(); return NOW.high.mul(1.05).add(NOW.horizon.mul(0.95)).add(NOW.lit.mul(0.1)).add(NOW.glow.mul(pow(glow, 3).mul(0.75).add(glow.mul(0.1)))).add(horizon(ahead as Float).mul(0.25)) as Vec3; };

export class Smoke {
  readonly root: Object3D;
  private readonly time = shared(0);
  private readonly fog: Mesh | null;
  /** The fog for the last pass, which knows how far everything is. Without that pass it is a thing in `root`. */ readonly veil: Veil | null;

  static async open({ renderer }: Pick<Ground, 'renderer'>, course: Course, funnel: Funnel = { along: -14, high: 25 }) { return new Smoke(renderer, await fairway(course), funnel); }

  private constructor(renderer: WebGPURenderer, water: Fairway, funnel: Funnel) {
    this.root = new Group(); this.root.userData.moves = true;
    // WebGL 2 cannot copy the depth of the picture on the page here, so there the fog is a stack of thin sheets that things stand in.
    const solid = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
    this.veil = solid && pictureOf(renderer) ? this.steam(water) : null;
    this.fog = this.veil ? null : solid ? new Mesh(new BoxGeometry(2, 2, 2), this.box(water)) : new Mesh(new PlaneGeometry(FAR * 2, FAR * 2).rotateX(-Math.PI / 2), this.sheets(water)); if (this.fog && !solid) (this.fog as unknown as { count: number }).count = SHEETS;
    if (this.fog) { this.fog.frustumCulled = false; this.fog.renderOrder = 4; this.fog.name = 'sea smoke'; this.root.add(this.fog); }
    this.root.add(this.plume(funnel));
  }

  /** How thick it is at a place. It rises in rolls and torn columns that lean with the wind. */
  private thick(water: Fairway) {
    const time = this.time as unknown as Float, picture = clouds();
    return Fn(([p, blur]: [Vec3, Float]) => {
      const open = fairwayAt(water, p.xz as Vec2).w, drift = vec2(time.mul(0.55), time.mul(0.37)).toVar(), lean = p.xz.sub(drift).sub(vec2(0.5, 0.35).mul(p.y)).toVar();
      const slow = texture(picture, lean.mul(0.0135)).level(max(blur.sub(1.9), 0)).toVar(), curl = texture(picture, lean.mul(0.052).add(slow.xy.mul(0.24)).add(vec2(time.mul(0.004), p.y.mul(0.05)))).level(blur).toVar();
      const roll = curl.z.mul(0.62).add(slow.z.mul(0.38)).toVar(), high = smoothstep(0.4, 0.68, roll).mul(1.05).add(0.16).toVar();
      return smoothstep(0.36, 0.62, roll).mul(0.92).add(0.08).mul(exp(p.y.div(high).negate())).mul(smoothstep(-0.8, 3, open)).mul(smoothstep(TOP, TOP * 0.55, p.y));
    }) as unknown as (p: Vec3, blur: Float) => Float;
  }

  /** A box around the camera in which each look goes through the fog. */
  private box(water: Fairway) {
    const m = new NodeMaterial(), steam = this.steam(water); m.name = 'sea smoke'; m.transparent = true; m.depthWrite = m.depthTest = false; m.fog = false; m.side = BackSide;
    m.fragmentNode = Fn(() => {
      const depth = viewportDepthTexture(screenUV as never).r, there = (getViewPosition as unknown as (a: Node, b: Node, c: Node) => Vec3)(screenUV, depth, cameraProjectionMatrixInverse), way = positionWorld.sub(cameraPosition).normalize().toVar() as Vec3;
      return vec4(shownOf(steam.light(way)), steam.covers(cameraPosition, way, length(there).toVar() as Float, interleavedGradientNoise(screenCoordinate).toVar() as Float));
    })();
    return m;
  }

  private steam(water: Fairway): Veil {
    const thick = this.thick(water);
    return { light: lit, covers: (eye, way, wall, shift) => {
      // The part of the look that lies in the layer.
      const steep = select(way.y.abs().lessThan(1e-4), 1e-4, way.y).toVar(), roof = float(TOP).sub(eye.y).div(steep).toVar(), floor = eye.y.negate().div(steep).toVar(), inside = eye.y.lessThan(TOP);
      const from = max(select(inside, float(0), select(steep.lessThan(0), roof, float(1e4))), CLEAR * 0.5).toVar(), to = min(min(wall, FAR), select(steep.lessThan(0), floor, select(inside, roof, float(0)))).toVar();
      const sum = float(0).toVar(), long = max(to.sub(from), 0).toVar(), step = long.div(STEPS).toVar(), blur = max(log2(step.mul(512 * 0.052 * 0.2)), 1).toVar();
      If(step.greaterThan(0), () => { Loop(STEPS, ({ i }) => {
        // The fog is thickest at the water, where most looks end, so the steps get shorter towards it. The longer the step, the softer the picture that is read. Neighbours shift their steps, and together they show no grain.
        const left = float(i).add(shift).div(STEPS).oneMinus().toVar(), at = from.add(long.mul(left.mul(left).oneMinus())).toVar(), p = eye.add(way.mul(at)).toVar();
        sum.addAssign(thick(p as Vec3, blur as Float).mul(step.mul(left).mul(2)).mul(smoothstep(CLEAR, CLEAR * 4, at)).mul(smoothstep(FAR, FAR * 0.5, at)).mul(smoothstep(0, 1.6, wall.sub(at)).mul(0.6).add(0.4)));
      }); });
      return exp(sum.mul(-DENSE)).oneMinus().mul(MOST) as Float;
    } };
  }

  private sheets(water: Fairway) {
    const m = new NodeMaterial(), thick = this.thick(water), high = varying(float(0), 'sheetHigh'); m.name = 'sea smoke'; m.transparent = true; m.depthWrite = false; m.fog = false; m.side = DoubleSide;
    m.positionNode = Fn(() => { const h = float(instanceIndex).add(0.5).mul(TOP / SHEETS).toVar(); (high as unknown as { assign(v: Node): void }).assign(h); return vec3(positionGeometry.x, h.sub(cameraPosition.y), positionGeometry.z); })();
    m.fragmentNode = Fn(() => {
      const way = positionWorld.sub(cameraPosition).toVar(), at = length(way).toVar(); way.divAssign(at);
      const step = float(TOP / SHEETS).div(max(way.y.abs(), 0.012)).toVar(), blur = max(log2(step.mul(512 * 0.052 * 0.3)), 1), sum = thick(vec3(positionWorld.x, high, positionWorld.z) as Vec3, blur as Float).mul(min(step, 30)).mul(smoothstep(CLEAR, CLEAR * 4, at)).mul(smoothstep(FAR, FAR * 0.5, at));
      return vec4(shownOf(lit(way as Vec3)), exp(sum.mul(-DENSE * 0.5)).oneMinus().mul(MOST));
    })();
    return m;
  }

  private plume({ along, high }: Funnel) {
    const g = new InstancedBufferGeometry(), m = new NodeMaterial(), time = this.time as unknown as Float, picture = clouds(); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.instanceCount = PUFFS;
    m.name = 'plume'; m.transparent = true; m.depthWrite = false; m.fog = false;
    const own = varying(vec4(0), 'plumeOwn');
    m.positionNode = Fn(() => {
      // Each puff comes again and again, somewhere else in the wind each time.
      const n = float(instanceIndex), turn = time.div(LIFE).add(n.div(PUFFS)).toVar(), age = turn.fract().toVar(), seed = sin(n.mul(12.99).add(turn.floor().mul(4.1))).mul(43758.5).fract().toVar(), other = seed.mul(97.3).fract().toVar(), t = age.mul(LIFE).toVar(), way = SAILING.at.zw;
      // The puffs stay where the ship was when they left it.
      const start = SAILING.at.xy.add(way.mul(along)).sub(way.mul(t.mul(SHIP.pace).mul(SAILING.power))), rise = exp(t.mul(-0.32)).oneMinus().mul(5.5).add(t.mul(0.42)).toVar(), size = sqrt(t.add(0.12)).mul(2.1).add(t.mul(0.2)).add(0.5).toVar();
      const sway = vec2(sin(t.mul(0.55).add(time.mul(0.21)).add(seed.mul(2))), sin(t.mul(0.47).add(time.mul(0.17)).add(other.mul(2)))).mul(t.mul(0.085)), wind = vec2(-2.1, 1.35).mul(t).mul(smoothstep(0, 5, t).mul(0.6).add(0.4));
      const centre = vec3(start.x.add(wind.x).add(sway.x).add(seed.sub(0.5).mul(size).mul(0.45)), float(high).add(rise).add(other.sub(0.5).mul(size).mul(0.45)), start.y.add(wind.y).add(sway.y).add(other.sub(0.5).mul(size).mul(0.35)));
      (own as unknown as { assign(v: Node): void }).assign(vec4(positionGeometry.xy, seed, age));
      return centre.add(cameraWorldMatrix.mul(vec4(positionGeometry.xy.mul(size), 0, 0)).xyz);
    })();
    m.fragmentNode = Fn(() => {
      const q = own.xy.mul(2).toVar(), seed = own.z, age = own.w.toVar(), r = length(q).toVar(), a = seed.mul(6.28).add(age.mul(1.6)).toVar(), c = a.cos(), s = a.sin(), turned = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).toVar();
      const big = texture(picture, turned.mul(0.11).add(seed.mul(7.7))).toVar(), fine = texture(picture, turned.mul(0.27).add(big.xy.mul(0.1)).add(seed.mul(3.3))).toVar(), lump = big.z.mul(0.6).add(fine.z.mul(0.4)).toVar();
      const body = smoothstep(1, 0.25, r.add(lump.oneMinus().sub(0.45).mul(1.3))).toVar(), alpha = body.mul(smoothstep(0, 0.02, age)).mul(pow(age.oneMinus(), 1.7)).mul(mix(0.5, 0.2, smoothstep(0, 0.4, age)));
      // Round, with its own dark side; the light also comes through the thin rim when the sun stands behind it.
      const n = normalize(cameraWorldMatrix.mul(vec4(q.add(fine.xy.sub(0.5).mul(1.4)), sqrt(max(r.mul(r).oneMinus(), 0.05)), 0)).xyz).toVar(), way = positionWorld.sub(cameraPosition).normalize(), ahead = max(dot(way, NOW.sun), 0);
      const sun = dot(n, NOW.sun).mul(0.6).add(0.4).max(0).add(pow(ahead, 5).mul(body.mul(0.8).oneMinus()).mul(2.4)), sky = mix(NOW.below, NOW.high.add(NOW.horizon).mul(0.55), n.y.mul(0.5).add(0.5)), soot = mix(vec3(0.24, 0.225, 0.22), vec3(0.62, 0.62, 0.65), smoothstep(0, 0.45, age));
      return vec4(hazed(shownOf(soot.mul(sky.mul(1.5).add(NOW.lit.mul(sun).mul(0.8))) as Vec3)), alpha);
    })();
    const puffs = new Mesh(g, m); puffs.name = 'plume'; puffs.frustumCulled = false; puffs.renderOrder = 4.5; return puffs;
  }

  update(time: number, _seconds: number, eye: Vector3, _height: number, traffic: Traffic, ship: Obstacle) { sail(ship, traffic.tick); this.time.value = time % 3600; this.fog?.position.copy(eye); }
}
