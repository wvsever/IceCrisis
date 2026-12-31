import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Group, Material, Matrix4, Mesh, PlaneGeometry, SRGBColorSpace, TubeGeometry, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { packed } from './nature-cook';
import { photo, type Extra, type Look, type Photo } from './photos';
import { own, Solid } from './solid';
import type { Stage } from './stage';
import { abs, attribute, clamp, cos, dFdx, dFdy, dot, exp, float, floor, Fn, fract, fwidth, If, length, max, min, mix, mod, normalize, positionGeometry, positionLocal, pow, select, sin, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4, type N } from './tsl';

/** What the open air does to a part: nothing, snow on top, snow and frost on the windward side, or it is a small light with its own glow. */
export type Cover = 0 | 1 | 2 | 3;
/** A paint or metal. All tones share one photographed material, so hundreds of parts in many colours cost one call. */
export class Tone extends Material {
  /** `more`: for a light, 0 burns steadily and up to 1 blinks at that moment of the beat; for the rest, dirty water that runs down it. `extra`: 1 makes a light an emergency light, that starts when the power dies. */
  constructor(readonly paint: number, readonly rough: number, readonly metal: number, readonly wear: number, readonly cover: Cover = 0, readonly more = 0, readonly extra = 0) { super(); }
  /** The same paint under other weather. */
  under(cover: Cover): Tone { return new Tone(this.paint, this.rough, this.metal, this.wear, cover, this.more, this.extra); }
  /** The same paint, more or less eaten by rust. */
  worn(wear: number): Tone { return new Tone(this.paint, this.rough, this.metal, wear, this.cover, this.more, this.extra); }
  /** A small light: `beat` from 0 (steady) to 1. */
  light(beat = 0): Tone { return new Tone(this.pure, 0.4, 0, 0, 3, beat); }
  emergency(): Tone { return new Tone(this.pure, 0.4, 0, 0, 3, 0, 1); }
  /** The paint's hue at full strength, as a small lamp has it. */
  private get pure(): number { const c = [this.paint >> 16, (this.paint >> 8) & 255, this.paint & 255], hi = Math.max(...c), lo = Math.min(...c); return c.reduce((n, v) => n * 256 + (hi - lo < 14 ? 235 : Math.round(16 + 224 * ((v - lo) / (hi - lo)) ** 1.6)), 0); }
}

/** What the machines do now, for every shader of the station: power from 1 to 0, seconds, wind. There is one level at a time. */
const POWER = uniform(1), TIME = uniform(0), WIND = uniform(1);
/** From 1 below `lo` down to 0 above `hi`. */
const fall = (lo: number, hi: number, x: N): N => smoothstep(lo, hi, x).oneMinus();
/** A picture inside a branch of a shader, which needs to be told how fast its place changes. */
const sampled = (name: string, at: N, dx: N, dy: N): N => own(name, 'texture').sample(at).grad(dx, dy);

