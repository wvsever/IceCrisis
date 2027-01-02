import { BackSide, DepthTexture, DoubleSide, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, RenderTarget, RGFormat, UnsignedByteType, UnsignedIntType, Vector2, Vector3, type Material, type PerspectiveCamera, type Scene, type Texture } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { LAMPS, lightGrain, shadowsAt, SHARE, sunReaches } from './light-shade';
import { without } from './light-cull';
import { inDepth, jointOf, plainSolid, SOLID } from './light-joint';
import { Step } from './light-screen';
import { AIR } from './light-smoke';
import { Picture } from '../../../../arctic-engine/picture/picture.ts';
import { skyHash2D } from '../../../../arctic-engine/tsl/value-noise.ts';
import { abs, acesFilmicToneMapping, acos, atan, clamp, cos, cross, dot, exp, float, floor, fract, If, int, ivec2, length, log, Loop, max, min, mix, normalize, normalView, pow, screenCoordinate, frontFacing, select, sign, sin, smoothstep, sqrt, sRGBTransferOETF, uniform, vec2, vec3, vec4, property, type N } from './tsl';

/** One broken point (not a number, or endless) would otherwise spread over the picture through every blur. */
const sane = (c: N): N => { const one = (v: N) => select(v.greaterThanEqual(0).and(v.lessThan(6e4)), min(v, 60), 0); return vec3(one(c.r), one(c.g), one(c.b)); };
const BRIGHT = vec3(0.299, 0.587, 0.114);

/** What the air is like around her: how much of the light it catches. */
export interface Haze { dust: number; sun: Vector3; /** How far the eye opens in the dark. */ most: number }

/** Light that the cold air catches along a look `d`, up to what stands after `wall` metres: the sun where its shadow leaves a way through, and the glow around lamps. */
const inAir = (eyeAt: N, d: N, wall: N, jump: N, { sunTone, dust, clock }: Record<'sunTone' | 'dust' | 'clock', N>): N => {
  const l = min(wall, 46).toVar(), sum = float(0).toVar(), COUNT = 28;
  If(dust.greaterThan(0).and(SHARE.sunIn.greaterThan(0.5)), () => { Loop(COUNT, ({ i }: N) => {
    const t = float(i).add(jump).div(COUNT).toVar(), w = t.mul(2 / COUNT), p = eyeAt.add(d.mul(t.mul(t)).mul(l)).toVar();
    const drift = sin(p.x.mul(0.9).add(clock.mul(0.21)).add(sin(p.z.mul(0.7).sub(clock.mul(0.13))).mul(1.6))).mul(sin(p.y.mul(0.8).sub(clock.mul(0.17)).add(p.z.mul(0.5)))).mul(0.25).add(0.75); sum.addAssign(sunReaches(p, 0.0002).mul(w).mul(drift));
  }); });
  const c = dot(d, SHARE.toSun), phase = pow(c.mul(0.5).add(0.5), 4).mul(0.65 * 1.6).add(0.35), color = sunTone.mul(sum).mul(l).mul(dust).mul(phase).toVar(), far = min(wall, 60).toVar();
  Loop(LAMPS, ({ i }: N) => {
    const o = AIR.lampAt.element(i).xyz.sub(eyeAt).toVar(), b = dot(o, d).toVar(), h = sqrt(max(dot(o, o).sub(b.mul(b)), 0.02).add(0.05)).toVar();
    If(h.lessThanEqual(9), () => { color.addAssign(AIR.lampTone.element(i).xyz.mul(atan(far.sub(b).div(h)).sub(atan(b.negate().div(h)))).div(h).mul(0.0016).mul(smoothstep(3, 9, h).oneMinus())); });
  });
  return color;
};
/** The film: darker towards the corners, the curve of ACES, a little more contrast and grain. `l` is how bright it is. */
const onFilm = (light: N, uv: N, clock: N): { shown: N; l: N } => {
  const c = light.toVar();
  const q = uv.sub(0.5); c.mulAssign(dot(q, q).mul(0.34).oneMinus());
  c.assign(acesFilmicToneMapping(c, float(1)));
  c.assign(mix(c, c.mul(c).mul(float(3).sub(c.mul(2))), 0.16)); // A little more contrast in the middle, as film has.
  c.assign(sRGBTransferOETF(c));
  const hash = skyHash2D as unknown as (p: N) => N, px = floor(screenCoordinate.xy).add(0.5).toVar();
  const l = dot(c, BRIGHT).toVar(), g = hash(px.add(fract(clock.mul(7.13)).mul(611))).add(hash(px.yx.add(fract(clock.mul(3.71)).mul(317)))).sub(1);
  return { shown: c.add(g.mul(mix(0.017, 0.007, l))), l };
};

