/**
 * Lamps, for courses in the dark: lights that fall on everything, the shine around them in the cold air, beams, and their picture in the water.
 * On WebGPU a compute pass first sorts all lamps into small blocks of the view, so a place only works out the few that reach it. On WebGL 2 the
 * lamps that matter most to the camera take turns in a few fixed lights. Scenes without lamps know nothing of this, and nor do their programs.
 */
import {
  AddEquation, BackSide, BufferAttribute, Color, CustomBlending, CylinderGeometry, Data3DTexture, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, OneFactor, OneMinusSrcColorFactor, RedFormat, RepeatWrapping, SpotLight, Vector2, Vector3, Vector4, ZeroFactor,
  type Matrix4, type Object3D, type Scene,
} from 'three';
import ClusteredLightsNode from 'three/examples/jsm/tsl/lighting/ClusteredLightsNode.js';
import { LightsNode, NodeMaterial, type Node, type NodeBuilder, type UniformArrayNode, type WebGPURenderer } from 'three/webgpu';
import {
  attribute, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, directPointLight, exp, float, Fn, If, length, Loop, max, min, normalize, positionGeometry, positionView, positionWorld, screenCoordinate, select, smoothstep, sqrt, texture3D, uniformArray, varying, vec2, vec3, vec4, viewportSize, viewZToPerspectiveDepth,
} from 'three/tsl';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';
import { noteSky } from '../../../../arctic-engine/picture/picture.ts';
import type { Traffic } from './setting.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>; type Place = readonly [number, number, number];
export interface Lamp {
  /** Metres: in the world, or on the ship with x to port, y up from the water and z to the bow. */ at: Place;
  colour: number;
  /** In candela: divided by the metres to a place, twice, this is the light there. The sun at dusk gives 1.75, the one by day 4.3. */ strength: number;
  /** Metres after which its light ends. */ reach: number;
  /** Where it points, any length. Without it, it shines all around. */ aim?: Place;
  /** From the middle of its light to the edge, in radians. */ cone?: number;
  /** How much of its beam shows in the air; 1 to 2 for a searchlight. Needs `aim`. */ beam?: number;
  /** Turns slowly to both sides: how far in radians, seconds for the way there and back, and where it begins (0 to 1). */ sweep?: readonly [turn: number, seconds: number, phase: number];
  /** Goes round once in so many seconds, like a lighthouse. */ turns?: number;
  /** Size of the shine around it, in metres. */ halo?: number;
  /** Is only seen, as a small lamp far from everything, and lights nothing. */ faint?: boolean;
}

/** The most lamps in a scene, side of a block of the view in pixels, blocks one behind the other, and the most lamps in a block. */
const MOST = 128, TILE = 40, SLICES = 24, CROWD = 48;
/** Lights on WebGL 2, and the boats that carry one. */
const FEW = 6, BOATS = 8;
/** How much of a cone fades towards its edge. */
const SOFT = 0.8;
/** At the bow of a boat: how far ahead and how high, and how far down it points: a little up, so it does not spend itself on the water in front. */
const BOW = { ahead: 2.45, up: 0.95, down: -0.06 } as const;
/** Bright enough to drive by, and just enough to be seen by. */
const OWN = { strength: 800, reach: 95, cone: 0.52, beam: 0.07 }, OTHER = { strength: 150, reach: 34, cone: 0.42, beam: 0.08 };
const WARM = new Color(0xffe2b8), UP = new Vector3(0, 1, 0);

/** A lamp as it is now. */
interface Shine { from: Lamp | null; place: Vector3; aim: Vector3; colour: Color; strength: number; reach: number; cone: number; beam: number; halo: number; faint: boolean }
const shine = (l: Lamp): Shine => ({ from: l, place: new Vector3(...l.at), aim: new Vector3(...(l.aim ?? [0, 0, 0])).normalize(), colour: new Color(l.colour), strength: l.strength, reach: l.reach, cone: l.aim ? l.cone ?? 0.6 : 0, beam: l.beam ?? 0, halo: l.halo ?? 0.9 + Math.min(2.2, Math.sqrt(l.strength) * 0.05), faint: l.faint ?? false });