/** Colour, roughness, metal, wear, cover and dirt travel in the texture coordinates, which the photographs do not need. */
const A = uv().x, B = uv().y, five = (from: number): N => mod(floor(B.div(from)), 32).div(31);
const TONE = varying(pow(vec3(floor(A.div(65536)), mod(floor(A.div(256)), 256), mod(A, 256)).div(255), vec3(2.2))), FEEL = varying(vec4(five(1), five(32), five(1024), mod(floor(B.div(32768)), 4))), MORE = vec2(five(131072), floor(B.div(4194304)).div(3)), DIRT = varying(MORE);
/** Rust starts where the wear is high (edges, seams, dents) and grows ragged from there; everywhere else the paint only fades. A cable that `sways` uses its dirt for that. */
const steel = (sways: boolean): Extra => ({ albedo, rough, metal, lean, glow, shade, arm, P, aN, W, N: up, grain, noise, mul }) => {
  const pick = (v: N) => select(aN.y.greaterThan(0.6), v.xz, select(aN.x.greaterThan(aN.z), v.zy, v.xy)), q = pick(P).toVar(), qx = pick(dFdx(P)).toVar(), qy = pick(dFdy(P)).toVar(), wx = dFdx(W.xz).toVar(), wy = dFdy(W.xz).toVar(), dirt = sways ? float(0) : DIRT.x, extra = DIRT.y;
  const lum = clamp(dot(albedo, vec3(0.3333)).mul(mul.z), 0.45, 2.2).toVar(), n0 = noise(q.mul(0.083).add(0.7)).r.toVar(), n1 = noise(q.mul(0.37)).r.toVar(), n3 = noise(q.mul(2.3)).r.toVar(), n4 = noise(q.mul(7.1).add(0.2)).r.toVar(), rust = own('rustColor', 'texture').sample(q.mul(0.83)).rgb.mul(vec3(1.35, 1.05, 0.9)).mul(n1.mul(0.9).add(0.6)).toVar();
  const wear = FEEL.z, eaten = wear.mul(0.92).add(n1.sub(0.5).mul(0.5)).add(n3.sub(0.5).mul(0.55)).add(n4.sub(0.5).mul(0.42)).add(min(lum, 1).oneMinus().mul(0.16)).toVar(), has = step(0.02, wear).toVar(), wide = fwidth(eaten).toVar();
  If(FEEL.w.greaterThan(2.5), () => {
    const beat = select(dirt.lessThan(0.02), 1, step(fract(TIME.mul(0.55).add(dirt.mul(2.7))), 0.14));
    glow.assign(TONE.mul(6).mul(select(extra.greaterThan(0.5), POWER.oneMinus().mul(sin(TIME.mul(2.4)).mul(0.45).add(0.55)), POWER.mul(beat)))); albedo.assign(TONE.mul(0.22)); rough.assign(0.35); metal.assign(0);
  }).Else(() => {
    const rusty = smoothstep(wide.mul(-0.5).add(0.5), wide.mul(0.5).add(0.54), eaten).mul(has).toVar(), bare = smoothstep(wide.negate().add(0.44), 0.5, eaten).mul(has).toVar();
    // Sun and drifting snow have taken colour out of the paint, unevenly.
    const grey = dot(TONE, vec3(0.3333)), coat = mix(TONE, vec3(grey.mul(1.25).add(0.035)), smoothstep(0.36, 0.64, n0.mul(0.7).add(n1.mul(0.3))).mul(0.38).add(0.1).mul(has)).mul(n1.mul(0.26).add(0.92)).toVar();
    // Dirty water that runs down from the edges.
    if (!sways) If(dirt.greaterThan(0.01), () => {
      const runs = (x: number, y: number, from: number) => { const k = vec2(x, y); return sampled('noise', q.mul(k).add(from), qx.mul(k), qy.mul(k)).r; }, s = runs(0.83, 0.021, 0.37).mul(0.5).add(runs(3.1, 0.07, 0.11).mul(0.5)).toVar();
      coat.mulAssign(dirt.mul(0.38).mul(smoothstep(0.42, 0.72, s)).oneMinus()); coat.assign(mix(coat, coat.mul(0.55).add(vec3(0.075, 0.03, 0.012)), dirt.mul(smoothstep(0.56, 0.74, s.mul(0.72).add(n3.mul(0.28))))));
    });
    albedo.assign(coat.mul(mix(1, lum, 0.55)));
    rough.assign(clamp(FEEL.x.add(arm.g.sub(0.5).mul(0.3)).add(n1.sub(0.5).mul(0.22)).add(n4.sub(0.5).mul(0.1)), 0.12, 1)); metal.assign(FEEL.y); shade.assign(mix(1, arm.r, 0.5));
    albedo.assign(mix(albedo, albedo.mul(0.5).add(rust.mul(0.55)), bare)); albedo.assign(mix(albedo, rust, rusty)); rough.assign(mix(rough, 0.92, rusty)); metal.mulAssign(bare.oneMinus());
    If(rusty.greaterThan(0.01), () => { const r = sampled('rustNormal', q.mul(0.83), qx.mul(0.83), qy.mul(0.83)).xy.mul(2).sub(1).toVar(); lean.assign(mix(lean, select(aN.y.greaterThan(0.6), vec3(r.x, 0, r.y), select(aN.x.greaterThan(aN.z), vec3(0, r.y, r.x), vec3(r.x, r.y, 0))).mul(1.5), rusty)); });
    const lies = float(0).toVar();
    If(FEEL.w.greaterThan(0.5), () => {
      const soft = grain.mul(0.5).add(sampled('noise', W.xz.mul(0.31), wx.mul(0.31), wy.mul(0.31)).r.mul(0.4)).add(n3.mul(0.2)); lies.assign(smoothstep(0.5, 0.9, up.y).mul(smoothstep(0.3, 0.5, soft.add(up.y.mul(0.14)).sub(max(0, wear.sub(0.45)).mul(0.25)))));
      If(FEEL.w.greaterThan(1.5), () => { lies.assign(max(lies, smoothstep(0.1, 0.95, dot(up, vec3(-0.72, 0.2, -0.66))).mul(0.55).mul(smoothstep(0.3, 0.85, n1.mul(0.35).add(n3.mul(0.5)).add(min(W.y, 26).mul(0.012)))))); });
    });
    // Frost creeps up from the snow it stands in.
    const floors = own('floor', 'vec3'), g0 = W.y.sub(floors.x), g1 = W.y.sub(floors.y), foot = max(extra, step(-0.2, g0).mul(fall(0, 0.55, g0))).toVar(); foot.assign(max(foot, step(-0.2, g1).mul(fall(0, 0.5, g1)).mul(step(floors.z, W.z))));
    const frost = smoothstep(0.12, 0.95, foot.mul(0.75).add(n1.sub(0.5).mul(0.7)).add(n3.sub(0.5).mul(0.4)).add(0.04)).mul(step(0.01, foot)).mul(up.y.mul(0.5).oneMinus()); lies.assign(max(lies, frost.mul(0.8)));
    albedo.assign(mix(albedo, vec3(0.72, 0.775, 0.84), lies)); rough.assign(mix(rough, 0.93, lies)); metal.mulAssign(lies.oneMinus()); lean.mulAssign(lies.mul(0.6).oneMinus()); shade.assign(mix(shade, 1, lies));
  });
};
const STEEL = steel(false), SWAYING = steel(true);
/** Cables swing around where they hang. */
const SWAY = positionLocal.add(vec3(sin(TIME.mul(1.35).add(positionGeometry.x.mul(0.21)).add(positionGeometry.z.mul(0.17))), sin(TIME.mul(2.1).add(positionGeometry.z.mul(0.3))).mul(0.35), cos(TIME.mul(1.05).add(positionGeometry.z.mul(0.19)))).mul(MORE.x).mul(0.2).mul(WIND));

const dusts = new Map<number, Extra>();
/** Thin snow on a floor that people walk on: soft at its edges, swept off here and there. `more` from -0.2 to 0.2. */
export const dusted = (more = 0): Extra => {
  let dust = dusts.get(more);
  if (!dust) dusts.set(more, dust = ({ albedo, rough, metal, lean, W, Q, noise }) => {
    const s0 = noise(W.xz.mul(0.057).add(0.4)).r.mul(0.5).add(noise(W.xz.mul(0.31).add(0.3)).r.mul(0.3)).add(noise(W.xz.mul(1.9)).r.mul(0.2)), high = smoothstep(0.2, 0.8, dot(albedo, vec3(0.3333)).mul(5));
    const s1 = clamp(s0.sub(0.5).mul(2.1).add(0.42 + more), 0, 0.93).mul(step(0.6, Q.y)).toVar(); s1.mulAssign(mix(1, fall(0.3, 0.75, high).mul(0.45).add(0.55), fall(0.6, 0.9, s1)));
    albedo.assign(mix(albedo, vec3(0.69, 0.75, 0.82), s1)); rough.assign(mix(rough, 0.9, s1)); metal.mulAssign(s1.oneMinus()); lean.mulAssign(s1.mul(0.8).oneMinus());
  });
  return dust;
};

/** Snow on a flat top has the shapes of the snow on the ground; the photograph, which repeats soon, stays on what hangs over the edge. */
const LYING: Extra = ({ albedo, shade, lean, P, Q }) => { const { fine, wide, lean: rut } = packed(P.xz), up = smoothstep(0.55, 0.9, Q.y).toVar(); lean.assign(mix(lean, rut, up)); albedo.mulAssign(mix(1, wide.b.mul(0.35).add(0.86), up)); shade.assign(mix(shade, fine.a, up)); };