/** The point of the picture that stands for four of them at half its size: now the first, now the last, so that what is a point wide is not missed. */
const standsAt = (h: N, size: N): N => clamp(h.mul(2).add(ivec2(h.x.add(h.y).bitAnd(int(1)))), ivec2(0), ivec2(size).sub(1));

/** Draws one picture: how open everything is, the scene, light in the air, glow, the eye getting used to the dark, and the film. */
export class Pipeline {
  private readonly half = { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter } as const;
  private readonly solid = new RenderTarget(4, 4, { depthTexture: new DepthTexture(4, 4, UnsignedIntType), minFilter: NearestFilter, magFilter: NearestFilter });
  /** How open everything is, and the shadows, at half the width and height. G of the first: how far away the point is that stands for its four. */
  private readonly ao = [0, 1].map(() => new RenderTarget(4, 4, { ...this.half, format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter }));
  private readonly shade = new RenderTarget(4, 4, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
  /** Both for every point of the picture. */
  private readonly whole = (() => { const t = new RenderTarget(4, 4, { ...this.half, count: 2, minFilter: NearestFilter, magFilter: NearestFilter }); t.textures[0]!.format = RGFormat; t.textures[1]!.type = UnsignedByteType; return t; })();
  private readonly few = uniform(new Vector2(1, 1));
  private readonly picture: RenderTarget;
  private readonly eye = [0, 1].map(() => new RenderTarget(1, 1, { ...this.half, minFilter: NearestFilter, magFilter: NearestFilter }));
  private readonly film = new RenderTarget(4, 4, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  private readonly flat = Object.assign(new NodeMaterial(), { side: DoubleSide, fog: false, lights: false, fragmentNode: vec4(normalView.mul(0.5).add(0.5), select(frontFacing, 1, 0)) });
  private seen = 0; private turn = 0; private used = false; private count = 0;
  haze: Haze = { dust: 0.004, sun: new Vector3(), most: 1.62 };

  private readonly openness = new Step({ depth: this.solid.depthTexture, normals: this.solid.texture, size: SHARE.size, few: this.few, lens: new Vector2(), near: 0.1, far: 900 }, ({ depth, normals, size, few, lens, near, far }, place) => {
    const uv = vec2(standsAt(ivec2(place.mul(few)), size)).add(0.5).div(size).toVar(), px = (p: N) => ivec2(clamp(p, 0, 0.99999).mul(size)), away = (p: N) => near.mul(far).div(far.sub(depth.load(px(p)).mul(far.sub(near))));
    const at = (p: N) => { const z = away(p).toVar(); return vec3(p.mul(2).sub(1).mul(vec2(1, -1)).mul(lens).mul(z), z.negate()); };
    const z = away(uv).toVar(), out = vec4(1, min(z, 900), 0, 1).toVar(), R = 1.5;
    If(z.lessThanEqual(300), () => {
      const P = at(uv).mul(0.9985).toVar(), V = normalize(P.negate()).toVar(), n0 = normalize(normals.load(px(uv)).xyz.mul(2).sub(1)).toVar();
      const reach = min(float(R).div(z.mul(lens.y)).mul(0.5).mul(size.y), size.y.mul(0.22)).toVar(), turn = lightGrain(screenCoordinate.xy).toVar(), jump = lightGrain(screenCoordinate.yx.add(17)).toVar(), open = float(0).toVar();
      Loop(3, ({ i }: N) => {
        const a = float(i).add(turn).mul(1.0471976), way = vec2(cos(a), sin(a)).toVar(), D = vec3(way, 0).toVar(), side = normalize(cross(D.sub(V.mul(dot(D, V))), V)).toVar(), flat = n0.sub(side.mul(dot(n0, side))).toVar(), l = length(flat).toVar();
        const cn = clamp(dot(flat, V).div(max(l, 1e-4)), -1, 1).toVar(), n = sign(dot(D.sub(V.mul(dot(D, V))), flat)).mul(acos(cn)).toVar(), low0 = cos(n.add(1.5707963)).toVar(), low1 = cos(n.sub(1.5707963)).toVar(), h0 = low0.toVar(), h1 = low1.toVar();
        Loop({ start: int(0), end: int(7), type: 'int', name: 'k' }, ({ k }: N) => {
          // The picture counts down, the space of the camera up.
          const t = float(k).add(jump).div(7).toVar(), o = way.mul(vec2(1, -1)).mul(t.mul(t).mul(reach).add(1.4)).div(size).toVar(), a0 = at(uv.add(o)).sub(P).toVar(), a1 = at(uv.sub(o)).sub(P).toVar(), d0 = length(a0).toVar(), d1 = length(a1).toVar();
          h0.assign(max(h0, mix(low0, dot(a0.div(d0), V), smoothstep(R * 0.35, R, d0).oneMinus()))); h1.assign(max(h1, mix(low1, dot(a1.div(d1), V), smoothstep(R * 0.35, R, d1).oneMinus())));
        });
        const b0 = n.add(max(acos(clamp(h1, -1, 1)).negate().sub(n), -1.5707963)).toVar(), b1 = n.add(min(acos(clamp(h0, -1, 1)).sub(n), 1.5707963)).toVar(), part = (b: N) => cn.add(b.mul(2).mul(sin(n))).sub(cos(b.mul(2).sub(n)));
        open.addAssign(l.mul(0.25).mul(part(b0).add(part(b1))));
      });
      out.r.assign(mix(pow(clamp(open.div(3), 0.03, 1), 1.35), 1, smoothstep(60, 160, z))); out.g.assign(z);
    });
    return out;
  });
  /** The shadows on everything solid, once for the whole picture. Worked out by each material they made its program so large that a graphics card could not run it at full speed. */
  private readonly shadows = new Step({ depth: this.solid.depthTexture, normals: this.solid.texture, size: SHARE.size, few: this.few, lens: new Vector2(), near: 0.1, far: 900, world: new Matrix4() }, ({ depth, normals, size, few, lens, near, far, world }, place) => {
    const px = standsAt(ivec2(place.mul(few)), size).toVar(), uv = vec2(px).add(0.5).div(size), d = depth.load(px).toVar(), z = near.mul(far).div(far.sub(d.mul(far.sub(near)))).toVar(), all = vec4(1).toVar();
    If(d.lessThan(1), () => { const at = world.mul(vec4(uv.mul(2).sub(1).mul(vec2(1, -1)).mul(lens).mul(z), z.negate(), 1)).xyz.toVar(), out = normalize(world.mul(vec4(normals.load(px).xyz.mul(2).sub(1), 0)).xyz).toVar(); all.assign(vec4(shadowsAt(at, out), 1)); });
    return all;
  });
  /** Brings both up to the whole picture: from the four points around each, as far as they lie in the same plane and face the same way. */
  private readonly raise = new Step({ depth: this.solid.depthTexture, normals: this.solid.texture, ao: this.ao[0]!.texture, shade: this.shade.texture, size: SHARE.size, few: this.few, lens: new Vector2(), near: 0.1, far: 900 }, ({ depth, normals, ao, shade, size, few, lens, near, far }, uv) => {
    const px = ivec2(clamp(uv, 0, 0.99999).mul(size)).toVar(), d = depth.load(px).toVar(), open = vec4(1, 900, 0, 1).toVar(), lit = property('vec4', 'stepPicture1'); lit.assign(vec4(1));
    If(d.lessThan(1), () => {
      const z = near.mul(far).div(far.sub(d.mul(far.sub(near)))).toVar(), way = (p: N) => vec3(vec2(p).add(0.5).div(size).mul(2).sub(1).mul(vec2(1, -1)).mul(lens), -1), P = way(px).mul(z).toVar(), n = normals.load(px).xyz.mul(2).sub(1).toVar();
      const from = ivec2(floor(vec2(px).add(0.5).mul(0.5).sub(0.5))).toVar(), slack = z.mul(0.004).add(0.02).toVar(), wide = z.mul(lens.y).mul(2).div(size.y).toVar(), last = ivec2(few).sub(1).toVar(), all = float(0).toVar(), a = float(0).toVar(); lit.assign(vec4(0)); // Summed up in the property itself: three.js leaves out a variable that only ends up there.
      Loop(4, ({ i }: N) => {
        const h = clamp(from.add(ivec2(i.bitAnd(int(1)), i.shiftRight(int(1)))), ivec2(0), last).toVar(), at = standsAt(h, size).toVar(), s = ao.load(h).rg.toVar(), to = way(at).mul(s.g).sub(P).toVar();
        // How near it lies in the world, in points of the picture: on ice seen from low down the next row is metres away. Where none of the four fits, the nearest ones count, a little.
        const fits = max(0, abs(dot(n, to)).div(slack).oneMinus()).mul(clamp(dot(n, normals.load(at).xyz.mul(2).sub(1)).sub(0.6).mul(2.5), 0, 1)).add(0.002), q = dot(to, to).div(wide.mul(wide)).toVar(), w = fits.div(q.add(0.5)).toVar(), even = fits.div(q.add(5)).toVar();
        all.addAssign(w); a.addAssign(s.r.mul(w)); lit.addAssign(vec4(shade.load(h).rgb, 1).mul(even));
      });
      open.assign(vec4(a.div(all), min(z, 900), 0, 1)); lit.divAssign(lit.a);
    });
    return open;
  }, ['stepPicture1']);
  /**
   * The depth of everything solid, put under the picture before it is drawn: light is dear, and is then worked out only for what can be seen. The furthest of the points around, and a little more, so that nothing that is seen is ever left out:
   * the picture has finer shapes than this depth, and smoothed edges. What is seen from behind (A is 0) may not be drawn at all.
   */
  private readonly first = new Step({ depth: this.solid.depthTexture, normals: this.solid.texture, size: SHARE.size, near: 0.1, far: 900 }, () => vec4(0, 0, 0, 1), [], ({ depth, normals, size, near, far }, uv) => {
    const px = ivec2(clamp(uv, 0, 0.99999).mul(size)).toVar(), last = ivec2(size).sub(1).toVar(), d = float(0).toVar();
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const q = clamp(px.add(ivec2(x, y)), ivec2(0), last).toVar(); d.assign(max(d, select(normals.load(q).a.lessThan(0.5), 1, depth.load(q)))); }
    const z = near.mul(far).div(far.sub(d.mul(far.sub(near)))).mul(1.005).add(0.02).toVar(); return select(d.greaterThanEqual(1), 1, min(1, far.mul(z.sub(near)).div(z.mul(far.sub(near)))));
  });
  /** Smooths without crossing the edges of things. */
  private readonly smooth = [0, 1].map((n) => new Step({ from: this.ao[n]!.texture, way: new Vector2() }, ({ from, way }, uv) => {
    const c = from.sample(uv).level(0).toVar(), all = float(1).toVar(), sum = c.r.toVar();
    for (let n = -3; n <= 3; n++) { if (!n) continue; const s = from.sample(uv.add(way.mul(n))).level(0).rg.toVar(), w = max(0, abs(s.g.sub(c.g)).div(c.g.mul(0.02).add(0.03)).oneMinus()).mul(Math.exp(-n * n * 0.2)).toVar(); sum.addAssign(s.r.mul(w)); all.addAssign(w); }
    return vec4(sum.div(all), c.g, 0, 1);
  }));
  /** The eye: how bright the picture is, mostly in its middle, and slowly used to it. */
  private readonly meter = new Step({ from: null, before: null, quick: 1 }, ({ from, before, quick }) => {
    const sum = float(0).toVar(), all = float(0).toVar();
    Loop(192, ({ i }: N) => { const p = vec2(float(i.mod(int(16))), float(i.div(int(16)))).add(0.5).div(vec2(16, 12)).toVar(), q = p.sub(vec2(0.5, 0.58)).mul(vec2(1.3, 1.5)).toVar(), w = exp(dot(q, q).mul(-3)).toVar(); sum.addAssign(w.mul(log(clamp(dot(from.sample(p).level(0).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004, 4)))); all.addAssign(w); });
    return vec4(mix(before.load(ivec2(0, 0)).r, sum.div(all), quick), 0, 0, 1);
  });
  private readonly develop = new Step({ from: null, eye: null, base: 1, most: 1.62, clock: 0 }, ({ from, eye, base, most, clock }, uv) => {
    const c = sane(from.sample(uv).level(0).rgb).toVar();
    // Half way to what the eye would do: dark rooms stay dark, open snow stays bright.
    const seen = exp(eye.load(ivec2(0, 0)).r); c.mulAssign(base.mul(clamp(pow(float(0.72).div(seen), 0.4), 1, most)));
    const { shown, l } = onFilm(c, uv, clock); return vec4(shown, l);
  });
  /** Smooths the stairs that are left on bright edges, along the edge. */
  private readonly edges = new Step({ from: this.film.texture, size: SHARE.size }, ({ from, size }, uv) => {
    const e = vec2(1).div(size).toVar(), l = (x: number, y: number) => from.sample(uv.add(e.mul(vec2(x, y)))).level(0).a.toVar(), c = from.sample(uv).level(0).toVar(), m = c.a, n = l(0, 1), s = l(0, -1), w = l(-1, 0), o = l(1, 0), hi = max(m, max(max(n, s), max(w, o))).toVar(), lo = min(m, min(min(n, s), min(w, o))).toVar(), out = c.rgb.toVar();
    If(hi.sub(lo).greaterThanEqual(max(0.05, hi.mul(0.13))), () => {
      const nw = l(-1, 1), ne = l(1, 1), sw = l(-1, -1), se = l(1, -1), d = vec2(nw.add(ne).sub(sw.add(se)), nw.add(sw).sub(ne.add(se))).toVar(), cut = max(nw.add(ne).add(sw).add(se).mul(0.03), 1 / 128), k = float(1).div(min(abs(d.x), abs(d.y)).add(cut)); d.assign(clamp(d.mul(k), vec2(-8), vec2(8)).mul(e));
      const at = (t: number) => from.sample(uv.add(d.mul(t))).level(0).rgb, a = at(1 / 3 - 0.5).add(at(2 / 3 - 0.5)).mul(0.5).toVar(), b = a.mul(0.5).add(at(-0.5).add(at(0.5)).mul(0.25)).toVar(), lb = dot(b, BRIGHT);
      out.assign(select(lb.lessThan(lo).or(lb.greaterThan(hi)), a, b));
    });
    return vec4(out, 1);
  });

  /** The last pass of the engine, on WebGPU. WebGL 2 and low graphics only have the eye, the film and the edges here: no light in the air and no glow. */
  private shared: Picture | null = null;
  private readonly tones = { sunTone: uniform(new Vector3()), dust: uniform(0), clock: uniform(0), most: uniform(1.62), base: uniform(1) };
  /** `quick`: gets used to the light at once, for single pictures in tests. */
  constructor(private readonly renderer: WebGPURenderer, private readonly scene: Scene, private readonly camera: PerspectiveCamera, private low: boolean, private readonly quick: boolean) {
    this.picture = new RenderTarget(4, 4, { type: HalfFloatType, samples: low ? 0 : 4 }); this.set(low);
  }
  /** Low graphics: only the picture itself, the eye and the film. */
  set(low: boolean) { this.low = low; SHARE.lite.value = low ? 1 : 0; if (this.picture.samples !== (low ? 0 : 4)) { this.picture.samples = low ? 0 : 4; this.picture.dispose(); }
    const shares = !low && (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true; if (shares === !!this.shared) return;
    if (!shares) { this.shared!.dispose(); this.shared = null; return; }
    const { tones } = this, air = (eye: N, way: N, wall: N, shift: N): N => sane(inAir(eye, way, wall, shift, tones));
    this.shared = new Picture(this.renderer, { light: 'linear', shine: air as never, eye: { usual: 0.72, most: tones.most, quick: 1.1 }, look: { dazzles: 0, washes: 0.05 }, film: ((c: N, at: N) => onFilm(c.mul(tones.base), at, tones.clock).shown) as never, edges: true });
  }
  resize(w: number, h: number) {
    SHARE.size.value.set(w, h); for (const t of [this.solid, this.picture, this.film, this.whole]) t.setSize(w, h);
    const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.few.value.set(a, b); for (const t of [this.shade, ...this.ao]) t.setSize(a, b);
  }
  /** Marks everything solid, which is what hollows and soft edges are worked out from. */
  private mark() {
    this.scene.traverse((o) => { if (!(o instanceof Mesh) || inDepth(o) || jointOf(o) || o.userData.shade) return; const m = o.material as Material; if (!Array.isArray(m) && plainSolid(m) && m.side !== BackSide) o.layers.enable(SOLID); else o.layers.disable(SOLID); });
  }
  render(seconds: number, time: number) {
    // Everything got its place for the shadows, and nothing moves between the parts of one picture.
    const { scene } = this; scene.matrixWorldAutoUpdate = false; try { this.passes(seconds, time); } finally { scene.matrixWorldAutoUpdate = true; }
  }
  private passes(seconds: number, time: number) {
    const { renderer, scene, camera, low } = this, tall = Math.tan((camera.fov * Math.PI) / 360), lens = new Vector2(tall * camera.aspect, tall), count = renderer.info.calls;
    if (!low) {
      if (this.seen++ % 60 === 0) this.mark();
      const { background } = scene, mask = camera.layers.mask; scene.background = null; scene.overrideMaterial = this.flat; camera.layers.set(SOLID);
      renderer.setRenderTarget(this.solid); without(renderer, 0.004, () => renderer.render(scene, camera), undefined, undefined, 0.002);
      scene.background = background; scene.overrideMaterial = null; camera.layers.mask = mask;
      this.openness.draw(renderer, this.ao[0]!, { lens, near: camera.near, far: camera.far });
      this.smooth[0]!.draw(renderer, this.ao[1]!, { way: new Vector2(1 / this.few.value.x, 0) }); this.smooth[1]!.draw(renderer, this.ao[0]!, { way: new Vector2(0, 1 / this.few.value.y) });
      this.shadows.draw(renderer, this.shade, { lens, near: camera.near, far: camera.far, world: camera.matrixWorld });
      this.raise.draw(renderer, this.whole, { lens, near: camera.near, far: camera.far }); [SHARE.ao.value, SHARE.shade.value] = this.whole.textures as [Texture, Texture];
    }
    const things = () => {
      const all = () => without(renderer, 0.0012, () => renderer.render(scene, camera)); if (low) all(); else {
        // three.js writes no depth for a page without one, so the target of the last pass is named here.
        const clear = renderer.autoClear, to = renderer.getRenderTarget(); this.first.draw(renderer, to ?? renderer.getOutputRenderTarget(), { near: camera.near, far: camera.far }); renderer.setRenderTarget(to); renderer.autoClear = false; try { all(); } finally { renderer.autoClear = clear; }
      }
    };
    if (this.shared) {
      const { tones, haze } = this; tones.sunTone.value.copy(haze.sun); tones.dust.value = haze.dust; tones.clock.value = time; tones.most.value = haze.most; tones.base.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(null); this.shared.draw(scene, camera, null, { render: things, seconds: this.quick ? undefined : seconds }); return;
    }
    renderer.setRenderTarget(this.picture); things();
    const [now, before] = this.turn ? [this.eye[1]!, this.eye[0]!] : [this.eye[0]!, this.eye[1]!];
    this.meter.draw(renderer, now, { from: this.picture.texture, before: before.texture, quick: this.quick || !this.used ? 1 : 1 - Math.exp(-seconds * 1.1) });
    this.develop.draw(renderer, this.film, { from: this.picture.texture, eye: now.texture, base: renderer.toneMappingExposure, most: this.haze.most, clock: time });
    this.edges.draw(renderer, null);
    if (renderer.info.calls !== count) { this.turn = 1 - this.turn; this.used = ++this.count > 3; }
  }
  dispose() {
    this.shared?.dispose(); this.shared = null;
    for (const t of [this.solid, this.picture, this.film, this.shade, this.whole, ...this.ao, ...this.eye]) t.dispose(); for (const s of [this.openness, this.shadows, this.raise, this.first, ...this.smooth, this.meter, this.develop, this.edges]) s.dispose();
    this.flat.dispose(); SHARE.ao.value = SHARE.ao.none; SHARE.shade.value = SHARE.shade.none;
  }
}