/** The sorted lights of WebGPU. */
class Blocks extends ClusteredLightsNode { override setup(builder: NodeBuilder) { noteSky(builder); return super.setup(builder); } }
/** The few lights of WebGL 2, in one loop: a light of three.js for each would put the whole surface that often into every program, which then take minutes to make. */
class Few extends LightsNode {
  /** Place and reach; colour times strength; way back along the light, and where its edge begins, both scaled so that the middle is 1. */
  readonly at = Array.from({ length: FEW }, () => new Vector4()); readonly look = Array.from({ length: FEW }, () => new Vector4()); readonly aim = Array.from({ length: FEW }, () => new Vector4());
  private readonly nodes = [this.at, this.look, this.aim].map((all) => uniformArray<'vec4'>(all, 'vec4')) as [UniformArrayNode<'vec4'>, UniformArrayNode<'vec4'>, UniformArrayNode<'vec4'>];
  setupLights(builder: NodeBuilder, lights: Parameters<LightsNode['setupLights']>[1]) {
    const { directDiffuse, directSpecular } = (builder.context as { reflectedLight: Record<'directDiffuse' | 'directSpecular', Node> }).reflectedLight; directDiffuse.toStack(); directSpecular.toStack();
    super.setupLights(builder, lights);
    (Fn(() => { Loop(FEW, ({ i }: { i: Node }) => {
      const [at, look, aim] = this.nodes.map((n) => n.element(i as Node<'int'>).toVar()) as unknown as [Vec4, Vec4, Vec4], way = cameraViewMatrix.mul(vec4(at.xyz, 1)).xyz.sub(positionView).toVar();
      const inside = smoothstep(0, 1, way.normalize().dot(cameraViewMatrix.mul(vec4(aim.xyz, 0)).xyz).sub(aim.w)).toVar();
      If(way.dot(way).lessThan(at.w.mul(at.w)).and(inside.greaterThan(0)), () => { this.setupDirectLight(builder, this, directPointLight({ color: look.rgb.mul(inside), lightVector: way, cutoffDistance: at.w, decayExponent: float(2) } as never) as never); });
    }); }, 'void') as unknown as () => Node)();
  }
  set(n: number, l: Shine | undefined, much: number) {
    if (!l || !(l.strength * much > 0)) { this.at[n]!.set(0, 0, 0, 0); return; }
    const edge = Math.cos(l.cone), scale = 1 / Math.max(Math.cos(l.cone * (1 - SOFT)) - edge, 1e-4), k = l.strength * much; this.at[n]!.set(l.place.x, l.place.y, l.place.z, l.reach); this.look[n]!.set(l.colour.r * k, l.colour.g * k, l.colour.b * k, 0);
    // One that shines all around lies inside its edge everywhere.
    if (l.cone) this.aim[n]!.set(-l.aim.x * scale, -l.aim.y * scale, -l.aim.z * scale, edge * scale); else this.aim[n]!.set(0, 0, 0, -1);
  }
}

export class Lamps {
  readonly root = new Group();
  /** The lamps as the water sees them, for `Mirror.glows`. */
  readonly mirrored: Object3D;
  private readonly fixed: Shine[]; private readonly aboard: Shine[];
  private readonly bows: Shine[] = Array.from({ length: BOATS }, () => ({ from: null, place: new Vector3(), aim: new Vector3(), colour: WARM, strength: 0, reach: 1, cone: 0.4, beam: 0, halo: 0.8, faint: false }));
  private readonly all: Shine[]; private readonly lights: SpotLight[] = [];
  /** How much each boat is the one that is being watched, 0 to 1. */
  private readonly near = new Float32Array(BOATS); private watched = -1;
  private readonly node: ClusteredLightsNode | Few; private readonly size = new Vector2();
  private readonly points: Glints; private readonly beams: Beams; private last = NaN;