// What lies flat on the snow. The whole part of u is the kind, the rest is across; v runs along in metres (0 to 1 for the round patches).
// 0 meltwater, 1 oil and dirt, 2 the belts of a snow vehicle, 3 rust water, 4 boots, 5 a trodden path. Heights in metres give the prints their depth.
const ell = (p: N, x: number, y: number, a: number, b: number): N => fall(0.72, 1.05, length(p.sub(vec2(x, y)).div(vec2(a, b))));
const boot = (at: N): N => { const p = vec2(at.x.sub(sin(at.y.mul(9)).mul(0.012)), at.y).toVar(); return max(max(ell(p, 0, 0.06, 0.056, 0.1), ell(p, 0, -0.095, 0.044, 0.056)), ell(p, 0, -0.03, 0.034, 0.08).mul(0.8)).mul(step(0.45, fract(p.y.mul(34))).mul(0.22).oneMinus()); };
const hash1 = (n: N): N => fract(sin(n.mul(91.7)).mul(4375.5));
const walk = Fn(([x, v, seed]: N[]) => {
  const c = floor(v.div(0.39)).toVar(), s = float(0).toVar();
  for (const k of [-1, 0, 1]) {
    const i = c.add(k).toVar(), side = select(mod(i, 2).lessThan(0.5), -1, 1).toVar(), h = hash1(i.add(seed)).toVar(), p = vec2(x.sub(side.mul(0.1)).sub(h.sub(0.5).mul(0.05)), v.sub(i.add(0.5).mul(0.39)).sub(hash1(i.mul(3).add(seed)).sub(0.5).mul(0.08))).toVar();
    const t = side.mul(-0.14).add(h.sub(0.5).mul(0.3)).toVar(); s.assign(max(s, boot(vec2(p.x.mul(cos(t)).sub(p.y.mul(sin(t))), p.x.mul(sin(t)).add(p.y.mul(cos(t)))))));
  }
  return s;
}).setLayout({ name: 'walk', type: 'float', inputs: [{ name: 'x', type: 'float' }, { name: 'v', type: 'float' }, { name: 'seed', type: 'float' }] });
const path = Fn(([x, v]: N[]) => { const lane = sin(v.mul(0.31)).mul(0.12).toVar(); return max(max(walk(x.sub(lane), v, 1), walk(x.sub(0.24).add(lane).negate(), v.negate().add(0.17), 7)), max(walk(x.add(0.27).add(lane.mul(0.5)), v.add(0.3), 13).mul(0.8), walk(x.add(0.05).negate(), v.negate().add(0.5), 23).mul(0.6))); })
  .setLayout({ name: 'path', type: 'float', inputs: [{ name: 'x', type: 'float' }, { name: 'v', type: 'float' }] });
/** Belts 0.62 m wide with a bar every 0.13 m, a groove for the guides, and crumbs pushed up at the sides. */
const belts = (x: N, v: N, dx: N, dy: N): N => {
  const d = abs(abs(x).sub(0.82)).toVar(), bar = abs(fract(v.div(0.13).add(sin(x.mul(9)).mul(0.06))).sub(0.5)).mul(2), crumbs = sampled('noise', vec2(x, v).mul(1.7), dx.mul(1.7), dy.mul(1.7)).r;
  return fall(0.285, 0.335, d).mul(smoothstep(0.55, 0.85, bar).mul(0.02).mul(fall(0.24, 0.29, d)).add(fall(0.03, 0.06, d).mul(0.016)).sub(0.05)).add(smoothstep(0.34, 0.52, crumbs).mul(0.045).add(0.012).mul(exp(d.sub(0.37).div(0.055).pow2().negate())));
};
const STAIN: Extra = ({ color, albedo, rough, metal, lean, shade, W, noise }) => {
  const at = uv().toVar(), kind = floor(at.x).toVar(), u = fract(at.x).toVar(), v = at.y, n1 = noise(W.xz.mul(0.11)).r.toVar(), n2 = noise(W.xz.mul(0.47).add(0.3)).r.toVar(), n3 = noise(W.xz.mul(1.9)).r.toVar(), a = float(0).toVar();
  const ux = dFdx(at).toVar(), uy = dFdy(at).toVar(), wx = dFdx(W).toVar(), wy = dFdy(W).toVar(), ground = (name: string, k: number, p: N, turned = false) => sampled(name, p, (turned ? wx.zx : wx.xz).mul(k), (turned ? wy.zx : wy.xz).mul(k));
  If(kind.greaterThan(1.5).and(kind.lessThan(2.5)).or(kind.greaterThan(3.5)), () => {
    const area = ux.x.mul(uy.y).sub(ux.y.mul(uy.x)).toVar(), det = select(abs(area).lessThan(1e-12), 1e-12, area).toVar(), across = wx.mul(uy.y).sub(wy.mul(ux.y)).div(det).toVar(), along = wy.mul(ux.x).sub(wx.mul(uy.x)).div(det).toVar();
    const wide = max(length(across), 0.01).toVar(), x = u.sub(0.5).mul(wide).toVar(), px = max(length(wx), length(wy)).toVar(), e = max(0.006, px.mul(0.7)).toVar(), dx = vec2(ux.x.mul(wide), ux.y).toVar(), dy = vec2(uy.x.mul(wide), uy.y).toVar();
    // The wind has filled it in here and there.
    const kept = smoothstep(0.3, 0.56, n1.mul(0.62).add(n2.mul(0.38))).mul(smoothstep(0.1, 0.9, attribute('fade', 'float'))), near = fall(0.02, 0.09, px);
    const h = float(0).toVar(), hx = float(0).toVar(), hv = float(0).toVar(), high = (f: (x: N, v: N) => N) => { h.assign(f(x, v)); hx.assign(f(x.add(e), v)); hv.assign(f(x, v.add(e))); };
    If(kind.lessThan(2.5), () => high((p, q) => belts(p, q, dx, dy))).ElseIf(kind.lessThan(4.5), () => high((p, q) => walk(p, q, 3).mul(-0.034))).Else(() => high((p, q) => path(p, q).mul(-0.03).sub(fall(0.3, 0.75, abs(p)).mul(0.02))));
    lean.assign(ground('normal', 0.8, W.xz.mul(0.8)).xyy.mul(2).sub(1).mul(vec3(0.18, 0, 0.18)).sub(across.div(wide).mul(hx.sub(h)).add(normalize(along).mul(hv.sub(h))).div(e).mul(1.25).mul(mix(0.45, 1, near))));
    const deep = clamp(h.mul(-24), 0, 1).toVar(); albedo.assign(mix(vec3(0.72, 0.775, 0.835), vec3(0.74, 0.79, 0.84), n2).mul(deep.mul(0.34).oneMinus()));
    albedo.assign(mix(albedo, albedo.mul(vec3(0.74, 0.72, 0.7)), select(kind.greaterThan(4.5), smoothstep(0.3, 0.62, n2.mul(0.5).add(n3.mul(0.5))).mul(0.75), select(kind.lessThan(2.5), deep.mul(0.35).mul(smoothstep(0.4, 0.7, n2)), deep.mul(0.15)))));
    rough.assign(deep.mul(-0.12).add(0.86)); shade.assign(1);
    a.assign(select(kind.lessThan(2.5), fall(0.36, 0.5, abs(abs(x).sub(0.82))), select(kind.lessThan(4.5), smoothstep(0, 0.4, deep), fall(0.4, 0.95, abs(x).add(n3.sub(0.5).mul(0.5))).mul(0.92))).mul(kept));
  }).Else(() => {
    const r = length(vec2(u, v).mul(2).sub(1)).toVar(), body = r.oneMinus().add(n1.sub(0.5).mul(0.9)).add(n2.sub(0.5).mul(0.55)).toVar(); a.assign(smoothstep(0.02, select(kind.lessThan(0.5), 0.5, 0.4), body).mul(fall(0.8, 1, r)));
    If(kind.lessThan(0.5), () => { // Grey slush at the rim, dark clear water in the middle that trembles while the pumps run.
      const wet = smoothstep(0.22, 0.62, body.add(n3.sub(0.5).mul(0.22))).toVar(); albedo.assign(mix(vec3(0.47, 0.55, 0.61).mul(n3.mul(0.4).add(0.8)), vec3(0.1, 0.145, 0.17), wet)); rough.assign(mix(0.62, 0.045, wet)); a.mulAssign(mix(0.8, 0.93, wet)); shade.assign(1);
      const t = vec2(TIME.mul(0.035), TIME.mul(-0.027)).mul(POWER).toVar(), p1 = W.xz.mul(0.9).add(t).toVar(), p2 = W.zx.mul(2.1).sub(t.mul(1.7)).toVar();
      const w1 = ground('noise', 0.9, p1).rg.sub(ground('noise', 0.9, p1.add(0.013)).rg).toVar(), w2 = ground('noise', 2.1, p2, true).rg.sub(ground('noise', 2.1, p2.add(0.013), true).rg).toVar();
      lean.assign(mix(lean.mul(0.3), vec3(w1.x.add(w2.x.mul(0.6)), 0, w1.x.sub(w2.x)).mul(0.28).mul(POWER.mul(0.75).add(0.25)), wet));
    }).ElseIf(kind.lessThan(2), () => { const core = smoothstep(0.38, 0.75, body.add(n3.sub(0.5).mul(0.3))).toVar(); albedo.assign(mix(vec3(0.3, 0.26, 0.215), vec3(0.04, 0.036, 0.034), core).mul(n2.mul(0.6).add(0.7))); rough.assign(mix(0.88, 0.28, core)); a.mulAssign(mix(n3.mul(0.3).add(0.34), 0.86, core)); lean.mulAssign(0.16); shade.assign(1); })
      .Else(() => { albedo.assign(vec3(0.36, 0.19, 0.09)); rough.assign(0.9); a.mulAssign(n3.add(0.4).mul(0.26)); lean.mulAssign(0.4); shade.assign(1); });
  });
  metal.assign(0); color.a.mulAssign(a);
};

