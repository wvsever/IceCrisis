/** Snow in the air: what falls, what the wind drives over the ice, and what glitters on a clear day. All of it follows from the time and the wind, so a moment always looks the same. */
import { Group, InstancedMesh, PlaneGeometry, type Camera } from 'three';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, dot, float, Fn, hash, If, instancedArray, instanceIndex, length, max, mix, mod, normalize, positionGeometry, pow, select, sin, smoothstep, step, texture, uint, uniform, varyingProperty, viewportSize, vec2, vec3, vec4 } from 'three/tsl';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { NOISE } from '../tsl/noise.ts';
import type { Air } from './air.ts';
import { snowPopulation, validateSnowCapacity } from './snow-population.ts';
import { CAMERA, Chooser, ChosenFlecks, choosesItself, flecks, zoom, index as n, type F, type Flecks, type Lens, type N, type Reveals, type V2, type V3, type V4 } from './flecks.ts';

const chance = (k: number) => hash(n.add(k * 7919)) as unknown as F;
/** The same for a thing with this number. */
const chanceOf = (of: N, k: number) => hash(of.toFloat().add(k * 7919)) as unknown as F;
/** A box of things goes with the camera: what leaves on one side comes back on the other. */
const around = (p: V3, box: V3, middle: V3) => mod(p.sub(middle), box).sub(box.mul(0.5)).add(middle) as unknown as V3;
/** 1 inside the box and 0 at its walls. */
const inside = (p: V3, box: V3, middle: V3) => { const d = p.sub(middle).abs().div(box.mul(0.5)); return smoothstep(0.98, 0.78, max(d.x, d.z)).mul(smoothstep(1, 0.85, d.y)) as unknown as F; };

/** Whether something at `p`, and what it leaves behind while the shutter is open, can be in the picture. Most of a box around the camera is not. */
const inView = (p: V3, { clip }: Lens) => { const at = clip(p).toVar(), room = at.w.add(1.2); return at.w.greaterThan(0).and(at.x.abs().lessThan(room)).and(at.y.abs().lessThan(room.add(1))); };
/** Works something out only for what can be seen: the rest of the snow stays at 0, and is then not drawn. */
const when = (seen: ReturnType<typeof inView>, make: () => F) => { const v = float(0).toVar(); If(seen, () => { v.assign(make()); }); return v as unknown as F; };

