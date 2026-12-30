import { DataTexture, RepeatWrapping, RGBAFormat } from 'three';
import type { V3 } from '../sim/solid';
import type { Print } from './photos';
import { abs, clamp, dFdx, dFdy, dot, floor, fract, fwidth, If, length, max, min, mix, mod, select, sign, sin, smoothstep, step, texture, uv, vec2, vec3, type N } from './tsl';

const blank = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, RGBAFormat); blank.wrapS = blank.wrapT = RepeatWrapping; blank.needsUpdate = true;
/** The fine noise of the rooms. `ship-inside-light` puts the picture in it (`wear.value`) before anything is drawn. */
export const wear: N = texture(blank);
/** Its slow light and dark at a place. Not inside an `If`: read it before. */
export const worn = (at: N): N => wear.sample(at).r;
/** 1 on the broken edges of a box, where paint wears off. */
export const edge: N = uv().x;
/** `smoothstep` that also goes down, when `from` is above `to`. */
export const ramp = (from: number, to: number, x: N): N => (from < to ? smoothstep(from, to, x) : smoothstep(to, from, x).oneMinus());
/** Moves a variable of the shader towards something. */
export const blend = (v: N, to: N, by: N) => { v.assign(mix(v, to, by)); };
/** Makes a variable darker or weaker by a share of itself. */
export const less = (v: N, by: N) => { v.mulAssign(by.oneMinus()); };
/** How light the picture is, against the colour that was asked for. */
export const lightOf = ({ albedo, tint }: Print): N => dot(albedo, vec3(0.333)).div(max(1e-3, dot(tint, vec3(0.333))));
/** The place on a wall: along it and up. */
/** Floors and ceilings have neither; without the small step rounding would choose. */
export const onWall = ({ aN, W }: Print): N => select(aN.x.greaterThan(aN.z.add(1e-3)), W.zy, W.xy).toVar();
/** The place on whatever face this is, in the space that the picture is fixed to. */
export const onFace = ({ aN, P }: Print): N => select(aN.y.greaterThan(0.6), P.xz, select(aN.x.greaterThan(aN.z.add(1e-3)), P.zy, P.xy)).toVar();

/** What is near a corner gets less light. `open`: added to the distances, for sides without a wall. */
export function corners({ W, aN, albedo }: Print, lo: V3, hi: V3, reach = 1.6, least = 0.42, open?: N) {
  let near = min(W.sub(vec3(...lo)), vec3(...hi).sub(W)).add(step(0.5, aN).mul(99)); if (open) near = near.add(open);
  const d = smoothstep(-0.2, reach, near).oneMinus().mul(1 - least).oneMinus().toVar(); albedo.mulAssign(d.x.mul(d.y).mul(d.z));
}

/** Changes the colour of the paint. */
export type Coat = (coat: N, p: Print) => void;
export interface Plates { coat?: Coat; wide: number; high: number; low: number; frame?: number; rust?: number; chips?: number; gloss?: number; deck?: number }
/**
 * Ship's plate under many coats of paint: welded from plates of `wide` by `high` starting at `low`, pulled in a little between the frames,
 * glossy with brush marks, chipped where things hit it, with rust that starts at seams and runs down.
 */
