/**
 * Draws fewer points and builds the whole picture from several that follow each other (temporal anti-aliasing with upscaling). Each scene is drawn a part of a
 * point further on. Every point of the screen then looks up where it was a picture ago and adds what the new scene knows to what it kept. Native WebGPU only.
 *
 * It works on the finished colours, after the last pass: there nothing is brighter than white, so a glint cannot flicker, and glare and contact become steady too.
 * `temporal-history.ts` is for light before the film and refuses a history without a known surface, so it does not fit here.
 *
 * No material says how it moves. What stands still follows from the camera and the distance; what moves as one piece follows from its box (`Mover`). For all
 * else, such as powder or a bear that walks, only the colours around a point now keep out what is no longer there.
 */
import { type Box3, HalfFloatType, LinearFilter, Matrix4, NoBlending, type Object3D, type PerspectiveCamera, RenderTarget, Vector2, Vector3, WebGPUCoordinateSystem } from 'three';
import { NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { abs, clamp, dot, exp, exp2, float, floor, Fn, If, interleavedGradientNoise, ivec2, length, log2, max, min, mix, round, screenCoordinate, select, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { swappable } from '../gpu/three-internals.ts';
import { jitteredProjection, temporalJitter } from './temporal-sequence.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>; type Spot = Node<'ivec2'>;
export interface SteadySettings { /** Which part of the width and the height of the screen is drawn. Asked for each picture. */ share(): number }
/** Something that moves as one piece, such as a car. */
export interface Mover { object: Object3D; /** What belongs to it, as `object` sees it. Ground in there would be taken for a part of it. */ box: Box3 }

/** Things that move as one piece at the same time, at most. */ export const MOVERS = 2;
/** Places within a point, one after the other, before they repeat. */ export const PLACES = 24;
/** How much of a new picture counts where nothing moves. */ const FRESH = 0.085;
/** How much the last step brings back of what the mixing has softened. */ const SHARPER = 0.3;

/** Whether two cameras have so little to do with each other that the old picture says nothing about the new one. */
export function cutBetween(a: { at: Vector3; way: Vector3; wide: number }, b: { at: Vector3; way: Vector3; wide: number }) { return a.at.distanceTo(b.at) > 6 || a.way.dot(b.way) < 0.82 || Math.abs(a.wide / b.wide - 1) > 0.15; }

/** Brightness, and how much it goes to orange or blue and to green or purple; and back. */
const tones = (c: Vec3) => vec3(dot(c, vec3(0.25, 0.5, 0.25)), c.x.sub(c.z).mul(0.5), dot(c, vec3(-0.25, 0.5, -0.25))) as unknown as Vec3, colours = (t: Vec3) => { const k = t.x.sub(t.z).toVar(); return vec3(k.add(t.y), t.x.add(t.z), k.sub(t.y)).clamp(0, 1) as unknown as Vec3; };

export class Steady {
  /** Where this scene was drawn, in its own points. */ private readonly off = uniform(new Vector2());
  private readonly part = uniform(new Vector2(1, 1)); private readonly whole = uniform(new Vector2(1, 1));
  private readonly before = uniform(new Matrix4()); private readonly kept = uniform(0); private readonly turn = uniform(0);
  /** From the world into a box whose sides are 1 from its middle; and from the world to the screen as it was a picture ago, for what is in there. */
  private readonly movers = Array.from({ length: MOVERS }, () => ({ into: uniform(new Matrix4().makeScale(0, 0, 0).setPosition(9, 9, 9)), before: uniform(new Matrix4()) }));
  private readonly was = new WeakMap<Object3D, { place: Matrix4; picture: number }>();
  private readonly targets: [RenderTarget, RenderTarget]; private readonly mixing: QuadMesh; private readonly showing: QuadMesh; private readonly history; private readonly shown;
  private count = 0; private fresh = true; private readonly plain = new Matrix4(); private readonly plainBack = new Matrix4();
  private readonly seen = { at: new Vector3(), way: new Vector3(0, 0, -1), wide: 1 }; private readonly clip = new Matrix4();

  /** `away`: 1 / metres of a point of the scene. `place`: where a point of the scene lies as the camera sees it, from its place on it in points and that distance. `world`: from the camera to the world. */
  constructor(film: RenderTarget, away: (at: Spot) => Float, place: (at: Vec2, inverse: Float) => Vec3, world: Node<'mat4'>) {
    const made = (name: string) => { const t = new RenderTarget(8, 8, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }); t.texture.name = name; return t; };
    this.targets = [made('Steady 1'), made('Steady 2')]; this.history = texture(this.targets[0].texture); this.shown = texture(this.targets[1].texture);
    this.mixing = new QuadMesh(this.mix(film, away, place, world)); this.showing = new QuadMesh(this.show());
  }
  /** Hair is as thick as the samples of a point that it covers. With one sample it is there by chance, and the pictures together make it as thick as it was. */
  readonly thin = (of: Vec4, m: { alphaToCoverage: boolean }): Vec4 => (!m.alphaToCoverage ? of : (Fn(() => {
    const c = vec4(of).toVar(); (c.a as unknown as Float).lessThanEqual(interleavedGradientNoise(screenCoordinate.xy.add(this.turn.mul(5.588238)))).discard(); return c;
  })() as unknown as Vec4));

  /** Before the scene is drawn, in a picture of `w` by `h` points: moves the camera by a part of a point. */
  begin(camera: PerspectiveCamera, w: number, h: number) {
    // The renderer would do this at its first picture, and undo what is done here.
    if (camera.coordinateSystem !== WebGPUCoordinateSystem) { camera.coordinateSystem = WebGPUCoordinateSystem; camera.updateProjectionMatrix(); }
    const by = temporalJitter(this.count, PLACES); this.plain.copy(camera.projectionMatrix); this.plainBack.copy(camera.projectionMatrixInverse);
    camera.projectionMatrix.copy(jitteredProjection(this.plain, by, w, h)); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); this.off.value.set(-by[0], by[1]); this.part.value.set(w, h); this.turn.value = this.count % 32;
  }
  /** The camera as it was. */
  end(camera: PerspectiveCamera) { camera.projectionMatrix.copy(this.plain); camera.projectionMatrixInverse.copy(this.plainBack); }

  /** Mixes the finished picture of this scene with the ones before it and shows that on the screen, `w` by `h` points. */
  finish(renderer: WebGPURenderer, camera: PerspectiveCamera, w: number, h: number, moving: readonly Mover[]) {
    if (moving.length > MOVERS) throw new Error(`At most ${MOVERS} things can move as one piece.`);
    for (const t of this.targets) if (t.width !== w || t.height !== h) { t.setSize(w, h); this.fresh = true; }
    this.whole.value.set(w, h); const at = new Vector3().setFromMatrixPosition(camera.matrixWorld), way = new Vector3(0, 0, -1).transformDirection(camera.matrixWorld), now = { at, way, wide: this.plain.elements[5]! };
    this.kept.value = this.fresh || cutBetween(this.seen, now) ? 0 : 1; this.before.value.copy(this.clip); this.count++;
    const objects = new Set(moving.map((m) => m.object)), places = new Map([...objects].map((o) => { const l = this.was.get(o); return [o, l && l.picture === this.count - 1 ? l.place : null]; }));
    this.movers.forEach((m, n) => {
      const it = moving[n]; if (!it) { m.into.value.makeScale(0, 0, 0).setPosition(9, 9, 9); return; }
      const { object, box } = it, back = object.matrixWorld.clone().invert(), last = places.get(object), half = box.getSize(new Vector3()).multiplyScalar(0.5), middle = box.getCenter(new Vector3());
      m.into.value.makeScale(1 / half.x, 1 / half.y, 1 / half.z).multiply(new Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z)).multiply(back);
      // One that was not there a picture ago is taken to have stood still.
      m.before.value.copy(this.clip); if (last) m.before.value.multiply(last).multiply(back);
    });
    for (const o of objects) this.was.set(o, { place: o.matrixWorld.clone(), picture: this.count });
    const [from, to] = this.targets; this.targets.reverse(); swappable(this.history).value = from.texture; swappable(this.shown).value = to.texture;
    renderer.setRenderTarget(to); this.mixing.render(renderer); renderer.setRenderTarget(null); this.showing.render(renderer);
    this.clip.multiplyMatrices(this.plain, camera.matrixWorldInverse); Object.assign(this.seen, now); this.fresh = false;
  }
  dispose() { for (const t of this.targets) t.dispose(); (this.mixing.material as NodeMaterial).dispose(); (this.showing.material as NodeMaterial).dispose(); }

  private material(name: string, work: () => Node) { const m = new NodeMaterial(); m.name = name; m.blending = NoBlending; m.depthTest = m.depthWrite = m.fog = false; m.fragmentNode = Fn(work)() as unknown as Vec4; return m; }
  private mix(film: RenderTarget, away: (at: Spot) => Float, place: (at: Vec2, inverse: Float) => Vec3, world: Node<'mat4'>) {
    return this.material('Steady: mix', () => {
      const uv = screenCoordinate.xy.div(this.whole).toVar() as unknown as Vec2, here = uv.mul(this.part).toVar(), last = ivec2(this.part).sub(1).toVar(), scale = this.whole.div(this.part).min(1.99).toVar();
      /** The point of the scene whose look was nearest to this place. */ const near = ivec2(here.sub(0.5).sub(this.off).round()).toVar();
      const sum = vec3(0).toVar(), all = float(0).toVar(), mean = vec3(0).toVar(), square = vec3(0).toVar(), low = vec3(1).toVar(), high = vec3(0).toVar(), close = float(-1).toVar(), which = vec2(0).toVar(), quick = float(0).toVar(), soft = vec3(0).toVar(), softly = float(0).toVar();
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        const tap = clamp(near.add(ivec2(x, y)) as never, ivec2(0) as never, last as never).toVar() as unknown as Spot, c = (texture(film.texture).load(tap) as unknown as Vec4).toVar(), rgb = c.rgb as unknown as Vec3;
        // Lanczos with two lobes, as in FSR 2, as wide as a point of the screen is in the scene.
        const e = here.sub(vec2(near.add(ivec2(x, y))).add(0.5).add(this.off)).toVar(), d = e.mul(scale), q = min(dot(d, d), 4).toVar(), taper = q.mul(0.25).oneMinus(), w = q.oneMinus().mul(taper.mul(taper).mul(taper)).toVar();
        sum.addAssign(rgb.mul(w)); all.addAssign(w); const t = tones(rgb).toVar(); mean.addAssign(t); square.addAssign(t.mul(t)); low.assign(min(low, rgb)); high.assign(max(high, rgb)); quick.assign(max(quick, c.a.mul(x || y ? 0.5 : 1)));
        // The same without any sharpness, for what has nothing to be mixed with: there the points of the scene would show as a grid.
        const v = exp(dot(e, e).mul(-2.3)).toVar(); soft.addAssign(rgb.mul(v)); softly.addAssign(v);
        // What stands nearest says how this place moves, or edges would trail behind what they belong to.
        const k = away(tap).toVar(); If(k.greaterThan(close), () => { close.assign(k); which.assign(vec2(tap).add(0.5).add(this.off)); });
      }
      const even = soft.div(softly).toVar(), now = select(all.greaterThan(0.1), clamp(sum.div(max(all, 0.1)), low, high), even).toVar() as unknown as Vec3; mean.divAssign(9);
      const there = world.mul(vec4(place(which as unknown as Vec2, max(close, 1e-5) as unknown as Float), 1)).toVar(), old = this.before.mul(there).toVar();
      const still = old.toVar(), moved = float(0).toVar(), parted = float(0).toVar(); for (const m of this.movers) { const p = abs(m.into.mul(there).xyz).toVar(), then = m.before.mul(there).toVar(); parted.assign(max(parted, length(then.xy.div(max(then.w, 1e-4)).sub(still.xy.div(max(still.w, 1e-4))).mul(this.whole).mul(0.5)))); If(max(p.x, max(p.y, p.z)).lessThan(1), () => { old.assign(then); moved.assign(1); }); }
      /** Where on the screen something that is at `clip` now was in the last picture. */ const since = (clip: Vec4) => uv.sub(which.div(this.part)).add(clip.xy.div(max(clip.w, 1e-4)).mul(vec2(0.5, -0.5)).add(0.5)) as unknown as Vec2;
      const from = since(old as unknown as Vec4).toVar() as unknown as Vec2, own = floor(clamp(log2(max(close, 1e-5)).add(11).mul(5.5), 0, 63)).toVar(), kept = this.history.load(ivec2(from.mul(this.whole))).a.toVar(), stays = float(0).toVar();
      // Something nearer was here. Through the gaps of a fence that is so in every other picture, and then this place still belongs to the fence, which moves otherwise than the
      // ground behind it. It does if, going by the distance of the nearer thing, this place was on that thing too. Beside a tree that passes it was not: the tree has gone.
      const level = kept.div(32).floor().toVar(); If(moved.lessThan(0.5).and(kept.greaterThanEqual(0)), () => {
        const then = this.before.mul(world.mul(vec4(place(which as unknown as Vec2, exp2(level.add(0.5).div(5.5).sub(11)) as unknown as Float), 1))).toVar(), there = since(then as unknown as Vec4).toVar() as unknown as Vec2, apart = length(there.sub(from).mul(this.whole)).toVar();
        // What lies a little behind the fence and moves as it does is as good as the same.
        stays.assign(select(level.equal(own).or(apart.lessThan(1.5)), 1, 0));
        If(level.greaterThan(own).and(apart.lessThan(3)), () => {
          const its = this.history.load(ivec2(there.mul(this.whole))).a.toVar(), same = its.div(32).floor().toVar();
          // Only while the brightness still changes here, so that a bear that has walked away is forgotten. And not where the two move far apart: that is close by, where bars
          // are wide enough, and the distance is not kept exactly enough to find the place.
          // And only with the nearer thing on both sides, as in a fence: a place beside a pole is not a gap, and would make its edge rough.
          const beside = (x: number) => abs(this.history.load(ivec2(there.mul(this.whole)).add(ivec2(x, 0)) as unknown as Spot).a.div(32).floor().sub(level)).lessThan(1.5);
          If(its.greaterThanEqual(0).and(beside(-5)).and(beside(5)).and(abs(same.sub(level)).lessThan(1.5)).and(abs(its.sub(same.mul(32)).div(31).sub(mean.x)).greaterThan(0.04)), () => { from.assign(there); old.assign(then); kept.assign(its); own.assign(same); stays.assign(1); });
        });
      });
      const step = length(from.sub(uv).mul(this.whole)).toVar() as unknown as Float;
      const known = this.kept.greaterThan(0.5).and(old.w.greaterThan(0)).and(from.x.greaterThan(0)).and(from.y.greaterThan(0)).and(from.x.lessThan(1)).and(from.y.lessThan(1)), out = vec3(even).toVar(), before = float(mean.x).toVar();
      If(known, () => {
        // Brightness and colour apart: in front of a fence of black and white bars anything is bright enough, but nothing is red.
        const was = tones(this.sharp(from)).toVar(), wide = sqrt(max(square.div(9).sub(mean.mul(mean)), 0)).mul(mix(1.25, 1, smoothstep(0, 12, step))).toVar();
        // Colours that are nowhere around here now belong to something that has gone. Pulled to the middle, and not cut off for each colour, so no hue appears.
        // Bars about as wide as a point of the scene are all bar in one picture and all gap in the next. Around here looks even then, and holding the past to that
        // shows broad bands. So the past may also be as bright as around here was in the last few pictures, and as far beyond that again, since a mean of a few lies between bar and gap. That is soon forgotten, and does not count where what stood
        // here has gone elsewhere since.
        const lately = select(stays.greaterThan(0.5), kept.sub(kept.div(32).floor().mul(32)).div(31), mean.x).toVar(), other = lately.sub(mean.x).toVar();
        // Only where it looks even around here. At the edge of a pole or a twig bright and dark are both in sight, and more room would only make it rough.
        const spread = wide.x.div(abs(other).add(1e-3)); other.mulAssign(smoothstep(1, 2, spread).oneMinus());
        before.assign(mix(lately, mean.x, 0.35));
        const middle = mean.add(vec3(other, 0, 0)).toVar(); wide.addAssign(vec3(abs(other), abs(other).mul(vec2(0.25))));
        const gap = was.sub(middle).toVar();
        const much = abs(gap).div(max(wide, 1 / 512)).toVar(), far = max(much.x, max(much.y, much.z)).toVar(), fit = colours(middle.add(gap.div(max(far, 1))) as unknown as Vec3);
        // Where a moving thing was and is no longer, all that is kept is of that thing (not while it stands still: its edge only trembles with the looks). The same where the kept picture is of something quite different, as in a turning wheel.
        const left = select(kept.equal(-1), 1, 0).mul(moved.oneMinus()).mul(smoothstep(0.25, 1.5, parted)), lost = max(left.mul(0.9), smoothstep(1.5, 5, far).mul(0.3));
        // A place that the nearest look just misses learns less from this scene. Snow in the air has no history of its own. Nor has what is lost; both get the soft picture of now, or its points would show as blocks.
        // While a place moves, old pictures are read between their points again and again; bars of a fence then run together, unless more comes from now.
        const sure = clamp(all, 0.1, 1), passing = max(quick.mul(1.7).min(0.9), lost).toVar(), share = max(sure.mul(FRESH).mul(smoothstep(0, 3, step).mul(2).add(1)), passing);
        out.assign(mix(fit, mix(now, even, smoothstep(0.02, 0.2, passing)), share));
      });
      // Below nothing: -1 is part of a moving thing, -2 had snow in the air before it, which must not be taken for the brightness of what is behind. Otherwise how far away this place is (64 steps, 5.5 for twice as far) and how bright it was around here in the last few pictures (32 steps): together whole numbers that a half float holds exactly.
      return vec4(out, select(moved.greaterThan(0.5), -1, select(quick.greaterThan(0.03), -2, own.mul(32).add(round(clamp(before, 0, 1).mul(31))))));
    });
  }
  /** The kept picture between its points, without getting softer each time (Catmull-Rom in five looks). */
  private sharp(at: Vec2) {
    const size = this.whole, p = at.mul(size).toVar(), c = p.sub(0.5).floor().add(0.5).toVar(), f = p.sub(c).toVar(), g = f.mul(f).toVar(), h = g.mul(f).toVar();
    const w0 = g.sub(h.add(f).mul(0.5)).toVar(), w1 = h.mul(1.5).sub(g.mul(2.5)).add(1).toVar(), w3 = h.sub(g).mul(0.5).toVar(), w2 = w0.add(w1).add(w3).oneMinus().toVar(), w12 = w1.add(w2).toVar(), a = c.sub(1).div(size).toVar(), b = c.add(w2.div(w12)).div(size).toVar(), e = c.add(2).div(size).toVar();
    const tap = (x: Node, y: Node, w: Node) => this.history.sample(vec2(x as Float, y as Float)).level(float(0)).rgb.mul(w as Float), v = [w12.x.mul(w0.y), w0.x.mul(w12.y), w12.x.mul(w12.y), w3.x.mul(w12.y), w12.x.mul(w3.y)].map((x) => x.toVar());
    const sum = tap(b.x, a.y, v[0]!).add(tap(a.x, b.y, v[1]!)).add(tap(b.x, b.y, v[2]!)).add(tap(e.x, b.y, v[3]!)).add(tap(b.x, e.y, v[4]!));
    return clamp(sum.div(v.reduce((x, y) => x.add(y) as never)), 0, 1) as unknown as Vec3;
  }
  /** A little sharper, but never beyond what stands around a point, and without steps in an even sky. */
  private show() {
    return this.material('Steady: show', () => {
      const at = ivec2(screenCoordinate.xy).toVar(), last = ivec2(this.whole).sub(1), read = (x: number, y: number) => (this.shown.load(clamp(at.add(ivec2(x, y)) as never, ivec2(0) as never, last as never) as never).rgb as unknown as Vec3).toVar();
      const c = read(0, 0), around = [read(0, 1), read(0, -1), read(1, 0), read(-1, 0)] as const, lo = around.reduce((a, b) => min(a, b) as never, c as never) as unknown as Vec3, hi = around.reduce((a, b) => max(a, b) as never, c as never) as unknown as Vec3;
      const mean = around[0].add(around[1]).add(around[2]).add(around[3]).mul(0.25), out = clamp(c.add(c.sub(mean).mul(SHARPER * 2)), lo, hi);
      return vec4(out.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255)), 1);
    });
  }
}