/** The kinds of snow in this air, and the storm that they all follow. */
function parts({ time, sun, white, grey, haze, heightOf, wind }: Air, reveals: Reveals) {
  const storm = uniform(0), { way: windWay, speed: windSpeed, gone: windGone, along, across, gust } = wind;

  /** Falling snow in three depths: a few large soft flakes close by, many ahead, and fine snow far away. Thin close to the eye, so it never hides the ice ahead. */
  const falling = { pick: (lens: Lens) => {
    const kind = mod(n, 32).toVar(), near = kind.lessThan(0.5), mid = kind.lessThan(12.5), { eye } = lens;
    const box = select(near, vec3(13, 7, 13), select(mid, vec3(36, 15, 36), vec3(96, 30, 96))).toVar() as unknown as V3, middle = eye.add(vec3(0, box.y.mul(0.16), 0)).toVar() as unknown as V3;
    const s1 = chance(1), s2 = chance(2), s3 = chance(3), heavy = chance(4).toVar(), fall = heavy.mul(0.7).add(0.75), sway = time.mul(heavy.add(0.6)).add(s1.mul(40)).toVar();
    // The wind takes each flake along at nearly its own speed. Eddies move it to and fro, and gusts press it down and forward.
    const carried = windGone.mul(heavy.mul(-0.22).add(1.04)), eddy = vec3(sin(sway).mul(0.45), sin(sway.mul(0.7).add(2)).mul(0.25), cos(sway.mul(0.83)).mul(0.45));
    const p = around(vec3(s1, s2, s3).mul(box).add(vec3(windWay.x.mul(carried), time.mul(fall).negate(), windWay.y.mul(carried))).add(eddy) as unknown as V3, box, middle).toVar();
    const s = along(p.x as unknown as F, p.z as unknown as F), c = across(p.x as unknown as F, p.z as unknown as F), seen = inView(p as unknown as V3, lens).toVar(), g = when(seen as unknown as ReturnType<typeof inView>, () => gust(s, c) as unknown as F), far = length(p.sub(eye)).toVar(), speed = windSpeed.mul(g.mul(0.5).add(0.7));
    const run = vec3(windWay.x.mul(speed).add(cos(sway).mul(0.35)), fall.negate().mul(g.mul(0.5).add(0.8)), windWay.y.mul(speed)).mul(select(near, 0.012, 0.02));
    const alpha = when(seen as unknown as ReturnType<typeof inView>, () => inside(p as unknown as V3, box, middle).mul(smoothstep(0.02, 0.22, p.y.sub(heightOf(p.x as unknown as F, p.z as unknown as F)))).mul(smoothstep(1.1, 4.2, far)).mul(select(near, 0.42, 1)).mul(mix(float(1), g.mul(1.1).add(0.45), storm.mul(0.75).add(0.1))) as unknown as F);
    return { at: p, run: run as unknown as V3, wide: select(near, 0.04, select(mid, 0.034, 0.044)).mul(pow(chance(5), 2).mul(0.85).add(0.45)) as unknown as F, alpha: alpha as unknown as F };
  }, rest: (at: V3) => ({ colour: mix(grey, white, 0.86) as unknown as V3, shows: haze(at).oneMinus().mul(0.85).add(0.15) as unknown as F }) };

  /** Where the wind has gathered loose snow: long thin streams that lie along it and travel with it. The same for all that blows over the ice, so grains and veils go together. */
  const stream = (s: F, c: F) => texture(NOISE, vec2(s.sub(windGone.mul(0.62)).mul(0.006), c.mul(0.085)) as unknown as V2).level(float(3)).r.mul(0.65).add(texture(NOISE, vec2(s.sub(windGone.mul(0.8)).mul(0.013), c.mul(0.31).add(0.4)) as unknown as V2).level(float(2)).r.mul(0.35)) as unknown as F;
  /** How a stream snakes to the side of the wind. */
  const snake = (s: F, c: F) => { const p = s.sub(windGone.mul(0.45)); return sin(p.mul(0.33).add(c.mul(0.1))).mul(0.85).add(sin(p.mul(0.83).sub(c.mul(0.17)).add(1.7)).mul(0.24)).add(sin(p.mul(1.9).add(c.mul(0.5))).mul(0.05)) as unknown as F; };
  /** From along and across the wind to the place in the world. */
  const back = (s: F, c: F) => vec2(s.mul(windWay.x).sub(c.mul(windWay.y)), s.mul(windWay.y).add(c.mul(windWay.x))) as unknown as V2;
  const gathered = (s: F, c: F) => smoothstep(mix(0.53, 0.41, storm.sqrt()), mix(0.64, 0.55, storm.sqrt()), stream(s, c)).pow(1.4).mul((gust(s, c) as unknown as F).mul(0.8).add(storm.mul(0.3).add(0.3))) as unknown as F;
  /** Only over ice: from the edge it blows out over the water a little and is gone. */
  const overIce = (ground: F) => smoothstep(0.28, 0.5, ground).mul(smoothstep(0.5, 1.8, windSpeed)) as unknown as F;

  const LANE = 58;
  /** Single grains that jump along low over the ice. */
  const grains = { pick: (lens: Lens) => {
    const { eye } = lens, ex = eye.x as unknown as F, ez = eye.z as unknown as F;
    const high = pow(chance(3), 3).mul(storm.mul(0.75).add(0.16)).toVar(), pace = high.mul(0.35).add(0.72).add(chance(4).mul(0.14)), box = vec3(LANE, 1, LANE) as unknown as V3;
    const mine = vec3(along(ex, ez), 0, across(ex, ez)) as unknown as V3;
    const q = around(vec3(chance(1).mul(LANE).add(windGone.mul(pace)), 0.5, chance(2).mul(LANE)) as unknown as V3, box, mine).toVar(), s = q.x as unknown as F, c = q.z as unknown as F, bend = snake(s, c).toVar();
    const flat = back(s, c.add(bend) as unknown as F).toVar(), ground = heightOf(flat.x as unknown as F, flat.y as unknown as F).toVar(), hop = sin(time.mul(chance(5).mul(5).add(5)).add(chance(6).mul(6.28))).abs();
    const p = vec3(flat.x, max(ground, 0.4).add(0.025).add(high.mul(hop.mul(0.5).add(0.5))), flat.y).toVar() as unknown as V3, lean = snake(s.add(0.4) as unknown as F, c).sub(bend).div(0.4), ahead = back(float(1) as unknown as F, lean as unknown as F).mul(windSpeed.mul(0.021).add(0.02));
    const alpha = when(inView(p, lens), () => gathered(s, c).mul(inside(q as unknown as V3, box, mine)).mul(overIce(ground)).mul(smoothstep(1.6, 4.5, length(p.sub(eye)))).mul(storm.mul(0.1).add(0.6)) as unknown as F);
    return { at: p, run: vec3(ahead.x, 0, ahead.y) as unknown as V3, wide: chance(7).mul(0.022).add(0.02) as unknown as F, alpha: alpha as unknown as F };
  }, rest: (at: V3) => ({ colour: white as unknown as V3, shows: haze(at).oneMinus() as unknown as F }) };
  /** The streams themselves: long soft bands of the finest snow, that bend with the wind and lie on the ice whatever its height. Each is a row of pieces between joints. */
  const LONG = 22;
  const wideOf = (band: N) => pow(chanceOf(band, 4), 3).mul(storm.mul(0.3).add(0.07)).add(0.045) as unknown as F;
  /** What a band is at a joint, `u` from 0 to 1 along it: its place, how much snow blows there, which way it goes, and how far along the wind. Only this takes long to work out. */
  const joint = (band: N, u: F, { eye }: Lens) => {
    const ex = eye.x as unknown as F, ez = eye.z as unknown as F, long = chanceOf(band, 3).mul(8).add(6), box = vec3(LANE, 1, LANE) as unknown as V3, mine = vec3(along(ex, ez), 0, across(ex, ez)) as unknown as V3;
    const q = around(vec3(chanceOf(band, 1).mul(LANE).add(windGone.mul(chanceOf(band, 5).mul(0.16).add(0.62))), 0.5, chanceOf(band, 2).mul(LANE)) as unknown as V3, box, mine).toVar(), c = q.z as unknown as F, s = q.x.add(u.sub(0.5).mul(long)).toVar() as unknown as F, own = chanceOf(band, 8).mul(1.6).toVar(),
      // Each bends at a slightly different place. All at once they would lie side by side like the tracks of a ski.
      bend = snake(s.add(own) as unknown as F, c).toVar();
    const flat = back(s, c.add(bend) as unknown as F).toVar(), ground = heightOf(flat.x as unknown as F, flat.y as unknown as F).toVar(), p = vec3(flat.x, max(ground, 0.42), flat.y).toVar(), lean = back(float(1) as unknown as F, snake(s.add(own).add(0.3) as unknown as F, c).sub(bend).div(0.3) as unknown as F);
    const much = gathered(s, c).mul(inside(q as unknown as V3, box, mine)).mul(overIce(ground)).mul(smoothstep(3, 10, length(eye.sub(p)))).toVar();
    return { place: vec4(p, much) as unknown as V4, goes: vec4(lean, s, 0) as unknown as V4 };
  };
  /** Less than this much snow is not drawn. */
  const LITTLE = 0.002; /** No band is thinner than this many points of the picture. */ const THIN = 2;
  const streamLook = (band: N, u: F, v: F, { place, goes }: { place: V4; goes: V4 }, look: ReturnType<typeof varyingProperty>, thread: ReturnType<typeof varyingProperty>, deep: ReturnType<typeof varyingProperty>) => {
    const p = place.xyz.toVar(), much = place.w, wide = wideOf(band).toVar();
    // It turns to the eye, and its lower edge stays on the ice, or the ice would cut it off in a hard line.
    const toEye = cameraPosition.sub(p).toVar(), side = normalize(cross(vec3(goes.x, 0, goes.y), toEye)).toVar();
    // With one sample for each point a band that is thinner than that would fall apart in pieces. So it is never thinner, and hides less in return.
    const drawn = reveals ? max(wide, length(toEye).mul(THIN).div(zoom.mul(viewportSize.y))).toVar() : wide;
    // Where no snow blows the band has no width, and costs nothing.
    const broad = drawn.mul(step(LITTLE, much)).toVar(), lifted = p.add(vec3(0, side.y.abs().mul(broad).add(0.012), 0)).add(side.mul(v).mul(broad)).toVar();
    look.assign(vec4(vec2(v, u), much.mul(storm.mul(0.06).add(0.24)).mul(float(1).sub(wide.mul(1.6))).mul(haze(lifted as unknown as V3).oneMinus()).mul(wide.div(drawn)), 0));
    thread.assign(vec2(goes.z.sub(windGone.mul(0.85)).mul(0.09).add(chanceOf(band, 6)), v.mul(wide).mul(0.28).add(chanceOf(band, 7))));
    const at = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(lifted, 1))).toVar(); if (reveals) deep.assign(at.w); return at;
  };
  /** On WebGPU the graphics card works out every joint once and then draws only the pieces that show. */
  function streams(count: number, renderer: WebGPURenderer | null) {
    const m = new NodeMaterial(); m.transparent = true; m.depthWrite = false; m.fog = false; m.side = 2; const look = varyingProperty('vec4', 'vStream'), thread = varyingProperty('vec2', 'vThread'), deep = varyingProperty('float', 'vDeep');
    // A band is often thinner than a point of the screen, and then these run far past its edges.
    m.fragmentNode = Fn(() => { const x = look.x.mul(look.x).oneMinus().max(0).toVar(), u = look.y.mul(look.y.oneMinus()).mul(4).max(0).toVar(), fine = texture(NOISE, thread).r.mul(0.6).add(texture(NOISE, thread.mul(vec2(4.3, 2.6)).add(0.31)).r.mul(0.4)); const a = look.z.mul(x).mul(x).mul(u).mul(smoothstep(0.36, 0.66, fine)).mul(1.3).clamp(0, 1); return vec4(white, reveals ? a.mul(reveals(deep as unknown as F)) : a); })();
    const u = positionGeometry.x.add(0.5) as unknown as F, v = positionGeometry.y.mul(2) as unknown as F, ready = (mesh: InstancedMesh) => { mesh.frustumCulled = false; mesh.renderOrder = 2; return mesh; };
    if (!choosesItself(renderer)) {
      m.vertexNode = Fn(() => streamLook(instanceIndex, u, v, joint(instanceIndex, u, CAMERA), look, thread, deep))();
      const mesh = ready(new InstancedMesh(new PlaneGeometry(1, 1, LONG, 1), m, count)); return { mesh, chooser: null, set share(k: number) { mesh.count = k; } };
    }
    // Short enough that no corner shows where a band bends close by.
    const PARTS = LONG * 2, JOINTS = PARTS + 1, places = instancedArray(count * JOINTS, 'vec4'), ways = instancedArray(count * JOINTS, 'vec4'), pieces = instancedArray(count * PARTS, 'uint'), chooser = new Chooser(count * PARTS);
    const joints = Fn(() => {
      const band = instanceIndex.div(JOINTS).toVar(), at = joint(band, instanceIndex.mod(JOINTS).toFloat().div(PARTS) as unknown as F, chooser.lens); places.element(instanceIndex).assign(at.place); ways.element(instanceIndex).assign(at.goes);
    })().compute(count * JOINTS).setName('Snow: joints of streams');
    chooser.first.push(joints);
    chooser.by((piece, keep) => {
      const from = piece.add(piece.div(PARTS)).toVar(), a = places.element(from).toVar() as unknown as V4, b = places.element(from.add(1)).toVar() as unknown as V4;
      If(max(a.w, b.w).greaterThan(LITTLE).and(inView(a.xyz as unknown as V3, chooser.lens).or(inView(b.xyz as unknown as V3, chooser.lens))), () => { pieces.element(keep()).assign(piece); });
    });
    m.vertexNode = Fn(() => {
      const piece = pieces.element(instanceIndex).toVar(), band = piece.div(PARTS).toVar(), at = piece.mod(PARTS).add(uint(u)).toVar(), n = band.mul(JOINTS).add(at).toVar();
      return streamLook(band, at.toFloat().div(PARTS) as unknown as F, v, { place: places.element(n) as unknown as V4, goes: ways.element(n) as unknown as V4 }, look, thread, deep);
    })();
    const g = new PlaneGeometry(1, 1); g.setIndirect(chooser.draw); const mesh = ready(new InstancedMesh(g, m, count * PARTS));
    return { mesh, chooser, set share(k: number) { chooser.share = k * PARTS; joints.count = Math.max(1, k * JOINTS); } };
  }
  /** Diamond dust: on a clear cold day crystals flash here and there, mostly towards the sun. */
  const crystals = () => {
    const box = vec3(24, 8, 24) as unknown as V3, middle = cameraPosition.add(vec3(0, 1, 0)) as unknown as V3, p = around(vec3(chance(1), chance(2), chance(3)).mul(box).add(vec3(windWay.x.mul(windGone).mul(0.35), time.mul(-0.22), windWay.y.mul(windGone).mul(0.35))) as unknown as V3, box, middle).toVar(), way = p.sub(cameraPosition).toVar(), far = length(way).toVar();
    const flash = pow(max(sin(time.mul(chance(4).mul(2.4).add(1.2)).add(chance(5).mul(6.28))), 0), 28), sunny = pow(max(dot(way.div(max(far, 0.01)), sun), 0), 3).mul(0.85).add(0.15);
    return { at: p, run: vec3(0, 0, 0) as unknown as V3, wide: chance(6).mul(0.012).add(0.016) as unknown as F, colour: mix(vec3(1, 0.97, 0.9), vec3(0.93, 0.98, 1), chance(7)) as unknown as V3, alpha: flash.mul(sunny).mul(smoothstep(2, 4, far)).mul(inside(p, box, middle)).mul(smoothstep(0.32, 0.08, storm)).mul(2).min(1) as unknown as F };
  };
  return { falling, grains, streams, crystals, storm };
}

