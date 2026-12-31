import { BackSide, DepthTexture, DoubleSide, FrontSide, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, RenderTarget, UnsignedIntType, Vector2, Vector3, type Material, type PerspectiveCamera, type Scene } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { LAMPS, lightGrain, SHARE, sunReaches } from './light-shade';
import { without } from './light-cull';
import { Step } from './light-screen';
import { AIR } from './light-smoke';
import { Picture } from '../../../../arctic-engine/picture/picture.ts';
import { abs, acos, atan, clamp, cos, cross, dot, exp, float, floor, fract, If, int, ivec2, length, log, Loop, mat3, max, min, mix, normalize, normalView, pow, screenCoordinate, select, sign, sin, smoothstep, sqrt, step, uniform, vec2, vec3, vec4, type N } from './tsl';

const SOLID = 1, LEVELS = 6;
/** One broken point (not a number, or endless) would otherwise spread over the picture through every blur. */
const sane = (c: N): N => { const one = (v: N) => select(v.greaterThanEqual(0).and(v.lessThan(6e4)), min(v, 60), 0); return vec3(one(c.r), one(c.g), one(c.b)); };
const BRIGHT = vec3(0.299, 0.587, 0.114);

/** What the air is like around her: how much of the light it catches. */
export interface Haze { dust: number; sun: Vector3; /** How far the eye opens in the dark. */ most: number }