export function steel(p: Print, { coat: paint, wide, high, low, frame = 1, rust = 1, chips = 1, gloss = 0.34, deck = low }: Plates) {
  const { albedo, rough, metal, shade, W, aN, tint } = p, lies = aN.y.greaterThan(0.6), alongZ = aN.x.greaterThan(aN.z.add(1e-3));
  const h = select(alongZ, W.z, W.x).toVar(), q = select(lies, W.xz, vec2(h, W.y)).toVar(), along = select(alongZ.and(lies.not()), vec3(0, 0, 1), vec3(1, 0, 0)).toVar(), upward = select(lies, vec3(0, 0, 1), vec3(0, 1, 0)).toVar();
  const mid = worn(q.mul(0.13).add(0.3)).toVar(), fine = worn(q.mul(0.9)).toVar(), tiny = worn(q.mul(5.3).add(0.7)).toVar(), wet = fwidth(q.x).add(fwidth(q.y)).toVar();
  const light = lightOf(p).toVar(), coat = vec3(tint).toVar(); paint?.(coat, p);
  albedo.assign(coat.mul(mix(1, clamp(light, 0.6, 1.3), 0.25)).mul(mid.mul(0.28).add(0.86))); metal.assign(0); p.lean.mulAssign(0.12); shade.assign(mix(1, shade, 0.4));
  const lean = vec2(sin(h.mul(6.2832 / frame)).mul(0.045), sin(q.y.mul(6.2832 / 0.68)).mul(0.03)).mul(mid.mul(1.4).add(0.3)).add(vec2(worn(q.mul(vec2(3.1, 0.7))), worn(q.mul(1.9).add(0.5))).sub(0.5).mul(0.05)).toVar();
  rough.assign(mid.sub(0.5).mul(0.3).add(tiny.sub(0.5).mul(0.14)).add(gloss));
  // Seams.
  const row = floor(q.y.sub(low).div(high)).toVar(), dy = q.y.sub(low).sub(row.mul(high)).toVar(), up = dy.oneMinus().add(high - 1).toVar(), x = q.x.div(wide).add(mod(row, 2).mul(0.37)), off = fract(x).sub(0.5).mul(wide).toVar(), dx = abs(off).oneMinus().add(0.5 * wide - 1).mul(sign(off)).toVar();
  const sy = select(dy.lessThanEqual(up), dy, up.negate()).toVar(), ny = smoothstep(0.012, wet.add(0.016), abs(sy)).oneMinus().toVar(), nx = smoothstep(0.012, wet.add(0.016), abs(dx)).oneMinus().toVar(), clear = smoothstep(0.004, 0.012, wet).oneMinus();
  lean.y.subAssign(ny.mul(clamp(sy.div(0.014), -1, 1)).mul(0.8)); lean.x.subAssign(nx.mul(clamp(dx.div(0.014), -1, 1)).mul(0.8)); lean.addAssign(vec2(ny.mul(sin(q.x.mul(420))), nx.mul(sin(q.y.mul(420)))).mul(clear).mul(0.28));
  less(shade, max(ramp(0.05, 0.014, abs(sy)), ramp(0.05, 0.014, abs(dx))).mul(0.3));
  // Old doubler plates: a few squares of newer paint.
  const size = vec2(3.7, 2.3), cell = floor(q.div(size)).toVar(), rnd = fract(sin(vec2(dot(cell, vec2(12.7, 78.2)), dot(cell, vec2(39.3, 11.1)))).mul(43758.5)).toVar(), from = fract(q.div(size)).mul(size).sub(vec2(1, 0.7)).sub(rnd).toVar();
  If(rnd.x.greaterThan(0.62).and(aN.y.lessThan(0.6)), () => {
    const e = vec2(0.35, 0.28).add(rnd.yx.mul(0.35)).sub(abs(from)).toVar(), d = min(e.x, e.y).toVar(), rim = ramp(0.02, 0.006, abs(d)).toVar();
    albedo.mulAssign(step(0, d).mul(0.09).add(1)); less(shade, rim.mul(0.45)); lean.addAssign(sign(from).mul(vec2(step(e.x, e.y), step(e.y, e.x))).mul(rim).mul(0.35));
  });
  // Hands, shoulders and boots.
  const over = W.y.sub(deck).toVar(), touched = worn(q.mul(0.47).add(0.11)).toVar(), kicked = worn(vec2(q.x.mul(0.33), q.y.mul(2.6))).toVar();
  If(aN.y.lessThan(0.6), () => {
    const hands = smoothstep(0.5, 0.72, touched.mul(0.55).add(tiny.mul(0.45))).mul(smoothstep(0.7, 1.1, over)).mul(ramp(2.3, 1.6, over)).toVar(); less(albedo, hands.mul(0.45)); rough.addAssign(hands.mul(0.22));
    less(albedo, smoothstep(0.52, 0.66, kicked).mul(ramp(0.75, 0.2, over)).mul(0.6)); albedo.mulAssign(smoothstep(0, 0.5, over.add(mid.mul(0.3))).mul(0.45).add(0.55));
  });
  // Chips down to red lead and rust.
  const near = max(ramp(0.35, 0, abs(sy)), ramp(0.25, 0, abs(dx))), c = fine.mul(0.45).add(tiny.mul(0.4)).add(mid.mul(0.25)).toVar(), rim = near.mul(-0.055).sub(ramp(0.9, 0.1, over).mul(0.05)).add(0.785 - 0.05 * chips).toVar(), chip = smoothstep(rim, rim.add(0.012).add(wet), c).toVar(), lip = smoothstep(rim.sub(0.03), rim, c).sub(chip).toVar();
  blend(albedo, albedo.mul(1.35), lip.mul(0.5)); blend(albedo, mix(vec3(0.16, 0.05, 0.028), vec3(0.055, 0.026, 0.016), smoothstep(rim.add(0.02), rim.add(0.07), c)), chip); blend(rough, 0.85, chip); lean.subAssign(lip.mul(0.25));
  // Rust weeps from the seams and from the chips on them.
  const source = worn(vec2(q.x.mul(0.21), row.mul(0.37))).mul(0.55).add(worn(vec2(q.x.mul(1.3), row.mul(0.71))).mul(0.55)).toVar(), run = worn(vec2(q.x.mul(2.1), q.y.mul(0.05).add(row.mul(0.3)))).toVar(), broad = worn(vec2(q.x.mul(7), q.y.mul(0.11))).toVar();
  If(aN.y.lessThan(0.6), () => {
    const src = smoothstep(0.66 - 0.12 * rust, 0.86, source).toVar(), far = src.mul(run.mul(run).mul(2.2).add(0.35)), weep = clamp(src.mul(smoothstep(0, far, up).oneMinus()).mul(smoothstep(0.32, 0.62, run.mul(0.6).add(broad.mul(0.5)))).mul(rust * 1.5), 0, 1).toVar();
    blend(albedo, albedo.mul(vec3(0.72, 0.42, 0.24)).add(vec3(0.025, 0.008, 0)), weep.mul(0.85)); blend(albedo, vec3(0.13, 0.05, 0.022), weep.mul(ramp(0.35, 0.02, up)).mul(0.8)); blend(rough, 0.75, weep.mul(0.8));
  });
  p.lean.addAssign(along.mul(lean.x).add(upward.mul(lean.y)));
}