  constructor(renderer: WebGPURenderer, { standing = [], ship = [] }: { standing?: readonly Lamp[]; ship?: readonly Lamp[] }) {
    this.fixed = standing.map(shine); this.aboard = ship.map(shine); this.all = [...this.bows, ...this.aboard, ...this.fixed]; this.root.name = 'lamps'; this.root.userData.mirrored = false; this.root.userData.moves = true;
    this.node = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? new Blocks(MOST, TILE, SLICES, CROWD) : new Few();
    if (this.node instanceof ClusteredLightsNode) for (let n = Math.min(MOST, this.all.filter((l) => !l.faint).length); n > 0; n--) { const l = new SpotLight(0xffffff, 0, 1, 1, SOFT, 2); this.lights.push(l); this.root.add(l, l.target); }
    this.points = new Glints(this.all.length); this.beams = new Beams(this.all.filter((l) => l.beam || !l.from).length); this.root.add(this.points.air, this.beams.mesh); this.mirrored = this.points.water;
  }

  /** Gives the lamps to this scene and no other. Before anything of it is drawn or prepared. */
  light(renderer: WebGPURenderer, scene: Scene) {
    const { node } = this, lighting = renderer.lighting as unknown as { getNode(s: Scene): LightsNode }, usual = lighting.getNode; lighting.getNode = function (s) { return s === scene ? node : usual.call(this, s); };
  }
  /** Fits the blocks to the picture, before it is drawn. */
  fit(renderer: WebGPURenderer) { if (this.node instanceof ClusteredLightsNode) { renderer.getDrawingBufferSize(this.size); this.node.setSize(this.size.x, this.size.y); } }

  /** `ship`: where the ship is, from its own coordinates to the world. */
  update(time: number, eye: Vector3, { tick, boats, own }: Traffic, ship?: Matrix4) {
    const seconds = Math.min(0.1, Math.max(0, time - this.last)) || 0, fresh = Number.isNaN(this.last); this.last = time;
    for (const l of this.aboard) {
      const { at, aim, sweep } = l.from!; l.place.set(...at); if (aim) { l.aim.set(...aim).normalize(); if (sweep) l.aim.applyAxisAngle(UP, Math.sin((time / sweep[1] + sweep[2]) * Math.PI * 2) * sweep[0]); }
      if (ship) { l.place.applyMatrix4(ship); if (aim) l.aim.transformDirection(ship); }
    }
    for (const l of this.fixed) { const { aim, sweep, turns } = l.from!; if (aim && turns) l.aim.set(...aim).normalize().applyAxisAngle(UP, (time / turns) * Math.PI * 2); else if (aim && sweep) l.aim.set(...aim).normalize().applyAxisAngle(UP, Math.sin((time / sweep[1] + sweep[2]) * Math.PI * 2) * sweep[0]); }
    // The camera hangs some 8 metres behind the boat that is being watched. Another one has to fit that place clearly better to take its turn.
    const away = (n: number) => { const b = boats[n]; return b ? Math.hypot(b.x - Math.sin(b.yaw) * 8 - eye.x, b.z - Math.cos(b.yaw) * 8 - eye.z) : Infinity; };
    if (own !== undefined) this.watched = own; else { let best = away(this.watched) - 2; boats.forEach((_, n) => { const d = away(n); if (d < best) { best = d; this.watched = n; } }); }
    this.bows.forEach((l, n) => {
      const b = boats[n]; if (!b) { l.strength = l.beam = 0; return; }
      const to = n === this.watched ? 1 : 0, k = this.near[n] = fresh ? to : this.near[n]! + (to - this.near[n]!) * (1 - Math.exp(-4 * seconds)), mix = (key: keyof typeof OWN) => OTHER[key] + (OWN[key] - OTHER[key]) * k;
      // The rules go in whole steps and the picture lies between two of them.
      const late = (1 - (tick - Math.floor(tick))) / 60, s = Math.sin(b.yaw), c = Math.cos(b.yaw);
      l.place.set(b.x - b.vx * late + s * BOW.ahead, BOW.up + b.y, b.z - b.vz * late + c * BOW.ahead); l.aim.set(s, -BOW.down, c).normalize(); l.strength = mix('strength'); l.reach = mix('reach'); l.cone = mix('cone'); l.beam = mix('beam');
    });
    this.shed(eye); this.points.update(this.all, eye); this.beams.update(this.all, time);
  }