/** A photographed material whose shader also reads the texture coordinates. */
function mixed(stage: Stage, name: Photo, look: Look): Solid {
  const m = photo(stage.models.photos[name], stage.noise, look), { rust } = stage.models.photos;
  // Where the snow lies that things stand in: the crater floor and the platform in the north; or the ship's deck.
  Object.assign(m.own, { rustColor: rust.color, rustNormal: rust.normal, floor: stage.first ? new Vector3(2, 5, 75) : new Vector3(9, -99, 0) }); return m;
}

/** A box with worn, slightly rounded edges that catch the light; `wear` tells the paint that rust starts there. */
function worn([w, h, l]: V3, at: Vector3): BufferGeometry {
  const half = [w / 2, h / 2, l / 2] as const, least = Math.min(w, h, l), cut = Math.min(0.011, least * 0.16), step = Math.min(0.07, least * 0.4), p: number[] = [], nn: number[] = [], wear: number[] = [], index: number[] = [];
  const id: Record<string, number> = {}, signs = [-1, 1] as const;
  // Every face: an inner frame that is hardly worn and an outer one at the bevel.
  for (let a = 0; a < 3; a++) for (const s of signs) {
    const b = (a + 1) % 3, c = (a + 2) % 3, big = Math.min(half[b]!, half[c]!) * 2 > 0.12, rings = big ? 2 : 1, first = p.length / 3;
    for (let r = 0; r < rings; r++) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const q = [0, 0, 0], n = [0, 0, 0], inset = cut + (r ? step : 0); q[a] = s * half[a]!; q[b] = i * (half[b]! - inset); q[c] = j * (half[c]! - inset); n[a] = s;
      if (!r) { n[b] = i * 0.28; n[c] = j * 0.28; const corner = [0, 0, 0]; corner[a] = s; corner[b] = i; corner[c] = j; id[`${a}${corner.join()}`] = p.length / 3; const l2 = Math.hypot(...n as V3); n.forEach((v, k) => { n[k] = v / l2; }); }
      p.push(q[0]! + at.x, q[1]! + at.y, q[2]! + at.z); nn.push(...n); wear.push(r ? 0 : big ? 0.17 : 0.05);
    }
    const quad = (i: number, j: number, k: number, m: number) => { if (s > 0) index.push(i, j, k, i, k, m); else index.push(i, k, j, i, m, k); };
    if (big) { for (let k = 0; k < 4; k++) quad(first + k, first + (k + 1) % 4, first + 4 + (k + 1) % 4, first + 4 + k); quad(first + 4, first + 5, first + 6, first + 7); } else quad(first, first + 1, first + 2, first + 3);
  }
  const at3 = (n: number) => new Vector3(p[n * 3], p[n * 3 + 1], p[n * 3 + 2]).sub(at), tri = (i: number, j: number, k: number) => { const A = at3(i), n = at3(j).sub(A).cross(at3(k).sub(A)); if (n.dot(A) > 0) index.push(i, j, k); else index.push(i, k, j); };
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const s of signs) for (const t of signs) { const k = (u: number, face: number) => { const q = [0, 0, 0]; q[a] = u; q[b] = s; q[c] = t; return id[`${face}${q.join()}`]!; }; tri(k(-1, b), k(1, b), k(1, c)); tri(k(-1, b), k(1, c), k(-1, c)); } }
  for (const x of signs) for (const y of signs) for (const z of signs) { const q = `${x},${y},${z}`; tri(id[`0${q}`]!, id[`1${q}`]!, id[`2${q}`]!); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nn), 3)); g.setAttribute('wear', new BufferAttribute(new Float32Array(wear), 1)); g.setIndex(index); return g;
}

