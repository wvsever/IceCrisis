/**
 * Spray that lives on the graphics card. Each frame hands over a short list of jets; one program makes their drops, one moves all drops
 * that are left, and two draw them. Nothing here goes through the drops one by one on the processor.
 */
import { BufferAttribute, type DepthTexture, DoubleSide, InstancedBufferGeometry, Matrix4, Mesh, type Texture, Vector3, Vector4 } from 'three';
import { NodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import {
  cameraPosition, cameraProjectionMatrix, cos, cross, exp, float, floor, Fn, hash, If, instancedArray, instanceIndex, length, Loop, max, mix, normalize, positionGeometry, positionView, positionWorld, select, sin, smoothstep, sqrt,
  texture, uint, uniform, uniformArray, varyingProperty, vec2, vec3, vec4, viewportSize,
} from 'three/tsl';
import type { Releasable } from '../contracts/memory.ts';
import { CRUMB, DROP, MIST, SHEET, type DropWorld, type Jet } from './jets.ts';
import { SHARP, type Sea } from '../sim/sea.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** Places for small drops and bits of ice, and for the wide pieces: sheets and mist. */
const FINE = 24576, WIDE = 4096, ROWS = 6;
/** Most sources in one frame. */
export const JETS = 96;
/** The drops move in steps of this many seconds, however fast pictures come, and at most so many of them in one picture. */
const STEP = 1 / 60, MOST = 5;
/** Trains of waves of an open sea, at most. */
const TRAINS = 6;
/** So many drops one after the other leave together and make a string. */
const STRING = 12;

export interface SprayWorld extends DropWorld {
  /** Seconds, the same that the waves have. */ time: Float;
  /** Noise that tears the sheets apart. */ torn: Texture;
  /** Height of waves that are not among the trains of the sea, as those of falling ice. */ waves?(p: Node<'vec2'>): Float;
  /** How many metres before the camera the next solid thing behind this point is, where the picture knows it. */ behind?(): Float | null | undefined;
  /** Where the spray is laid over the finished scene: 1 where it is nearer than what stands there, else 0, by its distance along the way the camera looks. Null where it is drawn in the scene. */ reveals?(ahead: Float): Float | null | undefined;
}
/** A map of the shadows of what stands still, and what takes a place in the world into it. */
export interface Shadows { map: DepthTexture; /** The place comes out as 0 to 1 in x, and 0 to `high` in y. */ matrix: Matrix4; high: number }

/** Places in a ring: the oldest are given away again. What is between `tail` and `head` may still be in the air. */
export class Ring {
  readonly tail = uniform(0, 'uint'); readonly live = uniform(0, 'uint');
  private head = 0; private readonly size: number;
  /** For the last frames: when the last one of each ends, and how many there were. */
  private readonly ends = new Float64Array(1024); private readonly counts = new Uint32Array(1024); private first = 0; private last = 0;
  constructor(size: number) { this.size = size; }
  /** Room for `count` more, as the number of the first place. */
  take(count: number, end: number) {
    const at = this.head; this.head = (at + count) % this.size;
    this.ends[this.last] = end; this.counts[this.last] = count; this.last = (this.last + 1) % 1024; if (this.last === this.first) this.drop();
    this.live.value += count; while (this.live.value > this.size) this.drop();
    return at;
  }
  /** Gives back what has ended. */
  sweep(now: number) { while (this.first !== this.last && this.ends[this.first]! < now) this.drop(); }
  private drop() { const n = this.counts[this.first]!; this.first = (this.first + 1) % 1024; this.live.value -= n; this.tail.value = (this.tail.value + n) % this.size; }
}

export class Drops implements Releasable {
  readonly meshes: Mesh<InstancedBufferGeometry, NodeMaterial>[];
  private readonly renderer: WebGPURenderer;
  private readonly list = Array.from({ length: JETS * ROWS }, () => new Vector4());
  private readonly fine = new Ring(FINE); private readonly wide = new Ring(WIDE);
  private readonly rest = uniform(0); private readonly steps = uniform(0, 'uint'); private readonly time = uniform(0); private readonly turn = uniform(0, 'uint'); private readonly jets = uniform(0, 'uint'); private readonly seconds = uniform(0);
  private readonly make; private readonly move; private readonly water: (p: Node<'vec2'>, open: Float) => Float;
  /** The map of the shadows of all that stands still, for the place that is shown. */
  private readonly shadows; private readonly sunward = uniform(new Matrix4()); private readonly high = uniform(1);
  private readonly trains = Array.from({ length: TRAINS }, () => new Vector4()); private readonly phases = Array.from({ length: TRAINS }, () => new Vector4());
  private readonly eyeMoves = uniform(new Vector3()); private readonly eye = new Vector3();
  private count = 0; private born = 0; private due = 0; private now = 0;

  constructor(renderer: WebGPURenderer, shadows: Shadows | null, world: SprayWorld) {
    this.renderer = renderer; this.shadows = shadows && texture(shadows.map); const { wind } = world;
    // Place and seconds left; speed and size; kind with a chance as its fraction, seconds in all, how open the water is (below zero: there is none), and its height.
    const place = instancedArray(FINE + WIDE, 'vec4'), speed = instancedArray(FINE + WIDE, 'vec4'), kind = instancedArray(FINE + WIDE, 'vec4'), list = uniformArray<'vec4'>(this.list, 'vec4');
    const { fine, wide } = this;

    const trains = uniformArray<'vec4'>(this.trains, 'vec4'), phases = uniformArray<'vec4'>(this.phases, 'vec4');
    this.water = (p, open) => {
      const h = float(0).toVar();
      Loop(TRAINS, ({ i }) => { const t = trains.element(i), c = cos(p.x.mul(t.y).add(p.y.mul(t.z)).sub(world.time.mul(t.w)).add(phases.element(i).x)).toVar(); h.addAssign(c.add(c.mul(c).mul(2).sub(1).mul(SHARP)).mul(t.x)); });
      const more = world.waves?.(p); return (more ? h.mul(open).add(more) : h.mul(open)) as Float;
    };

    this.make = Fn(() => {
      // The list says at which drop each jet begins, so halving it finds the right one.
      const lo = uint(0).toVar(), hi = this.jets.sub(1).toVar();
      Loop(7, () => { const mid = lo.add(hi).add(1).shiftRight(1).toVar(); If(list.element(mid.mul(ROWS).add(4)).x.lessThanEqual(instanceIndex.toFloat()), () => { lo.assign(mid); }).Else(() => { hi.assign(mid.sub(1)); }); });
      const row = (n: number) => list.element(lo.mul(ROWS).add(n)).toVar(), a = row(0), b = row(1), c = row(2), d = row(3), e = row(4), f = row(5);
      const n = instanceIndex.sub(e.x.toUint()).toVar(), broad = a.w.equal(SHEET).or(a.w.equal(MIST)).toVar(), string = a.w.equal(DROP).toVar();
      const slot = select(broad, f.z.toUint().add(n).mod(WIDE).add(FINE), f.z.toUint().add(n).mod(FINE)).toVar();
      // The drops of one string share their chance; `along` is the place in it.
      const own = instanceIndex.add(this.turn.mul(8192)).toVar(), shared = select(string, own.sub(n.mod(STRING)), own).toVar(), along = select(string, n.mod(STRING).toFloat().div(STRING), float(0.5)).toVar();
      const chance = (k: number) => hash(shared.mul(8).add(k)) as unknown as Float, lone = (k: number) => hash(own.mul(8).add(k).add(0x40000000)) as unknown as Float;
      const way = chance(1).mul(Math.PI * 2).toVar(), round = vec2(cos(way), sin(way)).toVar(), ringed = d.w.greaterThan(0).toVar(), other = select(f.w.greaterThan(0).and(chance(2).lessThan(0.5)), -1, 1).toVar();
      const hard = chance(3).toVar(), r = vec3(chance(4), chance(5), chance(6)).sub(0.5).toVar(), little = vec3(lone(1), lone(2), lone(3)).sub(0.5).toVar(), aside = d.xy.div(max(length(d.xy), 0.001));
      const out = select(ringed, round.mul(d.w).mul(hard), d.xy.mul(other).mul(mix(0.4, 1, hard))).toVar(), up = d.z.mul(select(ringed, hard.mul(0.65).oneMinus().mul(mix(0.45, 1, chance(7))), mix(0.35, 1, chance(7))));
      const v = vec3(out.x, up, out.y).add(r.mul(c.w)).mul(along.mul(0.5).add(0.75)).add(vec3(b.x, 0, b.y).mul(b.z)).add(little.mul(select(string, select(ringed, 1.6, 0.22), 0))).toVar();
      const from = a.xyz.add(vec3(c.x, 0, c.y).mul(chance(1))).add(vec3(aside.x, 0, aside.y).mul(f.w).mul(other)).add(select(ringed, vec3(round.x, 0, round.y).mul(c.z).mul(sqrt(chance(2))), r.mul(c.z).mul(vec3(1, 0.4, 1)))).add(vec3(0, f.x.mul(lone(4)), 0)).toVar();
      // It left some time during this frame, when the boat was not yet here.
      const since = chance(0).add(along.mul(0.3)).mul(this.seconds);
      place.element(slot).assign(vec4(from.add(v.sub(vec3(b.x, 0, b.y)).mul(since)), b.w.mul(mix(0.6, 1, lone(5)))));
      speed.element(slot).assign(vec4(v, e.z.mul(mix(0.3, 1.4, lone(6).mul(lone(6)).mul(lone(6))))));
      kind.element(slot).assign(vec4(a.w.add(lone(7).mul(0.99)), b.w, e.w, f.y));
    })().compute(1).setName('Spray: new drops');

    this.move = Fn(() => {
      const i = instanceIndex, slot = select(i.lessThan(fine.live), fine.tail.add(i).mod(FINE), wide.tail.add(i.sub(fine.live)).mod(WIDE).add(FINE)).toVar();
      const p = place.element(slot).toVar();
      If(p.w.greaterThan(0), () => {
        const v = speed.element(slot).toVar(), k = kind.element(slot).toVar(), what = floor(k.x).toVar(), mist = what.equal(MIST).toVar(), sheet = what.equal(SHEET).toVar(), crumb = what.equal(CRUMB).toVar();
        // Fine drops soon go with the air, heavy ones do not feel it.
        const drag = exp(select(mist, 1.7, select(sheet, 1.5, select(crumb, 0.05, float(0.02).div(v.w.add(0.02)).add(0.25)))).mul(-STEP)).toVar(), fall = select(mist, 0.35, select(sheet, 7, 9.8)), grow = select(mist, 0.75, select(sheet, 0.9, 0));
        Loop(this.steps, () => {
          const q = p.xyz.mul(0.7).add(this.time), air = vec3(wind[0], 0.1, wind[1]).add(vec3(sin(q.z.add(q.y)), sin(q.x.mul(1.3)).mul(0.5), sin(q.x.sub(q.y))).mul(0.7)).mul(select(mist, 1, 0.4));
          v.xyz.assign(mix(air, v.xyz, drag).sub(vec3(0, fall.mul(STEP), 0))); p.assign(p.add(vec4(v.xyz.mul(STEP), -STEP))); v.w.addAssign(grow.mul(STEP));
        });
        // The water goes up and down under them: the same waves as those of the sea and of falling ice, see `swell` in the rules.
        If(k.z.greaterThanEqual(0), () => { k.w.assign(this.water(p.xz, k.z)); });
        // Mist lies on the water; all else is gone once it is back in it.
        If(mist, () => { p.y.assign(max(p.y, k.w.add(v.w.mul(0.3)))); }).ElseIf(p.y.lessThan(k.w), () => { p.w.assign(0); });
        place.element(slot).assign(p); speed.element(slot).assign(v); kind.element(slot).assign(k);
      });
    })().compute(1).setName('Spray: moves');

    // ---- What is seen ----
    const drawn = (broad: boolean) => {
      const { tail } = broad ? wide : fine, m = new NodeMaterial(); m.name = broad ? 'Spray: sheets and mist' : 'Spray: drops'; m.transparent = true; m.depthWrite = m.fog = false;
      // How much is seen, whether it is the first of its two kinds, chance, share of its time left. Colour in the sun. Place in the shadow map. Height of the water, and of the soft edge over it.
      const look = varyingProperty('vec4', 'vLook'), sunny = varyingProperty('vec3', 'vSunny'), shadow = varyingProperty('vec3', 'vShadow'), foot = varyingProperty('vec2', 'vFoot'), q = positionGeometry.xy.mul(2);
      m.positionNode = Fn(() => {
        const index = tail.add(instanceIndex).mod(broad ? WIDE : FINE).add(broad ? FINE : 0).toVar(), p = place.element(index).toVar(), v = speed.element(index).toVar(), k = kind.element(index).toVar(), what = floor(k.x).toVar();
        const at = p.xyz.add(v.xyz.mul(this.rest)).toVar(), way = at.sub(cameraPosition).toVar(), far = length(way).toVar(), ahead = way.div(far).toVar(), first = what.equal(broad ? SHEET : CRUMB).toVar();
        // Drawn out along its flight as the camera sees it, which moves too, as in a short exposure.
        const seenMove = v.xyz.sub(this.eyeMoves.mul(0.5)).toVar(), flight = seenMove.sub(ahead.mul(seenMove.dot(ahead))).toVar(), pace = length(flight).toVar(), on = select(pace.greaterThan(0.05), flight.div(max(pace, 0.001)), vec3(0.001, 1, 0)).toVar(), side = normalize(cross(ahead, on)).toVar();
        const point = far.mul(world.reveals?.(float(1)) ? 1.5 : 1.1).div((cameraProjectionMatrix as unknown as { element(n: number): Node<'vec4'> }).element(1).y.mul(viewportSize.y)), size = v.w.mul(0.5).toVar(), across = max(size, point).toVar(), left = p.w.div(k.y).clamp(0, 1).toVar();
        const long = broad ? select(first, across.mul(1.5).add(pace.mul(0.018)), across) : select(first, across, across.add(pace.mul(0.011)));
        // With one sample for each point it has to be a little wider, or it would come and go.
        // Thinner than a point it becomes fainter, not wider. A drop close by is clear water and no white grain, and what is right before the eye is left out.
        const much = broad ? select(first, smoothstep(0, 0.6, left).mul(0.6), smoothstep(0, 0.75, left).mul(smoothstep(0.8, 1, left).oneMinus()).mul(0.2)) : smoothstep(0, 0.3, left).mul(0.85);
        const seen = much.mul(size.div(across)).mul(smoothstep(broad ? 3 : 2, broad ? 9 : 6.5, far)).mul(broad ? 1 : select(first, 1, smoothstep(2, 9, across.div(point)).mul(0.65).oneMinus())).toVar();
        look.assign(vec4(seen, select(first, 1, 0), k.x.sub(what), left)); sunny.assign(world.lit(ahead)); shadow.assign(this.sunward.mul(vec4(at, 1)).xyz); foot.assign(vec2(k.w, across.mul(0.8).add(0.03)));
        return at.add(on.mul(q.x.mul(long)).add(side.mul(q.y.mul(across))).mul(select(p.w.greaterThan(0).and(seen.greaterThan(0.004)), 1, 0)));
      })();
      m.colorNode = Fn(() => {
        const open = shadow.x.greaterThan(0.002).and(shadow.x.lessThan(0.998)).and(shadow.y.greaterThan(0.002)).and(shadow.y.lessThan(this.high.sub(0.002))), sun = this.shadows ? select(open, this.shadows.sample(shadow.xy).compare(shadow.z.sub(0.00006)) as unknown as Float, 1) : float(1);
        const alpha = float(0).toVar(), thin = float(0).toVar();
        if (broad) {
          // Torn along the flight: holes open and grow until only strings are left. Mist has the same picture, soft and large.
          const sheet = look.y.greaterThan(0.5), n = texture(world.torn, vec2(q.x.mul(select(sheet, 0.06, 0.05)).add(look.z.mul(17)), q.y.mul(select(sheet, 0.2, 0.05)).add(look.z.mul(5.3)))).r.toVar(), r = q.dot(q).toVar(), edge = smoothstep(0.1, 1, r).oneMinus().toVar();
          const torn = n.add(edge.mul(0.45)).sub(mix(0.95, 0.62, look.w)).toVar();
          alpha.assign(select(sheet, smoothstep(0, 0.24, torn).mul(edge), edge.mul(edge).mul(smoothstep(0.2, 0.75, n).mul(0.8).add(0.2)))); thin.assign(select(sheet, smoothstep(0, 0.3, torn).oneMinus(), 0.6));
        } else {
          // A drop is a little thicker in front; a bit of ice has corners.
          const y = q.y.mul(q.x.mul(0.3).add(1.3)), turn = look.z.mul(6.3), x2 = q.x.mul(cos(turn)).sub(q.y.mul(sin(turn))).abs(), y2 = q.x.mul(sin(turn)).add(q.y.mul(cos(turn))).abs();
          const drop = smoothstep(0.15, 1, q.x.mul(q.x).add(y.mul(y))).oneMinus(), chip = smoothstep(0.62, 0.74, max(x2.add(y2.mul(0.45)), y2.mul(look.z.add(1)))).oneMinus();
          // Two faces of the bit of ice: one to the sky and one away from it.
          alpha.assign(select(look.y.greaterThan(0.5), chip, drop)); thin.assign(select(look.y.greaterThan(0.5), smoothstep(-0.1, 0.05, q.x.mul(sin(turn.mul(3))).add(q.y.mul(cos(turn.mul(3))))).sub(0.9), drop.oneMinus()));
        }
        // Mist gets thinner towards what stands in it, so a hull cuts no line in it.
        const behind = broad ? world.behind?.() : null; if (behind) alpha.mulAssign(smoothstep(0, foot.y.mul(1.2), behind.add(positionView.z)));
        // It comes out of the water without a line.
        const soft = smoothstep(0, foot.y, positionWorld.y.sub(foot.x)), light = vec3(...world.shade).add(sunny.mul(sun)).mul(thin.mul(0.35).add(look.z.mul(0.4)).add(0.65));
        const front = world.reveals?.(positionView.z.negate() as Float), much = alpha.mul(look.x).mul(soft); return vec4(world.shown(light as unknown as Vec3), front ? much.mul(front) : much);
      })();
      const g = new InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.instanceCount = 0; m.side = DoubleSide;
      const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.userData.mirrored = false; mesh.userData.moves = true; return mesh;
    };
    this.meshes = [drawn(true), drawn(false)];
    // Both programs are made now and not in the first turn of a race.
    renderer.compute([this.make, this.move]);
  }

  /** Another place is shown, with other shadows and other waves. */
  under(shadows: Shadows | null, sea?: Sea) {
    this.trains.forEach((t, n) => { const w = sea?.waves[n]; t.set(w?.a ?? 0, w?.kx ?? 0, w?.kz ?? 0, w?.w ?? 0); this.phases[n]!.x = w?.phase ?? 0; });
    if (this.shadows && shadows) { this.shadows.value = shadows.map; this.sunward.value.copy(shadows.matrix); this.high.value = shadows.high; }
  }

  add(j: Jet, count: number, level: number, open: number) {
    if (this.count === JETS) return;
    const broad = j.kind === SHEET || j.kind === MIST, at = this.count++ * ROWS, l = this.list; count = Math.min(count, broad ? 1024 : 8192);
    l[at]!.set(j.x, j.y, j.z, j.kind); l[at + 1]!.set(j.mx ?? 0, j.mz ?? 0, j.carry ?? 0, j.life); l[at + 2]!.set(j.ax ?? 0, j.az ?? 0, j.wide ?? 0, j.loose ?? 0);
    l[at + 3]!.set(j.ox ?? 0, j.oz ?? 0, j.up ?? 0, j.ring ?? 0); l[at + 4]!.set(this.born, 0, j.size, open); l[at + 5]!.set(j.tall ?? 0, level, (broad ? this.wide : this.fine).take(count, this.now + j.life + 0.1), j.apart ?? 0);
    this.born += count;
  }

  update(seconds: number, eye: Vector3) {
    // Smoothed, as the camera shakes; a jump to another place is no speed.
    if (seconds > 0) { const v = this.eyeMoves.value, to = this.eye.sub(eye).divideScalar(-seconds); if (to.length() > 70) v.set(0, 0, 0); else v.lerp(to, 1 - Math.exp(-12 * seconds)); this.eye.copy(eye); }
    this.now += seconds; this.due = Math.min(this.due + seconds, STEP * (MOST + 1)); const steps = Math.min(MOST, Math.floor(this.due / STEP + 1e-6)); this.due -= steps * STEP;
    this.fine.sweep(this.now); this.wide.sweep(this.now);
    this.seconds.value = Math.min(seconds, STEP * MOST); this.steps.value = steps; this.time.value = this.now % 1000; this.rest.value = Math.max(0, this.due); this.turn.value = (this.turn.value + 1) % 4096;
    const { born } = this, live = this.fine.live.value + this.wide.live.value;
    if (born) { this.jets.value = this.count; this.make.count = born; this.renderer.compute(this.make); }
    if (live && steps) { this.move.count = live; this.renderer.compute(this.move); }
    this.meshes[0]!.geometry.instanceCount = this.wide.live.value; this.meshes[1]!.geometry.instanceCount = this.fine.live.value; this.count = this.born = 0;
  }
  dispose() { this.make.dispose(); this.move.dispose(); for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); m.removeFromParent(); } }
}