  /** Hands the lamps to the lights. */
  private shed(eye: Vector3) {
    const real = this.all.filter((l) => !l.faint), { node } = this;
    if (!(node instanceof Few)) return real.forEach((l, n) => { const light = this.lights[n]; if (light) hand(light, l); });
    // What a lamp does near the camera decides. The last one that has a place has already faded out, so nothing jumps when two change places.
    const worth = real.map((l) => { const d = Math.max(4, l.place.distanceTo(eye) - l.reach * 0.35); return { l, worth: l.strength / (d * d) }; }).sort((a, b) => b.worth - a.worth), least = worth[FEW]?.worth ?? 0;
    for (let n = 0; n < FEW; n++) { const w = worth[n]; node.set(n, w?.l, w && w.worth > 0 ? Math.sqrt(1 - least / w.worth) : 0); }
  }
}
function hand(light: SpotLight, l: Shine) {
  light.position.copy(l.place); light.color.copy(l.colour); light.intensity = l.strength; light.distance = l.reach;
  // One that shines all around has a cone of half a turn, so all of them are the same kind.
  if (l.cone) { light.target.position.copy(l.place).add(l.aim); light.angle = l.cone; light.penumbra = SOFT; } else { light.target.position.copy(l.place).add(UP); light.angle = Math.PI; light.penumbra = 0.02; }
}

/** Adds light to the finished picture, but never more than white. */
const over = (m: NodeMaterial) => { m.transparent = true; m.depthWrite = m.fog = m.lights = false; m.blending = CustomBlending; m.blendEquation = AddEquation; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcColorFactor; m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor; return m; };
const list = (count: number, size: number) => { const a = new InstancedBufferAttribute(new Float32Array(count * size), size); a.setUsage(DynamicDrawUsage); return a; };
/** The part of the light that haze leaves over, as in film.ts. */
const clear = (far: Float) => { const d = far.mul(0.0014); return exp(d.mul(d).negate()); };