/** Painted panels of 1.2 m with narrow strips between them, for rooms where people live; darker below the handrail, scuffed by boots, yellowed by smoke above. `where`: only there. */
export function cabin({ albedo, rough, metal, shade, lean, W, aN }: Print, where?: N) {
  const alongZ = aN.x.greaterThan(aN.z.add(1e-3)), c = vec2(select(alongZ, W.z, W.x), W.y).toVar(), cx = dFdx(c).toVar(), cy = dFdy(c).toVar(), w = fwidth(c.x).toVar(), read = (k: N, o = 0) => wear.sample(c.mul(k).add(o)).grad(cx.mul(k), cy.mul(k)).r;
  const panels = () => {
    const y = W.y, side = fract(c.x.div(1.2)).sub(0.5).toVar(), e = abs(side).mul(1.2).toVar(), a = read(0.21).toVar(), d = read(2.9).toVar(), f = read(9).toVar();
    albedo.assign(vec3(0.402, 0.413, 0.371).mul(a.mul(0.14).add(d.mul(0.05)).add(0.88))); metal.assign(0); lean.mulAssign(0.1); rough.assign(d.sub(0.5).mul(0.2).add(0.42)); shade.assign(1);
    less(albedo, smoothstep(w.negate().add(0.572), 0.576, e).mul(0.3)); lean.addAssign(select(alongZ, vec3(0, 0, 1), vec3(1, 0, 0)).mul(ramp(0.58, 0.572, e)).mul(smoothstep(0.56, 0.572, e)).mul(sign(side)).mul(0.7));
    less(albedo, smoothstep(0.006, w.add(0.008), length(vec2(e.sub(0.588), fract(y.div(0.42)).sub(0.5).mul(0.42)))).oneMinus().mul(0.5));
    blend(albedo, albedo.mul(vec3(0.9, 0.82, 0.64)), smoothstep(19.2, 20.4, y.add(a.sub(0.5).mul(1.5))).mul(0.7));
    less(albedo, smoothstep(0.52, 0.72, read(0.5, 0.1).mul(0.5).add(d.mul(0.5))).mul(smoothstep(17.9, 18.2, y)).mul(ramp(19.4, 18.7, y)).mul(0.35));
    If(y.lessThan(18.02), () => {
      albedo.assign(vec3(0.075, 0.1, 0.1).mul(a.mul(0.4).add(0.8))); rough.assign(d.mul(0.2).add(0.36));
      blend(albedo, vec3(0.012), smoothstep(0.56, 0.66, read(vec2(0.35, 2.4)).mul(0.8).add(f.mul(0.2))).mul(ramp(17.8, 17.2, y)).mul(0.5)); blend(albedo, vec3(0.2, 0.19, 0.17), smoothstep(0.75, 0.77, d.mul(0.5).add(f.mul(0.5))));
    });
    If(y.lessThan(17.12), () => { albedo.assign(vec3(0.012)); rough.assign(0.4); });
  };
  if (where) If(where, panels); else panels();
}