/** Collects parts. Tones become the shared steel; other materials pass as they are. `frame` moves everything that is added while it is set. */
export class Parts extends Batch {
  readonly frame = new Matrix4();
  constructor(private readonly steel: Material, chunk = 30) { super(chunk); }
  override put(material: Material, geometry: BufferGeometry, matrix?: Matrix4): this {
    const m = matrix ? matrix.clone().premultiply(this.frame) : this.frame;
    if (!(material instanceof Tone)) return super.put(material, geometry, m);
    let shape = geometry;
    // Plain boxes get bevels, unless they were turned after they were made.
    if (geometry instanceof BoxGeometry && geometry.index!.count === 36 && material.cover !== 3) {
      const { width: w, height: h, depth: l } = geometry.parameters; geometry.computeBoundingBox(); const s = geometry.boundingBox!.getSize(new Vector3());
      if (Math.abs(s.x - w) + Math.abs(s.y - h) + Math.abs(s.z - l) < 1e-4 && Math.min(w, h, l) > 0.018) shape = worn([w, h, l], geometry.boundingBox!.getCenter(new Vector3()));
    }
    const count = shape.attributes.position!.count, data = new Float32Array(count * 2), { wear, more, shade, frost } = shape.attributes, five = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 31), dirt = material.cover !== 3;
    for (let n = 0; n < count; n++) {
      let paint = material.paint; if (shade) { const k = shade.getX(n), c = (v: number) => Math.min(255, Math.round((v & 255) * k)); paint = (c(paint >> 16) << 16) + (c(paint >> 8) << 8) + c(paint); }
      data[n * 2] = paint; data[n * 2 + 1] = five(material.rough) + 32 * five(material.metal) + 1024 * five(material.wear && material.wear + (wear ? wear.getX(n) : 0)) + 32768 * material.cover + 131072 * five(material.more + (more && dirt ? more.getX(n) : 0)) + 4194304 * Math.round(Math.min(1, material.extra + (frost && dirt ? frost.getX(n) : 0)) * 3);
    }
    if (shape === geometry) shape = geometry.clone(); shape.setAttribute('uv', new BufferAttribute(data, 2));
    return super.put(this.steel, shape, m);
  }
  /** Pipes bend as one smooth skin, unlike the pieces that the plain batch uses. */
  override pipe(material: Material, points: V3[], radius: number, bend = radius * 2.5, sides = 14): this {
    const p = points.map((q) => new Vector3(...q)), path: Vector3[] = [p[0]!];
    for (let n = 1; n + 1 < p.length; n++) { const a = p[n]!.clone().sub(p[n - 1]!), b = p[n + 1]!.clone().sub(p[n]!), r = Math.min(bend, a.length() / 2, b.length() / 2), from = p[n]!.clone().addScaledVector(a.normalize(), -r), to = p[n]!.clone().addScaledVector(b.normalize(), r); if (a.dot(b) > 0.9999) continue; for (let k = 0; k <= 8; k++) { const t = k / 8; path.push(from.clone().multiplyScalar((1 - t) ** 2).addScaledVector(p[n]!, 2 * t * (1 - t)).addScaledVector(to, t * t)); } }
    path.push(p.at(-1)!); const line = path.filter((q, n) => !n || q.distanceTo(path[n - 1]!) > 1e-3), at: number[] = [], out: number[] = [], index: number[] = [], d = new Vector3(), side = new Vector3();
    line.forEach((q, n) => {
      d.copy(line[Math.min(n + 1, line.length - 1)]!).sub(q).normalize(); if (n) d.add(q.clone().sub(line[n - 1]!).normalize()); d.normalize(); if (!n) side.set(0, 1, 0).cross(d).lengthSq() < 0.01 ? side.set(1, 0, 0) : side.normalize(); side.addScaledVector(d, -side.dot(d)).normalize(); const up = d.clone().cross(side);
      for (let k = 0; k <= sides; k++) { const w = (k / sides) * Math.PI * 2, o = side.clone().multiplyScalar(Math.cos(w)).addScaledVector(up, Math.sin(w)); out.push(o.x, o.y, o.z); at.push(q.x + o.x * radius, q.y + o.y * radius, q.z + o.z * radius); if (n && k) { const i = n * (sides + 1) + k, j = i - sides - 1; index.push(j - 1, j, i - 1, j, i, i - 1); } }
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(out), 3)); g.setIndex(index); this.put(material, g);
    for (const [end, next] of [[p[0]!, p[1]!], [p.at(-1)!, p.at(-2)!]] as const) { const e = next.clone().sub(end).normalize().multiplyScalar(0.06); this.rod(material, end.toArray(), end.clone().add(e).toArray(), radius * 1.4, sides); }
    return this;
  }
  /** A cable that hangs free and swings in the wind, for the collection `hung`. */
  hang(material: Tone, from: V3, to: V3, radius = 0.03, sag = 0.4, sides = 7): this {
    const a = new Vector3(...from), b = new Vector3(...to), long = a.distanceTo(b), curve = new CatmullRomCurve3(Array.from({ length: 9 }, (_, n) => { const t = n / 8; return a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t)); }));
    const g = new TubeGeometry(curve, Math.max(10, Math.round(long / 0.6)), radius, sides), more = new Float32Array(g.attributes.uv!.count); for (let n = 0; n < more.length; n++) more[n] = Math.sin(g.attributes.uv!.getX(n) * Math.PI) * Math.min(1, long / 14);
    g.setAttribute('more', new BufferAttribute(more, 1)); return this.put(material, g);
  }
  /** Sets the frame for what follows. */
  at(x = 0, y = 0, z = 0, turn = 0): this { this.frame.makeRotationY(turn).setPosition(x, y, z); return this; }
}