/** The lamps themselves and the shine around them, as squares that face the camera; and once more upside down, for the picture in the water. */
class Glints {
  readonly air: Mesh; readonly water: Mesh;
  private readonly at: InstancedBufferAttribute; private readonly look: InstancedBufferAttribute;
  constructor(count: number) {
    const g = new InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setAttribute('lampAt', this.at = list(count, 4)); g.setAttribute('lampLook', this.look = list(count, 4)); g.instanceCount = count;
    const at = attribute<'vec4'>('lampAt', 'vec4'), both = varying(attribute<'vec4'>('lampLook', 'vec4')) as Vec4, look = both.rgb as Vec3, corner = varying(positionGeometry.xy);
    /** The square around a place, `least` pixels wide or more. Varying: how much smaller it should have been. */
    const square = (place: Vec3, wide: Float, least: number, pull: Float) => {
      const view = cameraViewMatrix.mul(vec4(place, 1)).toVar(), clip = cameraProjectionMatrix.mul(view).toVar(), size = wide.mul(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).toVar(), small = clip.w.mul(2 * least).div(viewportSize.y).toVar(), used = max(size, small).toVar();
      // A little nearer than it is, so the wall or mast that carries it does not cut through its shine.
      const near = cameraProjectionMatrix.mul(vec4(view.xy, min(view.z.add(pull), -0.4), 1)).toVar();
      return { at: vec4(clip.xy.add(positionGeometry.xy.mul(used).mul(vec2(viewportSize.y.div(viewportSize.x), 1))), near.z.div(near.w).mul(clip.w), clip.w), part: varying(select(wide.greaterThan(0), size.div(used), 0)) as Float, far: varying(length(view.xyz)) as Float };
    };
    {
      const m = over(new NodeMaterial()), { at: corners, part, far } = square(at.xyz as Vec3, at.w as Float, 5, (at.w as Float).mul(0.45)), r = length(corner).toVar();
      m.name = 'lamps'; m.vertexNode = corners;
      // The lamp, too bright for the film; close around it a glow; and far out a last faint shine that ends at the edge of the square.
      const core = exp(r.mul(r).mul(-900)).mul(26), ring = exp(r.mul(-9)).mul(0.55), veil = exp(r.mul(-3.2)).mul(r.oneMinus().max(0)).mul(0.075);
      m.fragmentNode = Fn(() => vec4(shownOf(look.mul(core.add(ring).add(veil)).mul(part.mul(part).mul(0.8).add(0.2)).mul(clear(far)).mul(r.oneMinus().max(0).sqrt()) as Vec3), 0))();
      this.air = new Mesh(g, m); this.air.frustumCulled = false; this.air.renderOrder = 4;
    }
    {
      // In light, not in finished colour, and with alpha left as it is: the water still sees the sky around it.
      const m = over(new NodeMaterial()), { at: corners, part, far } = square(vec3(at.x, at.y.negate(), at.z) as Vec3, (at.w as Float).mul(0.32), 3.5, float(0.6)), r = corner.dot(corner);
      m.name = 'lamps in the water'; m.vertexNode = corners; m.blendDst = OneFactor;
      m.fragmentNode = Fn(() => vec4(look.mul(both.a).mul(exp(r.mul(-5))).mul(part.mul(part).mul(0.85).add(0.15)).mul(clear(far)), 0))();
      this.water = new Mesh(g, m); this.water.frustumCulled = false; this.water.renderOrder = 2;
    }
  }
  update(all: readonly Shine[], eye: Vector3) {
    all.forEach((l, n) => {
      // A lamp that points somewhere is dull from the side and blinding from in front.
      let much = l.strength > 0 ? 0.35 + Math.min(1.5, Math.sqrt(l.strength) * 0.035) : 0; if (l.cone) { const ahead = to.copy(eye).sub(l.place).normalize().dot(l.aim); much *= 0.25 + 0.6 * Math.max(0, ahead) + 1.6 * Math.max(0, ahead) ** 24; }
      this.at.setXYZW(n, l.place.x, l.place.y, l.place.z, much ? l.halo * (0.75 + 0.25 * Math.min(2, much)) : 0); this.look.setXYZW(n, l.colour.r * much, l.colour.g * much, l.colour.b * much, 3 + Math.min(40, Math.sqrt(l.strength) * 0.3));
    });
    this.at.needsUpdate = this.look.needsUpdate = true;
  }
}
const to = new Vector3();

/** Soft noise in space, from -1 to 1 with a bump in each unit, that comes again after `CELLS`. As a picture it costs a beam one look, and not the work of eight corners at each step. */
const CELLS = 8;
let drifts: Data3DTexture | undefined;
function noiseInSpace() {
  if (drifts) return drifts;
  const FINE = 8, size = CELLS * FINE, data = new Uint8Array(size ** 3), ways = new Float32Array(CELLS ** 3 * 3), ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10); let seed = 8191; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < ways.length; n += 3) { const z = random() * 2 - 1, a = random() * Math.PI * 2, r = Math.sqrt(1 - z * z); ways[n] = Math.cos(a) * r; ways[n + 1] = Math.sin(a) * r; ways[n + 2] = z; }
  for (let k = 0, n = 0; k < size; k++) for (let j = 0; j < size; j++) for (let i = 0; i < size; i++, n++) {
    const at = [i / FINE, j / FINE, k / FINE] as const, low = at.map(Math.floor) as [number, number, number], d = at.map((v, c) => v - low[c]!) as [number, number, number], e = d.map(ease); let sum = 0;
    for (let c = 0; c < 8; c++) {
      const x = c & 1, y = (c >> 1) & 1, z = c >> 2, w = (((low[2] + z) % CELLS) * CELLS + ((low[1] + y) % CELLS)) * CELLS + ((low[0] + x) % CELLS);
      sum += (ways[w * 3]! * (d[0] - x) + ways[w * 3 + 1]! * (d[1] - y) + ways[w * 3 + 2]! * (d[2] - z)) * (x ? e[0]! : 1 - e[0]!) * (y ? e[1]! : 1 - e[1]!) * (z ? e[2]! : 1 - e[2]!);
    }
    data[n] = Math.max(0, Math.min(255, Math.round(128 + sum * 1.35 * 127)));
  }
  const t = drifts = new Data3DTexture(data, size, size, size); t.format = RedFormat; t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const drift = (p: Node) => (texture3D(noiseInSpace(), (p as Vec3).div(CELLS)).level(float(0)) as unknown as Vec4).r.mul(255 / 127).sub(128 / 127) as Float;