/** White frost and damp above a height, thickest in corners and on bolts. */
export function frost({ albedo, rough, metal, lean, W, aN }: Print, mask: N) {
  const alongZ = aN.x.greaterThan(aN.z.add(1e-3)), c = select(alongZ, W.zy, W.xy).toVar(), a = worn(c.mul(0.35)), b = worn(c.mul(1.3)).mul(0.65).add(worn(c.yx.mul(3.1)).mul(0.35)).toVar(), k = smoothstep(0.35, 0.75, mask.add(a.sub(0.5).mul(0.9)).add(b.sub(0.5).mul(0.45))).toVar();
  blend(albedo, vec3(0.5, 0.58, 0.64).mul(b.mul(0.9).add(0.45)), k.mul(0.8)); blend(rough, b.mul(0.4).add(0.55), k); lean.addAssign(vec3(k.mul(b.sub(0.5)).mul(0.7))); less(metal, k);
}

/** Black and yellow stripes, scraped off by use, where `mask` is above zero. `W`: the place they are fixed to, if not the world. */
export function stripes({ albedo, rough, metal, aN, W: world }: Print, mask: N, W: N = world) {
  const s = W.x.add(W.y).add(W.z).mul(1.9).toVar(), w = fwidth(s).add(0.02).toVar(), t = abs(fract(s).sub(0.5)).sub(0.25), c = select(aN.y.greaterThan(0.6), W.xz, select(aN.x.greaterThan(aN.z.add(1e-3)), W.zy, W.xy)).toVar(), b = worn(c.mul(3.1)).toVar(), m = clamp(mask, 0, 1).mul(ramp(0.63, 0.57, worn(c.mul(0.37)).mul(0.6).add(b.mul(0.4)))).toVar();
  blend(albedo, mix(vec3(0.014), vec3(0.42, 0.26, 0.03), smoothstep(w.negate(), w, t)).mul(b.mul(0.7).add(0.65)), m.mul(0.94)); blend(rough, 0.45, m); less(metal, m);
}