/** Light that the cold air catches along a look `d`, up to what stands after `wall` metres: the sun where its shadow leaves a way through, and the glow around lamps. */
const inAir = (eyeAt: N, d: N, wall: N, jump: N, { sunTone, dust, clock }: Record<'sunTone' | 'dust' | 'clock', N>): N => {
  const l = min(wall, 46).toVar(), sum = float(0).toVar(), COUNT = 40;
  If(dust.greaterThan(0), () => { Loop(COUNT, ({ i }: N) => {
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
  // Unlike in GLSL the numbers go row by row.
  const into = mat3(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777), out = mat3(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
  const v = into.mul(c.div(0.6)).toVar(); c.assign(clamp(out.mul(v.mul(v.add(0.0245786)).sub(0.000090537).div(v.mul(v.mul(0.983729).add(0.4329510)).add(0.238081))), 0, 1));
  c.assign(mix(c, c.mul(c).mul(float(3).sub(c.mul(2))), 0.16)); // A little more contrast in the middle, as film has.
  c.assign(mix(c.mul(12.92), pow(max(c, vec3(1e-5)), vec3(1 / 2.4)).mul(1.055).sub(0.055), step(0.0031308, c)));
  const hash = (p: N) => { const r = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar(); r.addAssign(dot(r, r.yzx.add(33.33))); return fract(r.x.add(r.y).mul(r.z)); }, px = floor(screenCoordinate.xy).add(0.5).toVar();
  const l = dot(c, BRIGHT).toVar(), g = hash(px.add(fract(clock.mul(7.13)).mul(611))).add(hash(px.yx.add(fract(clock.mul(3.71)).mul(317)))).sub(1);
  return { shown: c.add(g.mul(mix(0.017, 0.007, l))), l };
};

/** Draws one picture: how open everything is, the scene, light in the air, glow, the eye getting used to the dark, and the film. */
export class Pipeline {
  private readonly half = { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter } as const;
  private readonly solid = new RenderTarget(4, 4, { depthTexture: new DepthTexture(4, 4, UnsignedIntType), minFilter: NearestFilter, magFilter: NearestFilter });
  private readonly ao = [0, 1].map(() => new RenderTarget(4, 4, { ...this.half, minFilter: NearestFilter, magFilter: NearestFilter }));
  private readonly picture: RenderTarget;
  private readonly beams = [0, 1].map(() => new RenderTarget(4, 4, this.half));
  private readonly glow = Array.from({ length: LEVELS }, () => new RenderTarget(4, 4, this.half));
  private readonly glowUp = Array.from({ length: LEVELS - 1 }, () => new RenderTarget(4, 4, this.half));
  private readonly eye = [0, 1].map(() => new RenderTarget(1, 1, { ...this.half, minFilter: NearestFilter, magFilter: NearestFilter }));
  private readonly film = new RenderTarget(4, 4, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  /** Only depth, a hair further away than the thing itself, so that the picture itself always wins. */
  private readonly behind = Object.assign(new NodeMaterial(), { fog: false, lights: false, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4, fragmentNode: vec4(0, 0, 0, 1) });
  private readonly flat = Object.assign(new NodeMaterial(), { side: DoubleSide, fog: false, lights: false, fragmentNode: vec4(normalView.mul(0.5).add(0.5), 1) });
  private seen = 0; private turn = 0; private used = false; private count = 0;
  haze: Haze = { dust: 0.004, sun: new Vector3(), most: 1.62 };

  private readonly openness = new Step({ depth: this.solid.depthTexture, normals: this.solid.texture, size: SHARE.size, lens: new Vector2(), near: 0.1, far: 900 }, ({ depth, normals, size, lens, near, far }, uv) => {
    const px = (p: N) => ivec2(clamp(p, 0, 0.99999).mul(size)), away = (p: N) => near.mul(far).div(far.sub(depth.load(px(p)).mul(far.sub(near))));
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
  /** Smooths without crossing the edges of things. */
  private readonly smooth = [0, 1].map((n) => new Step({ from: this.ao[n]!.texture, way: new Vector2() }, ({ from, way }, uv) => {
    const c = from.sample(uv).level(0).toVar(), all = float(1).toVar(), sum = c.r.toVar();
    for (let n = -4; n <= 4; n++) { if (!n) continue; const s = from.sample(uv.add(way.mul(n))).level(0).rg.toVar(), w = max(0, abs(s.g.sub(c.g)).div(c.g.mul(0.02).add(0.03)).oneMinus()).mul(Math.exp(-n * n * 0.09)).toVar(); sum.addAssign(s.r.mul(w)); all.addAssign(w); }
    return vec4(sum.div(all), c.g, 0, 1);
  }));
  /** Light that the cold air catches: the sun where its shadow leaves a way through, and the glow around lamps. */
  private readonly air = new Step({ ao: this.ao[0]!.texture, lens: new Vector2(), world: new Matrix4(), eyeAt: new Vector3(), sunTone: new Vector3(), dust: 0, clock: 0 }, ({ ao, lens, world, eyeAt, sunTone, dust, clock }, uv) => {
    const z = ao.sample(uv).level(0).g.toVar(), ray = vec3(uv.mul(2).sub(1).mul(vec2(1, -1)).mul(lens), -1).toVar(), stretch = length(ray).toVar(), d = mat3(world).mul(ray.div(stretch)).toVar(), color = inAir(eyeAt, d, z.mul(stretch).toVar(), lightGrain(screenCoordinate.xy).toVar(), { sunTone, dust, clock });
    return vec4(sane(color), z);
  });
  private readonly airSmooth = [0, 1].map((n) => new Step({ from: this.beams[n]!.texture, way: new Vector2() }, ({ from, way }, uv) => {
    const c = from.sample(uv).level(0).toVar(), sum = c.rgb.toVar(), all = float(1).toVar();
    for (let n = -4; n <= 4; n++) { if (!n) continue; const s = from.sample(uv.add(way.mul(n))).level(0).toVar(), w = max(0.05, abs(s.a.sub(c.a)).div(c.a.mul(0.15).add(0.3)).oneMinus()).mul(Math.exp(-n * n * 0.1)).toVar(); sum.addAssign(s.rgb.mul(w)); all.addAssign(w); }
    return vec4(sum.div(all), c.a);
  }));
  private readonly shrink = this.glow.map((_, level) => new Step({ from: null, step_: new Vector2() }, ({ from, step_ }, uv) => {
    const s = (x: number, y: number) => sane(from.sample(uv.add(step_.mul(vec2(x, y)))).level(0).rgb).toVar(), tame = (c: N) => (level ? float(1) : float(1).div(max(c.r, max(c.g, c.b)).add(1)));
    const a = s(-1, -1), b = s(1, -1), c = s(-1, 1), d = s(1, 1), m = s(0, 0), e = s(-2, 0), f = s(2, 0), g = s(0, -2), h = s(0, 2), i = s(-2, -2), j = s(2, -2), k = s(-2, 2), l = s(2, 2);
    const sum = vec3(0).toVar(), all = float(0).toVar();
    for (const [four, share] of [[[a, b, c, d], 0.5], [[i, e, g, m], 0.125], [[g, j, m, f], 0.125], [[e, m, k, h], 0.125], [[m, f, h, l], 0.125]] as [N[], number][]) { const v = four.reduce((x, y) => x.add(y)).mul(0.25).toVar(), w = tame(v).mul(share).toVar(); sum.addAssign(v.mul(w)); all.addAssign(w); }
    return vec4(sum.div(all), 1);
  }));
  private readonly spread = this.glowUp.map(() => new Step({ from: null, over: null, step_: new Vector2(), wide: 0.7 }, ({ from, over, step_, wide }, uv) => {
    const s = (x: number, y: number) => from.sample(uv.add(step_.mul(vec2(x, y)))).level(0).rgb, c = s(0, 0).mul(4).add(s(-1, 0).add(s(1, 0)).add(s(0, -1)).add(s(0, 1)).mul(2)).add(s(-1, -1)).add(s(1, 1)).add(s(-1, 1)).add(s(1, -1));
    return vec4(mix(over.sample(uv).level(0).rgb, c.div(16), wide), 1);
  }));
  /** The eye: how bright the picture is, mostly in its middle, and slowly used to it. */
  private readonly meter = new Step({ from: null, before: null, quick: 1 }, ({ from, before, quick }) => {
    const sum = float(0).toVar(), all = float(0).toVar();
    Loop(192, ({ i }: N) => { const p = vec2(float(i.mod(int(16))), float(i.div(int(16)))).add(0.5).div(vec2(16, 12)).toVar(), q = p.sub(vec2(0.5, 0.58)).mul(vec2(1.3, 1.5)).toVar(), w = exp(dot(q, q).mul(-3)).toVar(); sum.addAssign(w.mul(log(clamp(dot(from.sample(p).level(0).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004, 4)))); all.addAssign(w); });
    return vec4(mix(before.load(ivec2(0, 0)).r, sum.div(all), quick), 0, 0, 1);
  });
  private readonly develop = new Step({ from: null, glow: null, air: null, eye: null, glowing: 0, base: 1, most: 1.62, clock: 0 }, ({ from, glow, air, eye, glowing, base, most, clock }, uv) => {
    const c = sane(from.sample(uv).level(0).rgb).toVar(), bright = glow.sample(uv).level(0).rgb.toVar(), lit = air.sample(uv).level(0).rgb.toVar(); c.assign(mix(c, mix(c.add(lit), bright, 0.05), glowing));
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

  /** `quick`: gets used to the light at once, for single pictures in tests. */
  /** The last pass of the engine, on WebGPU. WebGL 2 and low graphics take the steps here. */
  private shared: Picture | null = null;
  private readonly tones = { sunTone: uniform(new Vector3()), dust: uniform(0), clock: uniform(0), most: uniform(1.62), base: uniform(1) };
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
    SHARE.size.value.set(w, h); for (const t of [this.solid, this.picture, this.film, ...this.ao]) t.setSize(w, h);
    const half = (n: number) => [Math.max(1, Math.round(w / 2 ** n)), Math.max(1, Math.round(h / 2 ** n))] as const; for (const t of this.beams) t.setSize(...half(1));
    this.glow.forEach((t, n) => t.setSize(...half(n + 1))); this.glowUp.forEach((t, n) => t.setSize(...half(n + 1)));
  }
  /** Marks everything solid, which is what hollows and soft edges are worked out from. */
  private mark() {
    this.scene.traverse((o) => { if (!(o instanceof Mesh)) return; const m = o.material as Material; if (!Array.isArray(m) && !m.transparent && m.depthWrite && m.side !== BackSide && !(m as NodeMaterial).fragmentNode && !(m as NodeMaterial).vertexNode && m.alphaTest === 0) o.layers.enable(SOLID); else o.layers.disable(SOLID); });
  }
  render(seconds: number, time: number) {
    const { renderer, scene, camera, low } = this, { size } = SHARE, texel = (t: RenderTarget) => new Vector2(1 / t.width, 1 / t.height), tall = Math.tan((camera.fov * Math.PI) / 360), lens = new Vector2(tall * camera.aspect, tall), count = renderer.info.calls;
    if (!low) {
      if (this.seen++ % 60 === 0) this.mark();
      const { background } = scene, mask = camera.layers.mask; scene.background = null; scene.overrideMaterial = this.flat; camera.layers.set(SOLID);
      renderer.setRenderTarget(this.solid); without(renderer, 0.004, () => renderer.render(scene, camera));
      scene.background = background; scene.overrideMaterial = null; camera.layers.mask = mask;
      this.openness.draw(renderer, this.ao[0]!, { lens, near: camera.near, far: camera.far });
      this.smooth[0]!.draw(renderer, this.ao[1]!, { way: new Vector2(1 / size.value.x, 0) }); this.smooth[1]!.draw(renderer, this.ao[0]!, { way: new Vector2(0, 1 / size.value.y) }); SHARE.ao.value = this.ao[0]!.texture;
    }
    const things = () => {
      if (!low) { // The big things in front go first, as depth alone: light is dear, and is then worked out only for what can be seen.
        const { background } = scene, mask = camera.layers.mask; scene.background = null; scene.overrideMaterial = this.behind; camera.layers.set(SOLID);
        without(renderer, 0.06, () => renderer.render(scene, camera), (o) => ((o as Mesh).material as Material).side === FrontSide);
        scene.background = background; scene.overrideMaterial = null; camera.layers.mask = mask; renderer.autoClear = false;
      }
      without(renderer, 0.0012, () => renderer.render(scene, camera)); renderer.autoClear = true;
    };
    if (this.shared) {
      const { tones, haze } = this; tones.sunTone.value.copy(haze.sun); tones.dust.value = haze.dust; tones.clock.value = time; tones.most.value = haze.most; tones.base.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(null); this.shared.draw(scene, camera, null, { render: things, seconds: this.quick ? undefined : seconds }); return;
    }
    renderer.setRenderTarget(this.picture); things();
    if (!low) {
      const [a, b] = this.beams as [RenderTarget, RenderTarget], e = texel(a);
      this.air.draw(renderer, a, { lens, world: camera.matrixWorld, eyeAt: camera.position, sunTone: this.haze.sun, dust: this.haze.dust, clock: time });
      this.airSmooth[0]!.draw(renderer, b, { way: new Vector2(e.x, 0) }); this.airSmooth[1]!.draw(renderer, a, { way: new Vector2(0, e.y) });
      let from: RenderTarget = this.picture; this.glow.forEach((t, n) => { this.shrink[n]!.draw(renderer, t, { from: from.texture, step_: texel(from) }); from = t; });
      for (let n = LEVELS - 2; n >= 0; n--) { this.spread[n]!.draw(renderer, this.glowUp[n]!, { from: from.texture, over: this.glow[n]!.texture, step_: texel(from) }); from = this.glowUp[n]!; }
    }
    const [now, before] = this.turn ? [this.eye[1]!, this.eye[0]!] : [this.eye[0]!, this.eye[1]!];
    this.meter.draw(renderer, now, { from: low ? this.picture.texture : this.glow[2]!.texture, before: before.texture, quick: this.quick || !this.used ? 1 : 1 - Math.exp(-seconds * 1.1) });
    this.develop.draw(renderer, this.film, { from: this.picture.texture, glow: low ? null : this.glowUp[0]!.texture, air: low ? null : this.beams[0]!.texture, eye: now.texture, glowing: low ? 0 : 1, base: renderer.toneMappingExposure, most: this.haze.most, clock: time });
    this.edges.draw(renderer, null);
    if (renderer.info.calls !== count) { this.turn = 1 - this.turn; this.used = ++this.count > 3; }
  }
  dispose() {
    this.shared?.dispose(); this.shared = null;
    for (const t of [this.solid, this.picture, this.film, ...this.ao, ...this.beams, ...this.glow, ...this.glowUp, ...this.eye]) t.dispose(); for (const s of [this.openness, ...this.smooth, this.air, ...this.airSmooth, ...this.shrink, ...this.spread, this.meter, this.develop, this.edges]) s.dispose();
    this.flat.dispose(); this.behind.dispose(); SHARE.ao.value = SHARE.ao.none;
  }
}