/** The materials and collections that station and machines share. */
export class Kit {
  /** Nodes for shaders; read and change their `value`. */
  readonly power = POWER; readonly time = TIME; readonly wind = WIND;
  /** Steel fixed to the world, steel that moves with its part, and cables that swing. */
  readonly steel: Solid; readonly moving: Solid;
  readonly signs: Solid;
  readonly stain: Solid;
  readonly snow: Solid;
  /** Clear ice for icicles. */
  readonly clear: Solid;
  readonly heat = new Solid({ color: 0x140805, emissive: 0xff5a1c, emissiveMap: embers(), emissiveIntensity: 0.5, roughness: 0.9 });
  /** Everything that stands still: `solid` casts shadows, `fine` is too small for that, `flat` lies on other things. */
  readonly solid: Parts; readonly fine: Parts; readonly flat: Parts; readonly hung: Parts;
  /** Photographed props: every kind has its own picture, so they are not split by place. */
  readonly props: Parts;
  /** Snow that the wind has piled against things; drawn with the snow of the ground itself. */
  readonly drifts: BufferGeometry[] = [];
  constructor(readonly stage: Stage) {
    POWER.value = WIND.value = 1; TIME.value = 0; const look: Look = { size: 1.7, relief: 0.6, extra: STEEL };
    this.steel = mixed(stage, 'paint', look); this.moving = mixed(stage, 'paint', { ...look, own: true });
    this.stain = mixed(stage, 'snow-crust', { size: 2.5, extra: STAIN });
    Object.assign(this.stain, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.signs = new Solid({ map: atlas(), transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.snow = photo(stage.models.photos.snow, stage.noise, { size: 1.6, own: true, tint: 0xf2f7ff, extra: LYING });
    this.clear = new Solid({ color: 0xc3dbe6, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.72, emissive: 0x9cc6d8, emissiveIntensity: 0.05 });
    this.solid = new Parts(this.steel); this.fine = new Parts(this.steel); this.flat = new Parts(this.steel, 60); this.props = new Parts(this.steel, 60); this.hung = new Parts(Object.assign(mixed(stage, 'paint', { ...look, extra: SWAYING }), { positionNode: SWAY }), 60);
    stage.each(({ time }) => { const on = stage.hot.emissiveIntensity / 3; this.power.value = on; this.time.value = time; this.wind.value = 0.15 + 0.85 * on; this.heat.emissiveIntensity = on * (0.75 + Math.sin(time * 2.1) * 0.08 + Math.sin(time * 5.3) * 0.04); });
  }
  /** Draws what stands still. Called once, after every part of the scene has added its own. */
  flush(ground?: Material) {
    this.stage.scene.add(this.solid.build(), this.hung.build());
    for (const p of [this.fine, this.flat, this.props]) { const g = p.build(false); g.traverse((m) => { m.receiveShadow = true; }); this.stage.scene.add(g); }
    if (ground && this.drifts.length) { const m = new Mesh(mergeGeometries(this.drifts), ground); m.receiveShadow = true; this.stage.scene.add(m); }
  }
}
const kits = new WeakMap<Stage, Kit>();
export const kitOf = (stage: Stage): Kit => { let k = kits.get(stage); if (!k) kits.set(stage, k = new Kit(stage)); return k; };

/** A small thing that moves: its own batches in the steel that is fixed to itself. */
export function thing(kit: Kit, make: (p: Parts) => void, shadows = true): Group { const p = new Parts(kit.moving, 1000); make(p); return p.build(shadows); }

// ---- Paints -------------------------------------------------------------------------------------------------------
export const PAINT = {
  steel: new Tone(0x5e686f, 0.52, 0.5, 0.29), dark: new Tone(0x33393d, 0.6, 0.3, 0.27), black: new Tone(0x15181a, 0.75, 0.1, 0.05), zinc: new Tone(0x9aa3a8, 0.45, 0.75, 0.22), jacket: new Tone(0xb4bbbe, 0.34, 0.85, 0.12),
  yellow: new Tone(0xb98620, 0.55, 0.1, 0.3), orange: new Tone(0xa8481c, 0.55, 0.1, 0.27), red: new Tone(0x932b1b, 0.52, 0.1, 0.25), white: new Tone(0xb4babb, 0.55, 0.1, 0.3), blue: new Tone(0x2b4c63, 0.55, 0.1, 0.4), green: new Tone(0x51655a, 0.6, 0.1, 0.28),
  rubber: new Tone(0x1a1c1e, 0.88, 0, 0), wood: new Tone(0x7b6549, 0.9, 0, 0.05), canvas: new Tone(0x47584f, 0.92, 0, 0.02), brass: new Tone(0x8a6a2c, 0.4, 0.8, 0.1), rust: new Tone(0x5a3626, 0.85, 0.2, 0.9), glass: new Tone(0x0e1a20, 0.12, 0.4, 0),
};

// ---- Signs --------------------------------------------------------------------------------------------------------
/** Where each sign is on the shared picture: x, y, width, height of 1024 by 1280. */
const SIGNS = {
  station: [0, 0, 640, 128], drilling: [0, 128, 640, 60], irontide: [0, 190, 640, 150], hazard: [0, 344, 640, 56], code: [648, 0, 370, 74], data: [648, 78, 180, 220], mark: [836, 78, 184, 220],
  hot: [0, 408, 200, 252], volts: [208, 408, 200, 252], keepout: [416, 408, 260, 252], gauge: [684, 408, 160, 160], stripe: [684, 574, 160, 86], nine: [852, 304, 170, 200], arrow: [852, 510, 170, 80], louvre: [852, 596, 170, 170],
  west: [0, 668, 270, 90], gantry: [278, 668, 270, 90], north: [556, 668, 270, 90], screen: [0, 766, 150, 100], water: [160, 766, 340, 100], fuel: [508, 766, 340, 100], heart: [0, 874, 340, 100], unit: [348, 874, 340, 100], cabinet: [696, 874, 320, 100],
  // The same words in dark paint, for pale boxes.
  station2: [0, 980, 640, 128], drilling2: [0, 1110, 640, 60], code2: [648, 980, 370, 74], data2: [648, 1060, 180, 216], cargo: [836, 1060, 184, 184], slip: [0, 1176, 310, 100], load: [318, 1176, 310, 100],
} as const;
export type Sign = keyof typeof SIGNS;
/** Puts a sign on a face. `out` is the way it looks; `size` the width in metres. */
export function sign(kit: Kit, parts: Parts, name: Sign, at: V3, out: V3, width: number, height?: number, lean = 0): Parts {
  const [, , w, h] = SIGNS[name], g = new PlaneGeometry(width, height ?? (width * h) / w); place(g, name);
  const f = new Vector3(...out).normalize(), m = Math.abs(f.y) > 0.9 ? new Matrix4().makeRotationX(-Math.PI / 2 * Math.sign(f.y)).premultiply(new Matrix4().makeRotationY(lean)) : new Matrix4().lookAt(f, new Vector3(), new Vector3(0, 1, 0));
  return parts.put(kit.signs, g, m.setPosition(...at));
}
/** Moves a geometry's 0 to 1 coordinates onto one sign. */
export function place(g: BufferGeometry, name: Sign) {
  const [x, y, w, h] = SIGNS[name], uv = g.attributes.uv!;
  for (let n = 0; n < uv.count; n++) uv.setXY(n, (x + 2 + uv.getX(n) * (w - 4)) / 1024, 1 - (y + 2 + (1 - uv.getY(n)) * (h - 4)) / 1280);
}

/** Heat seen through a grating: dull, with a few hotter places. */
function embers(): Texture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d')!; x.fillStyle = '#160a06'; x.fillRect(0, 0, 256, 32); x.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 26; n++) { const a = (n * 97.3) % 256, b = 16 + Math.sin(n * 3.7) * 9, r = 9 + (n % 5) * 6, g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(190,120,80,${0.2 + (n % 4) * 0.12})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 32); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

let picture: Texture | undefined;
function atlas(): Texture {
  if (picture) return picture;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1280; const x = c.getContext('2d')!;
  const cell = (name: Sign, draw: (w: number, h: number) => void) => { const [l, t, w, h] = SIGNS[name]; x.save(); x.beginPath(); x.rect(l, t, w, h); x.clip(); x.translate(l, t); draw(w, h); x.restore(); };
  const words = (s: string, at: number, base: number, px: number, color: string, weight = 700, space = 0, align: CanvasTextAlign = 'left', room = 9999) => { x.font = `${weight} ${px}px "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif`; x.letterSpacing = `${space}px`; x.textAlign = align; x.fillStyle = color; x.fillText(s, at, base, room); };
  const pale = 'rgba(226,228,222,.94)', ink = '#15181a';
  for (const [name, ink] of [['station', pale], ['station2', '#1f3a4c']] as const) cell(name, () => words('STATION 9', 6, 108, 122, ink, 800, 6, 'left', 624));
  for (const [name, ink] of [['drilling', pale], ['drilling2', '#1f3a4c']] as const) cell(name, () => words('HOT WATER DRILLING', 8, 46, 48, ink, 600, 4, 'left', 620));
  cell('irontide', () => { x.fillStyle = pale; x.beginPath(); x.arc(74, 76, 62, 0, 7); x.fill(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = 13; for (const k of [0, 1, 2]) { x.beginPath(); for (let n = 0; n <= 24; n++) x.lineTo(6 + n * 6, 62 + k * 26 + Math.sin(n * 0.52 + k) * 9); x.stroke(); } x.fillRect(66, 18, 16, 36); x.globalCompositeOperation = 'source-over'; words('IRON TIDE', 158, 92, 96, pale, 800, 4, 'left', 474); words('ARCTIC SHIPPING LINES', 162, 130, 32, pale, 600, 5, 'left', 470); });
  cell('hazard', (w, h) => { x.fillStyle = '#b98f2b'; x.fillRect(0, 0, w, h); x.fillStyle = '#1b1c1c'; for (let n = -1; n < 12; n++) { x.beginPath(); x.moveTo(n * 64, h); x.lineTo(n * 64 + 32, h); x.lineTo(n * 64 + 32 + h, 0); x.lineTo(n * 64 + h, 0); x.fill(); } });
  for (const [name, pale] of [['code', 'rgba(226,228,222,.94)'], ['code2', '#24292c']] as const) cell(name, () => { words('ITDU 904 221', 4, 48, 48, pale, 700, 2, 'left', 300); x.strokeStyle = pale; x.lineWidth = 3; x.strokeRect(316, 12, 38, 42); words('7', 323, 48, 44, pale); words('22G1', 6, 72, 20, pale, 600, 2); });
  for (const [name, pale] of [['data', 'rgba(226,228,222,.94)'], ['data2', '#24292c']] as const) cell(name, () => { for (const [n, s] of ['MAX GROSS', '30 480 KG', '67 200 LB', 'TARE', '2 230 KG', '4 920 LB', 'CU CAP', '33.2 CU M'].entries()) words(s, 4, 26 + n * 26, n % 3 ? 19 : 22, pale, 600, 1); });
  cell('mark', (w) => { x.fillStyle = '#d6d2c6'; x.fillRect(6, 6, w - 12, 100); words('APPROVED FOR', 16, 34, 17, ink, 700, 0, 'left', 152); words('TRANSPORT UNDER', 16, 56, 17, ink, 700, 0, 'left', 152); words('CUSTOMS SEAL', 16, 78, 17, ink, 700, 0, 'left', 152); x.fillStyle = '#b0862a'; x.beginPath(); x.moveTo(w / 2, 116); x.lineTo(w - 20, 212); x.lineTo(20, 212); x.fill(); words('!', w / 2, 204, 76, ink, 800, 0, 'center'); });
  const warn = (name: Sign, mark: () => void, a: string, b: string) => cell(name, (w, h) => { x.fillStyle = '#c4c3ba'; x.fillRect(0, 0, w, h); x.fillStyle = ink; x.fillRect(6, 6, w - 12, h - 12); x.fillStyle = '#c4c3ba'; x.fillRect(10, 160, w - 20, h - 170); x.fillStyle = '#c0962c'; x.beginPath(); x.moveTo(w / 2, 14); x.lineTo(w - 24, 152); x.lineTo(24, 152); x.fill(); mark(); words(a, w / 2, 196, 28, ink, 800, 0, 'center', w - 24); words(b, w / 2, 228, 22, ink, 700, 0, 'center', w - 24); });
  warn('hot', () => { x.strokeStyle = ink; x.lineWidth = 8; for (const k of [-24, 0, 24]) { x.beginPath(); x.moveTo(100 + k, 138); x.bezierCurveTo(86 + k, 118, 114 + k, 104, 100 + k, 82); x.stroke(); } }, 'HOT WATER', '92 °C  120 BAR');
  warn('volts', () => { x.fillStyle = ink; x.beginPath(); for (const [a, b] of [[108, 54], [80, 104], [98, 104], [88, 142], [122, 90], [104, 90], [116, 54]] as const) x.lineTo(a, b); x.fill(); }, 'DANGER', '690 VOLTS');
  cell('keepout', (w, h) => { x.fillStyle = '#b9b9b1'; x.fillRect(0, 0, w, h); x.fillStyle = '#8c2417'; x.fillRect(8, 8, w - 16, 84); words('DANGER', w / 2, 72, 62, '#d9d7cd', 800, 2, 'center', w - 34); for (const [n, s] of ['DRILL FLOOR', 'ROTATING PARTS', 'KEEP CLEAR'].entries()) words(s, w / 2, 134 + n * 42, 32, ink, 700, 0, 'center', w - 20); });
  cell('gauge', (w) => { const r = w / 2; x.fillStyle = '#25292b'; x.beginPath(); x.arc(r, r, r - 2, 0, 7); x.fill(); x.fillStyle = '#d2d1c5'; x.beginPath(); x.arc(r, r, r - 12, 0, 7); x.fill(); x.lineWidth = 5; for (let n = 0; n <= 10; n++) { const a = 2.36 + n * 0.471; x.strokeStyle = n > 7 ? '#a02a18' : ink; x.beginPath(); x.moveTo(r + Math.cos(a) * 60, r + Math.sin(a) * 60); x.lineTo(r + Math.cos(a) * 46, r + Math.sin(a) * 46); x.stroke(); } words('BAR', r, r + 42, 20, ink, 700, 0, 'center'); });
  cell('stripe', (w, h) => { x.fillStyle = '#a34719'; x.fillRect(0, 0, w, h); });
  cell('nine', (w) => words('9', w / 2, 186, 230, pale, 800, 0, 'center'));
  cell('arrow', (w, h) => { x.fillStyle = '#a34719'; x.beginPath(); for (const [a, b] of [[6, 26], [104, 26], [104, 6], [w - 6, h / 2], [104, h - 6], [104, h - 26], [6, h - 26]] as const) x.lineTo(a, b); x.fill(); });
  cell('louvre', (w, h) => { x.fillStyle = '#101314'; x.fillRect(0, 0, w, h); for (let y = 4; y < h; y += 17) { const g = x.createLinearGradient(0, y, 0, y + 13); g.addColorStop(0, '#70787b'); g.addColorStop(1, '#23282a'); x.fillStyle = g; x.fillRect(5, y, w - 10, 11); } });
  const tag = (name: Sign, a: string, b: string, back = '#a34719', fore = '#e0ddd2') => cell(name, (w, h) => { x.fillStyle = back; x.fillRect(0, 0, w, h); x.strokeStyle = fore; x.lineWidth = 3; x.strokeRect(7, 7, w - 14, h - 14); words(a, w / 2, h * 0.53, h * 0.42, fore, 800, 1, 'center', w - 30); words(b, w / 2, h * 0.83, h * 0.23, fore, 600, 2, 'center', w - 30); });
  tag('west', 'VALVE 1', 'WEST MAIN'); tag('gantry', 'VALVE 2', 'GANTRY MAIN'); tag('north', 'VALVE 3', 'NORTH MAIN');
  tag('water', 'HOT WATER', '92 °C  TO DRILL'); tag('fuel', 'DIESEL', 'ARCTIC GRADE  NO SMOKING', '#23292c'); tag('heart', 'PUMP STATION NINE', 'HOT WATER DRILLING', '#22394a'); tag('unit', 'BOILER UNIT 2', '1.6 MW  STATION 9', '#23292c'); tag('cabinet', 'MAIN BREAKER', 'IRON TIDE', '#23292c');
  cell('screen', (w, h) => { x.fillStyle = '#04100d'; x.fillRect(0, 0, w, h); x.strokeStyle = '#4fae92'; x.lineWidth = 3; x.beginPath(); for (let n = 0; n < 16; n++) x.lineTo(8 + n * 9, 60 + Math.sin(n * 1.7) * 18); x.stroke(); words('1180 m', 10, 26, 20, '#7fcdb4'); });
  cell('cargo', (w, h) => { x.fillStyle = '#b9b9b1'; x.fillRect(0, 0, w, h); x.fillStyle = '#8c2417'; x.fillRect(6, 6, w - 12, 62); words('LIVE CARGO', w / 2, 49, 34, '#d9d7cd', 800, 0, 'center', w - 24); for (const [n, s] of ['DO NOT FEED', 'KEEP LOCKED', 'IRON TIDE'].entries()) words(s, w / 2, 100 + n * 33, 24, ink, 700, 0, 'center', w - 24); });
  tag('slip', 'ICE ON DECK', 'HOLD THE RAIL', '#c0962c', '#15181a'); tag('load', 'MAX 500 KG', 'PER PANEL  STATION 9', '#c4c3ba', '#15181a');
  // Weather takes small bits out of all paint.
  let seed = 5; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.globalCompositeOperation = 'destination-out';
  for (let n = 0; n < 5200; n++) { x.fillStyle = `rgba(0,0,0,${0.15 + random() * 0.6})`; const s = 0.6 + random() * random() * 5; x.fillRect(random() * 1024, random() * 1280, s, s * (0.5 + random() * 2)); }
  for (let n = 0; n < 130; n++) { x.strokeStyle = `rgba(0,0,0,${0.2 + random() * 0.4})`; x.lineWidth = 0.6 + random() * 1.4; const a = random() * 1024, b = random() * 1280; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (random() - 0.5) * 90, b + (random() - 0.5) * 60); x.stroke(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return (picture = t);
}