/** All snow in the air: what falls, what the wind drives over the ice, and what glitters. */
export class Snow {
  readonly root = new Group(); private readonly falls: ChosenFlecks; private readonly grains: ChosenFlecks; private readonly glitter: Flecks; private readonly streams: ReturnType<ReturnType<typeof parts>['streams']>; private readonly most: { falls: number; grains: number; streams: number };
  private readonly storm: { value: number }; private disposed = false;
  /** With the renderer the graphics card chooses what shows; then call `choose` before each picture. */
  constructor(air: Air, renderer: WebGPURenderer | null = null, reveals: Reveals = null, falls = 60000, low = 26000, bands = 3600) {
    validateSnowCapacity(falls, low, bands);
    const { falling, grains, streams, crystals, storm } = parts(air, reveals); this.storm = storm;
    this.most = { falls, grains: low, streams: bands }; this.falls = new ChosenFlecks(renderer, falls, 4, falling, reveals); this.grains = new ChosenFlecks(renderer, low, 3, grains, reveals); this.glitter = flecks(1800, 4, crystals, reveals); this.streams = streams(bands, renderer);
    for (const [name, mesh] of Object.entries({ falling: this.falls.mesh, grains: this.grains.mesh, glitter: this.glitter, streams: this.streams.mesh })) (mesh.material as NodeMaterial).name = `Snow: ${name}`;
    this.root.add(this.streams.mesh, this.grains.mesh, this.falls.mesh, this.glitter);
  }
  /** Storm from 0 to 1. A slow graphics card gets fewer of everything, never another kind of picture. */
  set(now: number, quality: number) {
    if (this.disposed) throw new Error('Snow renderer disposed');
    const population = snowPopulation(now, quality, this.most);
    this.storm.value = population.storm;
    this.falls.share = population.falls; this.grains.share = population.grains; this.streams.share = population.streams; this.glitter.visible = population.glitter;
  }
  /** Call before the picture, with its camera. */
  choose(renderer: WebGPURenderer, camera: Camera) { for (const chooser of [this.streams.chooser, this.grains.chooser, this.falls.chooser]) chooser?.choose(renderer, camera); }
  /** Releases only meshes and materials created by this instance, not borrowed air textures. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const mesh of [this.falls.mesh, this.grains.mesh, this.glitter, this.streams.mesh]) {
      mesh.removeFromParent(); mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) material.dispose();
    }
    this.falls.dispose(); this.grains.dispose(); this.streams.mesh.dispose(); this.streams.chooser?.dispose(); this.root.removeFromParent();
  }
}