/** Steps through the beam on each look. */
const STEPS = 12;
/** Light that the crystals in the air throw back out of a beam. One shape for all beams; the light is added up on the way of the look through it. */
class Beams {
  readonly mesh: Mesh;
  private readonly from: InstancedBufferAttribute; private readonly way: InstancedBufferAttribute; private readonly look: InstancedBufferAttribute; private readonly time = shared(0); private readonly count: number;
  constructor(count: number) {
    this.count = count;
    const cone = new CylinderGeometry(1, 0, 1, 24, 1).translate(0, 0.5, 0), g = new InstancedBufferGeometry(); g.setIndex(cone.index); g.setAttribute('position', cone.attributes.position!);
    g.setAttribute('beamFrom', this.from = list(count, 4)); g.setAttribute('beamWay', this.way = list(count, 4)); g.setAttribute('lampLook', this.look = list(count, 3)); g.instanceCount = count;
    const from = attribute<'vec4'>('beamFrom', 'vec4'), aim = attribute<'vec4'>('beamWay', 'vec4'), m = over(new NodeMaterial()); m.name = 'beams'; m.side = BackSide;
    // The cone stands on its tip and gets a little room around it.
    const side = normalize(vec3(aim.z, 0, aim.x.negate()).add(vec3(1e-4, 0, 0))), up = side.cross(aim.xyz), far = positionGeometry.y.mul(from.w), wide = far.mul(aim.w).mul(1.04).add(0.04);
    m.positionNode = from.xyz.add(aim.xyz.mul(far)).add(side.mul(positionGeometry.x).add(up.mul(positionGeometry.z)).mul(select(positionGeometry.y.greaterThan(0.5), wide, 0)));
    const tip = varying(from.xyz) as Vec3, long = varying(from.w) as Float, line = varying(aim.xyz) as Vec3, open = varying(aim.w) as Float, tint = varying(attribute<'vec3'>('lampLook', 'vec3')) as Vec3;
    /** Where the look goes into the beam and where it comes out, in metres from the eye. */
    const span = Fn(() => {
      const look = positionWorld.sub(cameraPosition).toVar(), out = length(look).toVar(), d = look.div(out).toVar(), w = cameraPosition.sub(tip).toVar(), cc = float(1).div(open.mul(open).mul(1.0816).add(1)).toVar();
      const dv = d.dot(line).toVar(), wv = w.dot(line).toVar(), a = dv.mul(dv).sub(cc).toVar(), b = dv.mul(wv).sub(w.dot(d).mul(cc)).toVar(), c = wv.mul(wv).sub(w.dot(w).mul(cc)).toVar(), root = sqrt(max(b.mul(b).sub(a.mul(c)), 0)).toVar(), k = a.abs().max(1e-5).mul(a.lessThan(0).select(-1, 1)).toVar();
      const r = b.negate().sub(root).div(k).toVar(), s = b.negate().add(root).div(k).toVar(), first = min(r, s).toVar(), second = max(r, s).toVar(), end = out.sub(0.02);
      const good = (t: Float) => t.lessThan(end).and(wv.add(dv.mul(t)).greaterThan(0)).and(wv.add(dv.mul(t)).lessThan(long));
      const within = c.greaterThan(0).and(wv.greaterThan(0)).and(wv.lessThan(long)), into = select(within, 0, select(good(first as Float), first, select(good(second as Float), second, long.sub(wv).div(dv.abs().max(1e-4).mul(dv.lessThan(0).select(-1, 1))))));
      // Nothing of it goes on under the water.
      return vec4(max(into, 0), min(out, select(d.y.lessThan(-1e-4), cameraPosition.y.div(d.y.negate()), out)), out, 0);
    })().toVar() as Vec4;
    const look = positionWorld.sub(cameraPosition).div(span.z).toVar();
    m.fragmentNode = Fn(() => {
      const start = span.x.toVar(), way = max(span.y.sub(start), 0).toVar(), step = way.div(STEPS).toVar(), jitter = screenCoordinate.dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract().toVar(), sum = float(0).toVar();
      If(way.greaterThan(0), () => {
        Loop(STEPS, ({ i }: { i: Node }) => {
          const p = cameraPosition.add(look.mul(start.add(step.mul(float(i as Node<'int'>).add(jitter))))).toVar(), q = p.sub(tip).toVar(), s = q.dot(line).max(0.02).toVar(), off = length(q.sub(line.mul(s))).div(s.mul(open).add(0.05)).toVar();
          // Thin mist drifts through it.
          const air = drift(p.mul(0.11).add(vec3(this.time.mul(0.05), 0, this.time.mul(0.03)))), fine = drift(p.mul(0.37).sub(vec3(this.time.mul(0.09), this.time.mul(0.04), 0)));
          const mist = air.mul(0.75).add(fine.mul(0.35)).add(0.7).max(0.12), end = s.div(long).clamp(0, 1).toVar();
          sum.addAssign(exp(off.mul(off).mul(-3.4)).mul(off.oneMinus().max(0).mul(3).min(1)).mul(mist).mul(end.mul(end).oneMinus()).div(s.mul(s).mul(open).add(s.mul(0.35)).add(0.6)));
        });
      });
      // Crystals throw most of the light onwards: a beam that comes towards you is brighter than one that goes away.
      const ahead = look.dot(line).negate(), throws = float(0.75).div(ahead.mul(-1.1).add(1.32).max(0.05).pow(1.5)).mul(0.6).add(0.4);
      return vec4(shownOf(tint.mul(sum).mul(step).mul(throws).mul(clear(start)) as Vec3), 0);
    })();
    // It stands as far away as the middle of the beam on this look, so ice in front of it hides it and ice behind it does not.
    m.depthNode = Fn(() => { const w = cameraPosition.sub(tip), a = look.dot(line), t = w.dot(line).mul(a).sub(w.dot(look)).div(float(1).sub(a.mul(a)).max(1e-3)).clamp(span.x, max(span.y, span.x)); return viewZToPerspectiveDepth(cameraViewMatrix.mul(vec4(cameraPosition.add(look.mul(max(t, 0.5))), 1)).z as Float, cameraNear, cameraFar); })();
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  update(all: readonly Shine[], time: number) {
    let n = 0; this.time.value = time;
    for (const l of all) if (l.beam > 0 && l.strength > 0 && n < this.count) {
      const much = l.beam * Math.sqrt(l.strength) * 0.012; this.from.setXYZW(n, l.place.x, l.place.y, l.place.z, l.reach); this.way.setXYZW(n, l.aim.x, l.aim.y, l.aim.z, Math.tan(l.cone)); this.look.setXYZ(n, l.colour.r * much, l.colour.g * much, l.colour.b * much); n++;
    }
    (this.mesh.geometry as InstancedBufferGeometry).instanceCount = n; this.mesh.visible = n > 0; this.from.needsUpdate = this.way.needsUpdate = this.look.needsUpdate = true;
  }
}
