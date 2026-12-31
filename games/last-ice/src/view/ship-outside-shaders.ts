import { packed } from './nature-cook';
import type { Extra, Print } from './photos';
import { own, type Skin } from './solid';
import { abs, attribute, cameraPosition, clamp, cross, dFdx, dFdy, dot, exp, float, floor, Fn, fract, fwidth, If, length, max, min, mix, mod, normalGeometry, normalize, positionGeometry, select, sign, sin, smoothstep, sqrt, step, uniform, uv, vec2, vec3, type N } from './tsl';

/** Deck floods: place and strength. Their light on the ship herself is painted into her materials, because only a few real lamps shine at a time. */
export const FLOODS = [[-7.9, 16.4, 10.6, 34], [7.9, 16.4, 10.6, 34], [-6.3, 18, 43.6, 13], [6.3, 18, 43.6, 13], [0, 24.6, 26, 40], [0, 13.9, 2.6, 12], [-8.2, 12.4, 64, 9], [8.2, 12.4, 64, 9], [0, 12.4, 73.4, 14], [0, 24.6, 57, 14]] as const;
/** Metres between the lamps along her side. */
export const LAMPS_EVERY = 13;
/** Her power, 0 to 1, and the clock, for everything that is painted on her. */
export const POWER = uniform(1), CLOCK = uniform(0);

const square = (x: N): N => { const v = x.toVar(); return v.mul(v); };
/** How far `x` is from the nearest of the marks that stand `p` apart. */
const every = (x: N, p: number): N => abs(fract(x.div(p).add(0.5)).sub(0.5)).mul(p);

// What the lamps throw on her, for every material and for the ice.
const LAMP = [1, 0.74, 0.45] as const;
const wash: (at: N, out: N) => N = Fn(([at, out]: N[]) => {
  const sum = float(0).toVar();
  for (const [x, y, z, power] of FLOODS) { const d = vec3(x, y, z).sub(at).toVar(), r = dot(d, d).toVar(); sum.addAssign(max(dot(out, d), 0).div(sqrt(r)).mul(power).div(r.add(9))); }
  return vec3(...LAMP).mul(sum).mul(POWER).mul(0.42);
}).setLayout({ name: 'shipWash', type: 'vec3', inputs: [{ name: 'at', type: 'vec3' }, { name: 'way', type: 'vec3' }] });
/** Lamps under the deck's edge throw cones down her side. */
const cones = (W: N): N => {
  const a = every(W.z.sub(5.5), LAMPS_EVERY), d = max(float(8.2).sub(W.y), 0).add(0.35).toVar(), lit = step(W.y, 8.35).mul(exp(square(a.div(d.mul(0.62).add(0.35))).negate())).mul(1.05).div(d.mul(0.55).add(0.9).add(d.mul(d).mul(0.06)));
  return vec3(...LAMP).mul(POWER).mul(select(W.z.lessThan(0.5).or(abs(W.x).lessThan(8.7)), 0, lit));
};
/** The light of the painted lamps on ice, and on letters. */
export const ON_ICE: Skin = ({ color, glow, W, N }) => { glow.addAssign(color.rgb.mul(wash(W, N).add(cones(W)).mul(0.8))); };
export const ON_SIGNS: Skin = ({ color, glow, W, N }) => { glow.addAssign(color.rgb.mul(wash(W, N).add(cones(W)))); };

/** A line of half width `w` around d = 0 that fades out instead of flickering when it is thinner than a pixel; `px` is the size of a pixel in metres. */
const lineP = (d: N, w: N, px: N): N => clamp(float(w).sub(abs(d)).div(px).add(0.5), 0, 1).mul(min(1, float(w).mul(2).div(px)));
const luck = (c: N): N => fract(sin(dot(c, vec2(127.1, 311.7))).mul(43758.5453));
const picture = (name: string) => (at: N): N => own(name, 'texture').sample(at), noise = picture('noise'), peel = picture('peel'), peelN = picture('peelN'), rustC = picture('rustC');
const N1 = (p: N): N => noise(p).r;
/** The same without its small shapes. */
const S1 = (p: N): N => noise(p).bias(3.6).r;
/** How rusty the photographed flaking paint is there. */
const flaked = (c: N): N => smoothstep(0.16, 0.42, c.r.sub(c.b).div(c.r.add(c.g).add(c.b).add(0.004)));
/** Rust that runs down from a point in thin threads: `ds` beside it, `dy` below it. */
const runs = (q: N, ds: N, dy: N, wide: number, len: N): N => {
  const t = clamp(dy.div(len), 0, 1).toVar(), threads = N1(vec2(q.x.mul(1.9), q.y.mul(0.045))).mul(0.7).add(N1(vec2(q.x.mul(5.3), q.y.mul(0.11))).mul(0.3)).add(exp(t.mul(-6)).mul(0.16));
  return smoothstep(wide * 0.1, t.mul(0.75).add(0.55).mul(wide), abs(ds)).oneMinus().mul(smoothstep(t.mul(0.3).add(0.28), t.mul(0.12).add(0.62), threads)).mul(t.oneMinus()).mul(smoothstep(0, 0.03, dy));
};
/** Single long scratches, each a little bent, none like the next. x: the groove, y: paint pushed up beside it. */
const scratch = (at: N, a: number, row: number, len: number, wide: number, many: N, px: N): N => {
  const c = Math.cos(a), e = Math.sin(a), q = vec2(at.x.mul(c).add(at.y.mul(e)), at.y.mul(c).sub(at.x.mul(e))).toVar(), r = floor(q.y.div(row)).toVar(), o = q.x.add(luck(vec2(r, 7)).mul(len * 5)).toVar(), k = floor(o.div(len)).toVar(), h = luck(vec2(r, k)).toVar(), t = o.div(len).sub(k).toVar();
  const d = q.y.div(row).sub(r).sub(0.5).sub(luck(vec2(k, r.add(3))).sub(0.5).mul(0.5)).mul(row).add(square(t.sub(0.5)).mul(luck(vec2(k.add(5), r)).sub(0.5)).mul(row * 0.9)).toVar();
  const tip = smoothstep(0, 0.3, t).mul(smoothstep(min(h.div(max(many, 1e-4)), 1).mul(0.4).add(0.55), 1, t).oneMinus()).toVar(), w = luck(vec2(r.add(1), k)).mul(1.2).add(0.4).mul(wide).mul(tip).mul(sin(o.mul(9)).mul(0.4).add(0.6)).toVar();
  return vec2(lineP(d, w, px), lineP(d.sub(w.mul(1.8)), w.mul(0.9), px)).mul(step(0.02, tip)).mul(step(h, many));
};
/** Bead of a weld, laid by hand: `d` across, `along` the ripples along it. */
const bead = (d: N, along: N, w: number): N => exp(d.mul(d).negate().div(w * w)).mul(sin(along.mul(210)).mul(0.28).add(0.72));

/** The hull below the deck. Its picture is read along her skin, so nothing breaks where she turns: P.z is the way along it and P.y the height. The attribute `skin` points along the skin and holds that way. */
export const HULL: Extra = Object.assign(({ albedo, rough, metal, lean, glow, P, W }: Print) => {
  const s = P.z.toVar(), y = P.y.toVar(), q = vec2(s.add(select(W.x.greaterThan(0), 0, 43.7)), y).toVar(), T = normalize(attribute('skin', 'vec4').xyz).toVar(), O = normalize(normalGeometry).toVar(), px = length(fwidth(q)).mul(0.7).add(1e-5).toVar(), near = smoothstep(0.006, 0.03, px).oneMinus().toVar(), n0 = N1(q.mul(0.0131).add(0.7)).toVar();
  const n1 = N1(q.mul(0.043)).toVar(), n2 = N1(vec2(q.x.mul(0.8), y.mul(0.07))).toVar(), n4 = N1(q.mul(0.37)).toVar(), n5 = N1(q.mul(1.7).add(0.2)).toVar(), nv = N1(vec2(q.x.mul(0.21), y.mul(0.018)).add(0.4)), row = floor(y.div(1.9)).toVar(), butt = every(q.x.add(row.mul(3.1)), 7.6).toVar(), lap = every(y, 1.9).toVar();
  const cell = floor(q.x.add(row.mul(3.1)).div(7.6).add(0.5)), rustPic = rustC(q.mul(0.45)).rgb.mul(1.5), pA = peel(q.mul(0.31)).rgb, pB = peel(vec2(q.x.negate(), q.y).mul(0.113).add(0.37)).rgb, fa = flaked(pA).toVar(), fb = flaked(pB).toVar(), bow = smoothstep(-6, 1, s).oneMinus().toVar(), edge = n4.sub(0.5).mul(0.05).add(2.35).toVar();
  const belt = smoothstep(0.6, bow.mul(2).add(3.4), y.add(n1.sub(0.5).mul(3)).add(n0.sub(0.5).mul(2))).oneMinus().toVar();
  // The top coat: red that sun and salt have turned chalky, plate by plate, with patches rolled over old damage.
  const fresh = luck(vec2(row, cell)); albedo.mulAssign(n1.mul(0.5).add(0.6).mul(mix(0.8, 1.12, fresh))); albedo.assign(mix(albedo, vec3(0.34, 0.15, 0.115).mul(n1.mul(0.5).add(0.75)), smoothstep(0.42, 0.66, nv.mul(0.65).add(n0.mul(0.35))).mul(0.5)));
  const pc = floor(q.div(vec2(3.7, 1.27))), pf = fract(q.div(vec2(3.7, 1.27))).add(n4.sub(0.5).mul(0.05)).toVar(), roll = step(luck(pc.add(9)), 0.16).mul(smoothstep(0.12, 0.135, pf.x)).mul(smoothstep(0.93, 0.95, pf.x).oneMinus()).mul(smoothstep(0.2, 0.22, pf.y)).mul(smoothstep(0.84, 0.86, pf.y).oneMinus());
  albedo.assign(mix(albedo, vec3(0.15, 0.036, 0.026).mul(n5.mul(0.5).add(0.8)), roll.mul(0.8)));
  // Below the ice line she is black; the line itself is a painted stripe, worn off in places.
  const tar = smoothstep(edge.sub(px), edge.add(px), y).oneMinus(); albedo.assign(mix(albedo, vec3(0.026, 0.028, 0.031).mul(n1.mul(0.9).add(0.55).add(n5.mul(0.3))), tar)); albedo.assign(mix(albedo, vec3(0.5, 0.48, 0.43).mul(n1.mul(0.6).add(0.6)), lineP(y.sub(edge).sub(0.07), 0.07, px).mul(smoothstep(0.46, 0.6, n1.mul(0.4).add(n4.mul(0.6))).oneMinus()).mul(0.85)));
  // Where the paint has gone: along welds, in the belt, in fields that grow from old wounds.
  const field = smoothstep(0.5, 0.7, n0.mul(0.45).add(n1.mul(0.55))), wound = belt.mul(0.5).add(field.mul(0.5)).add(exp(lap.negate().mul(9)).mul(n2.mul(0.4).add(0.2))).add(exp(butt.negate().mul(9)).mul(0.3).mul(n4)).add(bow.mul(0.12)).add(n4.sub(0.5).mul(0.7)).toVar(), gone = max(fa.mul(smoothstep(0.42, 0.62, wound)), fb.mul(smoothstep(0.62, 0.85, wound))).toVar(), lip = clamp(max(fa.mul(smoothstep(0.3, 0.5, wound)), fb.mul(smoothstep(0.5, 0.72, wound))).sub(gone), 0, 1).toVar();
  albedo.assign(mix(albedo, vec3(0.2, 0.16, 0.13).mul(n5.mul(0.6).add(0.7)), lip.mul(0.35))); const rusty = mix(rustPic, vec3(0.115, 0.034, 0.013), 0.45).mul(n4.mul(0.8).add(0.55)).toVar(); albedo.assign(mix(albedo, rusty, gone)); rough.assign(mix(rough, 0.92, gone)); metal.mulAssign(gone.oneMinus());
  const pn = peelN(q.mul(0.31)).xy.mul(2).sub(1).toVar(); lean.assign(mix(lean, vec3(0, pn.y, pn.x).mul(1.3), max(gone, lip).mul(0.9)));
  // Ice has ground the belt down to steel that shines and blooms with fresh rust.
  const bare = belt.mul(smoothstep(0.52, 0.66, n4.mul(0.42).add(N1(q.mul(vec2(0.11, 0.23)).add(0.6)).mul(0.58)).add(belt.mul(0.1)))).mul(fa.mul(0.8).oneMinus()).toVar(), bright = vec3(0.24, 0.245, 0.245).mul(N1(vec2(q.x.mul(0.35), y.mul(4.1))).mul(0.7).add(0.6)).toVar();
  bright.assign(mix(bright, vec3(0.2, 0.085, 0.035), smoothstep(0.45, 0.7, n1.mul(0.5).add(n5.mul(0.5))).mul(0.7))); albedo.assign(mix(albedo, bright, bare.mul(0.8))); metal.assign(mix(metal, 0.7, bare.mul(0.8))); rough.assign(mix(rough, n5.mul(0.3).add(0.36), bare));
  // Grooves of single floes: rare and long, denser towards the ice.
  const low = smoothstep(0.5, 6.5, y).oneMinus().mul(bow.mul(0.5).add(0.5)).toVar(), cut = scratch(q, 0.05, 0.62, 3.4, 0.011, low.mul(0.16).add(0.12), px).add(scratch(q, -0.09, 0.9, 5.2, 0.015, low.mul(0.14).add(0.06), px)).add(scratch(q, 0.2, 1.5, 1.9, 0.008, low.mul(0.05).add(0.08), px)).add(scratch(q.add(3.3), -0.03, 0.21, 1.3, 0.004, low.mul(0.2), px)).toVar();
  cut.assign(min(cut, 1).mul(bare.mul(0.5).oneMinus())); albedo.assign(mix(albedo, mix(vec3(0.3, 0.3, 0.29), rusty.mul(1.2), smoothstep(0.35, 0.6, n4)), cut.x.mul(0.85))); metal.assign(mix(metal, 0.5, cut.x)); lean.y.addAssign(cut.y.sub(cut.x.mul(0.6)).mul(0.6).mul(near));
  // Water from the scuppers, the ports, the anchor and out of every lap carries rust down.
  const run = runs(q, every(s, 7), float(8.45).sub(y), 0.34, luck(vec2(floor(s.div(7).add(0.5)), 3)).mul(4.5).add(2.2)).add(runs(q, every(s.sub(3), 6), float(5.14).sub(y), 0.27, luck(vec2(floor(s.sub(3).div(6).add(0.5)), 8)).mul(1.7).add(0.9)).mul(0.8)).add(smoothstep(8.2, 8.95, y).mul(smoothstep(0.42, 0.62, n4)).mul(0.5)).toVar();
  run.addAssign(select(s.lessThan(-3.2).and(s.greaterThan(-7.4)), runs(q, max(abs(s.add(5.3)).sub(0.6), 0).mul(0.5), float(4.75).sub(y), 0.35, 4.6).mul(1.3), 0).add(smoothstep(0.36, 0.6, n2).mul(exp(fract(y.div(1.9).oneMinus()).negate().mul(3))).mul(smoothstep(0.48, 0.66, n1)).mul(0.8)));
  run.assign(clamp(run, 0, 1).mul(n5.mul(0.45).add(0.55))); albedo.assign(mix(albedo, vec3(0.15, 0.05, 0.018), run.mul(0.8))); rough.assign(mix(rough, 0.85, run.mul(0.7))); metal.mulAssign(run.oneMinus());
  // Dried salt in pale veils, soot above, rime where spray has frozen on.
  const salt = smoothstep(0.52, 0.74, N1(vec2(q.x.mul(0.55), y.mul(0.03)).add(0.15)).mul(0.7).add(n4.mul(0.3))).mul(smoothstep(5, 8.8, y).oneMinus()); albedo.assign(mix(albedo, vec3(0.42, 0.43, 0.43), salt.mul(0.2))); albedo.mulAssign(smoothstep(0.5, 0.75, n2).mul(0.3).mul(smoothstep(3, 8, y)).oneMinus());
  const rime = smoothstep(0.5, 1, smoothstep(0.1, bow.mul(1.2).add(2.9), y).oneMinus().mul(0.8).add(n1.sub(0.5)).add(n4.sub(0.5).mul(0.4)).add(n5.sub(0.5).mul(0.25)).add(0.04)).toVar(), grit = noise(q.mul(3.1)).b.toVar();
  rime.assign(max(rime.mul(smoothstep(0.3, 0.6, n5.add(grit.mul(0.2))).mul(0.55).add(0.45)), smoothstep(0, 0.05, lap).oneMinus().mul(step(fract(y.div(1.9)), 0.5)).mul(smoothstep(0.45, 0.6, n4)).mul(0.7))); albedo.assign(mix(albedo, vec3(0.5, 0.57, 0.63).mul(grit.mul(0.3).add(0.8)), rime.mul(0.62)));
  metal.mulAssign(rime.oneMinus()); rough.assign(mix(rough, 0.75, rime)); lean.mulAssign(rime.mul(0.7).oneMinus()); lean.yz.addAssign(vec2(N1(q.mul(0.9)), N1(q.mul(0.9).add(0.5))).sub(0.5).mul(rime).mul(0.5));
  // Welds: beads along the laps and butts.
  const hy = every(y, 1.9).toVar(), side2 = sign(fract(y.div(1.9).add(0.5)).sub(0.5)), bx = fract(q.x.add(row.mul(3.1)).div(7.6).add(0.5)).sub(0.5); lean.y.addAssign(side2.mul(bead(hy, q.x, 0.016)).mul(hy).mul(46).mul(near)); lean.z.addAssign(sign(bx).mul(bead(butt, y, 0.014)).mul(butt).mul(46).mul(near)); albedo.mulAssign(max(lineP(hy, 0.02, px), lineP(butt, 0.013, px).mul(0.75)).mul(0.55).oneMinus());
  lean.assign(T.mul(lean.z).add(vec3(0, lean.y, 0))); glow.assign(albedo.mul(wash(W, O).mul(0.8).add(cones(W))));
}, { place: (): [N, N] => [vec3(9, positionGeometry.y, attribute('skin', 'vec4').w), vec3(1, 0, 0)] });

/** The bridge building: off-white. What runs down it starts at real things: windows, bolts, pipes and gutters mark `grime` (see Grime). */
export const HOUSE: Extra = ({ albedo, rough, metal, shade, lean, glow, P, Q, aN, W, grain }) => {
  // Floors and ceilings point neither way: the small step keeps rounding from choosing for them.
  const side = aN.x.greaterThan(aN.z.add(1e-3)).toVar(), s = select(side, P.z, P.x).toVar(), y = P.y.toVar(), along = select(side, vec3(0, 0, 1), vec3(1, 0, 0)).toVar(), q = vec2(s.add(select(side, sign(Q.x).mul(17), sign(Q.z).mul(31))), y).toVar(), px = length(fwidth(q)).mul(0.7).add(1e-5).toVar(), near = smoothstep(0.006, 0.03, px).oneMinus().toVar(), n0 = N1(q.mul(0.017).add(0.2)).toVar(), n1 = N1(q.mul(0.043)).toVar(), n2 = N1(vec2(q.x.mul(0.8), y.mul(0.07))).toVar(), n4 = N1(q.mul(0.37)).toVar(), n5 = N1(q.mul(1.7)).toVar();
  // Inside a branch the card cannot see how small a picture gets, so that is worked out before.
  const qx = dFdx(q).toVar(), qy = dFdy(q).toVar(), px2 = dFdx(P.xz).toVar(), py2 = dFdy(P.xz).toVar(), tileX = every(P.x, 2.4).toVar(), tileZ = every(P.z, 3).toVar(), wideX = fwidth(tileX).add(1e-5).toVar(), wideZ = fwidth(tileZ).add(1e-5).toVar(), drift = S1(P.xz.mul(0.16).add(0.3)).toVar();
  const wall = (name: string, k: N, o = 0): N => own(name, 'texture').sample(q.mul(k).add(o)).grad(qx.mul(k), qy.mul(k)), flat = (name: string, k: number): N => own(name, 'texture').sample(P.xz.mul(k)).grad(px2.mul(k), py2.mul(k));
  If(Q.y.greaterThan(0.6), () => { const t = flat('noise', 0.31).r.toVar(); albedo.assign(mix(vec3(0.045, 0.085, 0.07), vec3(0.15, 0.06, 0.035), smoothstep(0.52, 0.66, t.mul(0.6).add(grain.mul(0.4))))); albedo.mulAssign(max(lineP(tileX, 0.012, wideX), lineP(tileZ, 0.012, wideZ)).mul(0.5).oneMinus());
    const warm = smoothstep(2, 7.5, length(W.xz.sub(vec2(0, 62)))).oneMinus().mul(step(20.5, W.y)).toVar(); albedo.mulAssign(warm.mul(0.7).oneMinus());
    const path = select(W.y.lessThan(18), exp(square(W.x.add(sin(W.z.mul(1.3)).mul(0.35)).div(0.75)).negate()), 0), base = drift.mul(0.7).add(t.mul(0.12)).add(flat('noise', 1.9).r.mul(0.14)).add(smoothstep(1.5, 4, abs(W.x)).mul(0.06)), lies = smoothstep(0.42, 0.56, base.sub(warm.mul(0.4)).sub(path.mul(0.16)).add(0.03)).toVar();
    albedo.assign(mix(albedo, vec3(0.66, 0.73, 0.8).mul(t.mul(0.25).add(0.85)), lies)); rough.assign(mix(rough, 0.95, lies)); metal.mulAssign(lies.oneMinus()); lean.assign(mix(lean, vec3(t.sub(0.5), 0, n4.sub(0.5)).mul(0.8), lies));
  }).Else(() => {
    const g = select(side, vec2(P.z.sub(46).div(36.571), select(Q.x.lessThan(0), 0, 0.328125).add(P.y.sub(9).div(36.571))), vec2(P.x.add(7).div(36.571).add(select(Q.z.lessThan(0), 0, 0.390625)), P.y.sub(9).div(36.571).add(0.65625)));
    const grime = select(W.x.greaterThan(7.2).or(W.x.lessThan(-7.2)).or(W.y.greaterThan(21)), vec3(0), own('grime', 'texture').sample(g).grad(qx.div(36.571), qy.div(36.571)).rgb).toVar(), deckY = select(y.lessThan(12), 12, select(y.lessThan(14.6), 14.6, select(y.lessThan(17), 17, 21))).toVar();
    const floorY = select(y.lessThan(12), 9, select(y.lessThan(14.6), 12, select(y.lessThan(17), 14.6, 17))).toVar(), below = deckY.sub(y), plate = vec2(floor(q.x.add(deckY.mul(2.3)).div(3.1)), deckY), buttX = every(q.x.add(deckY.mul(2.3)).add(1.55), 3.1).toVar(), midY = abs(y.sub(floorY).sub(1.35));
    // Thin plates have sunk between their stiffeners, each a little differently.
    const sink = noise(floor(q.div(0.6)).mul(0.137)).level(0).r.mul(0.65).add(0.35).toVar(); lean.addAssign(along.mul(sin(q.x.mul(10.472))).mul(0.05).mul(sink).add(vec3(0, sin(y.sub(floorY).mul(4.6)).mul(0.045).mul(sink), 0)).add(along.mul(wall('noise', 0.23).r.sub(0.5)).add(vec3(0, wall('noise', 0.23, 0.5).r.sub(0.5), 0)).mul(0.1)));
    // Coats of different years.
    albedo.mulAssign(mix(0.86, 1.04, luck(plate)).mul(n1.mul(0.3).add(0.8))); albedo.assign(mix(albedo, albedo.mul(vec3(0.9, 0.84, 0.72)), smoothstep(0.42, 0.62, n0.mul(0.6).add(n1.mul(0.4))).mul(0.8)));
    const pc = floor(q.div(vec2(1.9, 1.1))), pf = fract(q.div(vec2(1.9, 1.1))).add(n5.sub(0.5).mul(0.03)).toVar(), roll = step(luck(pc), 0.14).mul(smoothstep(0.1, 0.12, pf.x)).mul(smoothstep(0.78, 0.8, pf.x).oneMinus()).mul(smoothstep(0.2, 0.22, pf.y)).mul(smoothstep(0.88, 0.9, pf.y).oneMinus());
    albedo.assign(mix(albedo, vec3(0.62, 0.62, 0.58), roll.mul(0.55)));
    const pA = wall('peel', 0.43).rgb, pB = wall('peel', vec2(-0.19, 0.19), 0.3).rgb, fa = flaked(pA), fb = flaked(pB), foot = smoothstep(floorY.add(0.02), floorY.add(0.55), y).oneMinus().toVar();
    const wound = foot.mul(0.36).add(select(y.lessThan(9.6), 0.16, 0)).add(smoothstep(0.55, 0.7, n0.mul(0.4).add(n1.mul(0.6))).mul(0.4)).add(grime.r.mul(0.5)).add(exp(buttX.negate().mul(14)).mul(0.15)).add(n4.sub(0.5).mul(0.45)).toVar(), gone = max(fa.mul(smoothstep(0.42, 0.62, wound)), fb.mul(smoothstep(0.62, 0.85, wound))).toVar();
    const thread = wall('noise', vec2(2.6, 0.09)).r.mul(0.6).add(n5.mul(0.4)).toVar();
    albedo.mulAssign(mix(vec3(1), vec3(0.36, 0.34, 0.31), clamp(grime.g.mul(thread.mul(0.9).add(0.45)), 0, 1))); albedo.mulAssign(mix(vec3(1), vec3(0.6, 0.58, 0.52), smoothstep(0.45, 0.75, n2).mul(0.45))); const run = clamp(grime.r.mul(smoothstep(0.24, 0.6, thread.add(grime.r.mul(0.25)))).mul(1.25), 0, 1).toVar();
    albedo.assign(mix(albedo, mix(vec3(0.3, 0.13, 0.05), vec3(0.11, 0.035, 0.014), grime.r), run.mul(0.85))); rough.assign(mix(rough, 0.85, run)); albedo.assign(mix(albedo, mix(wall('rustC', 0.5).rgb.mul(1.2), vec3(0.12, 0.036, 0.014), 0.5), gone.mul(0.9))); rough.assign(mix(rough, 0.93, gone)); metal.mulAssign(gone.oneMinus());
    const pn = wall('peelN', 0.43).xy.mul(2).sub(1).toVar(); lean.addAssign(along.mul(pn.x).add(vec3(0, pn.y, 0)).mul(gone));
    // Welds, the shade under each deck, and rime: thick on the side where the wind comes from.
    lean.addAssign(along.mul(sign(fract(q.x.add(deckY.mul(2.3)).add(1.55).div(3.1).add(0.5)).sub(0.5))).mul(bead(buttX, y, 0.012)).mul(buttX).mul(40).mul(near)); albedo.mulAssign(lineP(buttX, 0.012, px).mul(0.3).oneMinus().sub(lineP(midY, 0.01, px).mul(0.22))); shade.mulAssign(smoothstep(0, 0.7, below).mul(0.28).add(0.72));
    const lee = select(side, select(Q.x.lessThan(0), 1, 0.25), select(Q.z.lessThan(0), 0.55, 0.2)), grit = wall('noise', 3.1).b, rime = smoothstep(0.52, 0.72, lee.mul(0.34).add(foot.mul(0.22)).add(grime.b.mul(0.7)).add(n1.sub(0.5).mul(0.9)).add(n4.sub(0.5).mul(0.8)).add(n5.sub(0.5).mul(0.5)).add(0.12)).toVar();
    albedo.assign(mix(albedo, vec3(0.62, 0.69, 0.76).mul(grit.mul(0.24).add(0.86)), rime.mul(0.85))); rough.assign(mix(rough, 0.82, rime)); metal.mulAssign(rime.oneMinus()); lean.addAssign(along.mul(wall('noise', 0.9).r.sub(0.5)).add(vec3(0, wall('noise', 0.9, 0.5).r.sub(0.5), 0)).mul(rime).mul(0.8));
    If(abs(W.x).lessThan(6.5).and(W.z.greaterThan(46.05)).and(W.z.lessThan(49)), () => { albedo.mulAssign(0.6); });
  });
  glow.assign(albedo.mul(wash(W, Q)));
};

/** What stands on the deck: from and to along X, from and to along Z. */
const STANDS = [[-8, -5.4, 15, 21], [5.4, 8, 26, 32], [-2.5, 3.5, 16.5, 19.5], [-8, -5.4, 25, 31], [-7, -1, 39.2, 42.2], [-7, 7, 46, 70], [-0.4, 0.4, 5.6, 6.4], [-8.75, -8.25, 9.55, 10.05], [-1.5, 1.5, 34, 37]] as const;
/** Deck paint with grit in it, trodden through to primer and steel; frozen puddles; snow in the lee of what stands on it. The wind blows along +X. */
export const DECK: Extra = ({ albedo, rough, metal, shade, lean, glow, P, W }) => {
  const p = P.xz.toVar(), px = length(fwidth(p)).mul(0.7).add(1e-5).toVar(), near = smoothstep(0.006, 0.03, px).oneMinus().toVar(), n0 = N1(p.mul(0.0137).add(0.6)), n1 = N1(p.mul(0.041)).toVar(), n2 = N1(p.mul(0.19).add(0.4)).toVar(), n4 = N1(p.mul(0.83)).toVar(), n5 = N1(p.mul(2.9)).toVar(), grit = noise(p.mul(9)).b.toVar(), grit2 = noise(p.mul(4.3)).b;
  const lane3 = floor(p.x.add(0.75).div(3)), sx = every(p.x.sub(0.75), 3).toVar(), oz = p.y.add(lane3.mul(2.3)).toVar(), sz = every(oz, 7.5).toVar(), seam = max(lineP(sx, 0.012, px), lineP(sz, 0.012, px)), plate = vec2(floor(p.x.sub(0.75).div(3).add(0.5)), floor(oz.div(7.5).add(0.5))).toVar();
  // Each plate has settled a little between the beams, so its shine breaks at every weld.
  lean.assign(vec3(sin(p.x.mul(10.472)).mul(0.03).add(luck(plate).sub(0.5).mul(0.03)), 0, sin(p.y.mul(4.2)).mul(0.02).add(luck(plate.add(4)).sub(0.5).mul(0.03))).add(vec3(grit.sub(0.5), 0, grit2.sub(0.5)).mul(0.55).mul(near)));
  albedo.mulAssign(n1.mul(0.6).add(0.55).mul(n2.mul(0.3).add(0.72)).mul(grit.mul(0.36).add(0.82)).mul(mix(0.78, 1.16, luck(plate)))); albedo.assign(mix(albedo, vec3(dot(albedo, vec3(0.45))).mul(vec3(1, 1.02, 1)), smoothstep(0.35, 0.65, n0.mul(0.5).add(n2.mul(0.5))).mul(0.45))); rough.assign(n4.mul(0.15).add(0.8));
  const lane = lineP(abs(p.x).sub(4.75), 0.06, px).mul(step(3, p.y)).mul(step(p.y, 38.6)), hatch = max(abs(p.x).sub(4), abs(p.y.sub(27)).sub(5)).toVar(), band = step(0.36, hatch).mul(step(hatch, 0.95)).toVar(), stripes = band.mul(step(0.5, fract(p.x.add(p.y).mul(0.8)))).toVar(), left = smoothstep(0.5, 0.62, n4.mul(0.5).add(n2.mul(0.3)).add(n5.mul(0.2))).oneMinus().toVar();
  albedo.assign(mix(albedo, vec3(0.44, 0.27, 0.04).mul(n2.mul(0.6).add(0.6)), max(lane, stripes).mul(left).mul(0.9))); If(band.greaterThan(0.5).and(stripes.lessThan(0.5)), () => { albedo.mulAssign(mix(1, 0.35, left)); });
  // Boots and chains have worn it through, most along the ways that people take.
  const walk = exp(square(abs(p.x).sub(4.3).sub(sin(p.y.mul(0.23)).mul(0.4)).div(0.8)).negate()).add(exp(square(p.x.sub(sin(p.y.mul(0.4)).mul(0.9)).div(0.8)).negate()).mul(step(p.y, 16))).add(smoothstep(0.3, 1.7, hatch).oneMinus().mul(step(0, hatch))).add(exp(square(p.y.sub(44.4).sub(sin(p.x.mul(0.5)).mul(0.3)).div(0.7)).negate())).toVar();
  walk.assign(min(walk, 1));
  const pA = peel(p.mul(0.37)).rgb, pB = peel(p.yx.mul(0.14).add(0.2)).rgb, fa = flaked(pA), fb = flaked(pB), use = walk.mul(0.24).add(n2.mul(0.4)).add(n1.mul(0.3)).add(n4.mul(0.2)).add(exp(min(sx, sz).negate().mul(12)).mul(0.12)).toVar(), thin = smoothstep(0.56, 0.8, use), gone = max(fa.mul(smoothstep(0.64, 0.8, use)), fb.mul(smoothstep(0.78, 0.92, use))).toVar();
  albedo.assign(mix(albedo, vec3(0.13, 0.058, 0.042).mul(n4.mul(0.7).add(0.6)), thin.mul(0.5)));
  const rusty = mix(rustC(p.mul(0.5)).rgb, vec3(0.1, 0.034, 0.015), 0.5).mul(n4.mul(0.7).add(0.6)).toVar(), polished = vec3(0.19, 0.19, 0.185).mul(n5.mul(0.8).add(0.6)), shine = walk.mul(smoothstep(0.4, 0.65, n4.mul(0.6).add(n5.mul(0.4)))).toVar(); albedo.assign(mix(albedo, mix(rusty, polished, shine.mul(0.8)), gone.mul(0.92)));
  metal.assign(mix(metal, shine.mul(0.6), gone)); rough.assign(mix(rough, mix(0.93, 0.45, shine), gone)); const pn = peelN(p.mul(0.37)).xy.mul(2).sub(1).toVar(); lean.addAssign(vec3(pn.x, 0, pn.y).mul(gone).mul(0.8)); const drag = scratch(p, 1.2, 1.7, 2.6, 0.008, 0.2, px).add(scratch(p, 0.2, 1.3, 1.6, 0.006, 0.18, px));
  albedo.assign(mix(albedo, vec3(0.26, 0.24, 0.22), min(drag.x, 1).mul(0.6)));
  // Welds stand up from the deck and hold rust.
  albedo.assign(mix(albedo, rusty, max(seam, smoothstep(8.72, 8.98, abs(p.x)).mul(n4)).mul(0.75))); lean.addAssign(vec3(sign(fract(p.x.sub(0.75).div(3).add(0.5)).sub(0.5)).mul(bead(sx, p.y, 0.014)).mul(sx), 0, 0).add(vec3(0, 0, sign(fract(oz.div(7.5).add(0.5)).sub(0.5)).mul(bead(sz, p.x, 0.014)).mul(sz))).mul(48).mul(near));
  // Water that lay in the hollows of the plates and froze: black, smooth, with a white rim and cracks.
  const pool = S1(p.mul(0.063).add(0.71)).mul(0.6).add(S1(p.mul(0.15).add(0.1)).mul(0.4)).add(n2.sub(0.5).mul(0.03)).toVar(), wet = smoothstep(0.545, 0.605, pool.add(n4.sub(0.5).mul(0.03))).toVar(), rim = smoothstep(0.52, 0.57, pool).mul(smoothstep(0.57, 0.62, pool).oneMinus()).mul(n4.mul(0.7).add(0.3)), crackd = smoothstep(0.8, 1, noise(p.mul(0.13).add(S1(p.mul(0.4)).mul(0.05))).g).toVar();
  albedo.assign(mix(albedo, albedo.mul(0.4).add(vec3(0.008, 0.014, 0.018)), wet.mul(0.85))); albedo.assign(mix(albedo, vec3(0.3, 0.37, 0.42), wet.mul(crackd).mul(0.35).add(rim.mul(0.16).mul(grit.mul(0.5).add(0.5))))); rough.assign(mix(rough, crackd.mul(0.25).add(0.1).add(n4.mul(0.14)), wet)); metal.mulAssign(wet.oneMinus());
  lean.assign(mix(lean, vec3(S1(p.mul(0.21)).sub(0.5), 0, S1(p.mul(0.21).add(0.5)).sub(0.5)).mul(0.08), wet.mul(0.92)));
  const drift = float(0).toVar(), close = float(0).toVar();
  for (const [x0, x1, z0, z1] of STANDS) {
    const h = vec2((x1 - x0) / 2, (z1 - z0) / 2), x = (x0 + x1) / 2, z = (z0 + z1) / 2, off = (c: N) => length(max(abs(p.sub(c)).sub(h), 0));
    drift.assign(max(drift, exp(off(vec2(x + 0.55, z)).mul(0.5 * Math.min(1, (x1 - x0) * 0.2) - 1.3)))); close.assign(max(close, exp(off(vec2(x, z)).mul(-2.6))));
  }
  albedo.mulAssign(close.mul(0.4).oneMinus());
  // Snow: tongues that the wind has drawn out, swept thin where people walk, trodden to ice with prints in it.
  const dust = S1(vec2(p.x.mul(0.05).add(0.1), p.y.mul(0.19))).mul(0.75).add(0.125), { fine, wide, lean: rut } = packed(p);
  const depth = drift.mul(0.62).add(dust.mul(0.46)).add(S1(p.mul(0.041)).mul(0.26)).add(n4.mul(0.08)).add(0.025).add(wide.b.sub(0.32).mul(0.24)).add(smoothstep(7.4, 9, p.x).mul(0.14)).add(smoothstep(-6, 9, p.y).oneMinus().mul(0.18)).sub(walk.mul(0.13)).sub(smoothstep(0.2, 1.2, hatch).oneMinus().mul(0.1)).toVar(), high = fine.b.sub(0.32).toVar();
  // It thins out before it ends: ridges and grains still lie where the hollows between them show the steel.
  const lies = smoothstep(0, 1, depth.sub(0.55).mul(11).add(high.mul(2.4)).add(grit.sub(0.5).mul(0.5))).mul(step(0, hatch)).toVar();
  const film = smoothstep(0.34, 0.62, depth.add(grit2.sub(0.5).mul(0.16)).add(high.mul(0.3))).mul(step(0, hatch)).toVar(), trod = lies.mul(smoothstep(0.35, 0.8, walk)).toVar(), way = vec2(p.x.sub(select(abs(p.x).greaterThan(2.6), sign(p.x).mul(sin(p.y.mul(0.23)).mul(0.4).add(4.3)), sin(p.y.mul(0.4)).mul(0.9))), p.y).toVar(), stepN = floor(way.y.div(0.72)).toVar();
  const odd = mod(stepN, 2).mul(2).sub(1), foot = vec2(way.x.sub(odd.mul(0.17)).sub(luck(vec2(stepN, 2)).sub(0.5).mul(0.3)), fract(way.y.div(0.72)).sub(0.5).mul(0.72)).toVar(), sole = min(length(foot.mul(vec2(1, 0.55)).sub(vec2(0, 0.05))).sub(0.062), length(foot.mul(vec2(1, 0.9)).add(vec2(0, 0.12))).sub(0.047));
  const prints = smoothstep(-0.012, 0.012, sole).oneMinus().mul(step(luck(vec2(stepN, floor(p.x.div(3)))), 0.8));
  albedo.assign(mix(albedo, vec3(0.42, 0.48, 0.53), film.mul(0.46).mul(grit.mul(0.65).add(0.35)))); rough.assign(mix(rough, 0.8, film.mul(0.6))); albedo.assign(mix(albedo, mix(mix(vec3(0.5, 0.58, 0.68), vec3(0.7, 0.755, 0.81), smoothstep(0.12, 0.62, wide.b.mul(0.65).add(fine.b.mul(0.35)))).mul(mix(vec3(0.7, 0.81, 0.92), vec3(1), fine.a)).mul(grit.mul(0.1).add(0.95)), vec3(0.4, 0.45, 0.49).mul(n4.mul(0.5).add(0.7)), trod.mul(0.75)), lies));
  albedo.assign(mix(albedo, albedo.mul(0.62), prints.mul(lies).mul(0.8))); rough.assign(mix(rough, mix(0.94, 0.6, trod), lies)); metal.mulAssign(lies.oneMinus());
  lean.assign(mix(lean, rut.add(vec3(grit.sub(0.5), 0, grit2.sub(0.5)).mul(0.16).mul(near)), lies.mul(0.95))); const bank = lies.mul(lies.oneMinus()).mul(4); shade.assign(mix(shade, 1, lies).mul(bank.mul(0.15).oneMinus()));
  glow.assign(albedo.mul(wash(W, vec3(0, 1, 0))));
};

/** Fittings: the same worn paint on everything small, with rust in patches and where water stays, and frost on top. */
export const PARTS: Extra = ({ albedo, rough, metal, glow, P, Q, aN, W }) => {
  const at = select(aN.y.greaterThan(0.6), P.xz, select(aN.x.greaterThan(aN.z), P.zy, P.xy)).toVar(), level = aN.y.greaterThan(0.6).toVar(), n4 = N1(at.mul(0.33)).toVar(), n5 = N1(at.mul(select(level, vec2(0.9), vec2(1.1, 0.13)))).toVar(), n6 = N1(at.mul(2.3)), pA = peel(at.mul(0.61)).rgb; albedo.mulAssign(n5.mul(0.5).add(0.72));
  const rust = flaked(pA).mul(smoothstep(0.52, 0.7, n4.mul(0.62).add(n5.mul(0.42)).add(select(level.and(Q.y.greaterThan(0)), 0.06, 0)))).toVar(); albedo.assign(mix(albedo, mix(rustC(at.mul(0.7)).rgb.mul(1.1), vec3(0.13, 0.042, 0.016), 0.5).mul(n5.add(0.6)), rust.mul(0.85))); rough.assign(mix(rough, 0.92, rust));
  metal.mulAssign(rust.oneMinus()); albedo.mulAssign(mix(vec3(1), vec3(0.42, 0.33, 0.26), smoothstep(0.52, 0.74, n5).mul(select(level, 0.2, 0.55)))); const rime = smoothstep(0.5, 0.8, Q.y.mul(0.55).add(n6.sub(0.5).mul(0.9)).add(n4.sub(0.5).mul(0.7)).sub(0.02).sub(Q.x.mul(0.16))).toVar();
  albedo.assign(mix(albedo, vec3(0.6, 0.67, 0.74), rime.mul(0.75))); rough.assign(mix(rough, 0.85, rime)); metal.mulAssign(rime.oneMinus());
  glow.assign(albedo.mul(wash(W, Q)));
};
export const STRIPES: Extra = (p) => { const { albedo, P, W } = p; albedo.assign(select(W.y.lessThan(10.7).and(fract(W.y.add(P.x).add(P.z).mul(1.1)).lessThan(0.5)).and(N1(vec2(P.x.add(P.z), P.y).mul(0.6)).lessThan(0.6)), mix(vec3(0.02), albedo, 0.12), albedo)); PARTS(p); };

const inBox = (p: N, a: N, b: N): N => step(a.x, p.x).mul(step(p.x, b.x)).mul(step(a.y, p.y)).mul(step(p.y, b.y));
/**
 * Rooms behind glass. Each pane looks into a box: walls, ceiling lamp, furniture, curtains, and now and then somebody who walks by.
 * The whole part of the first coordinate is the kind of room: 0 to 4 cabins, 5 and 6 the bridge, 7 dark.
 */
export const ROOMS: Skin = ({ color, rough, glow, W: at, N }) => {
  const pane = uv(), kind = floor(pane.x.add(1e-4)).toVar(), spot = vec2(fract(pane.x), pane.y).toVar();
  const R = normalize(cross(vec3(0, 1, 0), N)).toVar(), D = normalize(at.sub(cameraPosition)).toVar(), a = dot(at, R).toVar(), w = clamp(abs(dFdx(a)).add(abs(dFdy(a))).div(abs(dFdx(spot.x)).add(abs(dFdy(spot.x))).add(1e-6)), 0.2, 4).toVar(), h = clamp(abs(dFdx(at.y)).add(abs(dFdy(at.y))).div(abs(dFdx(spot.y)).add(abs(dFdy(spot.y))).add(1e-6)), 0.2, 4).toVar();
  const p = spot.sub(0.5).mul(vec2(w, h)).toVar(), id = floor(vec2(a.sub(p.x), at.y.sub(p.y)).mul(1.7).add(0.5)).add(N.xz.mul(7)).toVar(), r1 = luck(id).toVar(), r2 = luck(id.add(3)).toVar(), r3 = luck(id.add(11)).toVar(), d = vec3(dot(D, R), D.y, max(dot(D, N).negate(), 0.05)).toVar(), bridge = kind.greaterThan(4.5).toVar();
  const deep = select(bridge, 4.5, r1.add(2.3)).toVar(), wide = max(w.mul(0.5).add(0.35), select(bridge, 2.6, 1.25)).toVar(), up = select(bridge, 1.35, 1.05).toVar(), down = select(bridge, -1.9, -1.35).toVar(), side = r2.sub(0.5).mul(wide.sub(w.mul(0.5))).toVar(), o = vec3(p.x.add(side), p.y, 0).toVar();
  const t3 = vec3(select(d.x.greaterThan(0), wide.sub(o.x), wide.negate().sub(o.x)).div(select(abs(d.x).lessThan(0.0001), 0.0001, d.x)), select(d.y.greaterThan(0), up.sub(o.y), down.sub(o.y)).div(select(abs(d.y).lessThan(0.0001), 0.0001, d.y)), deep.div(d.z)).toVar(), t = min(t3.x, min(t3.y, t3.z)).toVar(), q = o.add(d.mul(t)).toVar();
  const picture = noise(o.add(d.mul(t3.z)).xy.mul(0.7).add(r1)).r.toVar(), lampAt = vec3(r1.sub(0.5).mul(0.8), up.sub(0.1), deep.mul(r2.mul(0.3).add(0.35))).toVar(), l = lampAt.sub(q).toVar(), lit = float(1).div(dot(l, l).mul(0.95).add(0.7)).toVar(), dimmed = select(kind.equal(7), 0, 1), wall = mix(vec3(0.62, 0.46, 0.28), vec3(0.6, 0.55, 0.44), r3).toVar();
  const c = vec3(0).toVar();
  If(t.equal(t3.y).and(d.y.greaterThan(0)), () => { // The ceiling with its lamp.
    c.assign(mix(wall.mul(0.9).mul(lit), vec3(4.2, 3.4, 2.3), inBox(q.xz.sub(lampAt.xz), vec2(-0.32, -0.07), vec2(0.32, 0.07))));
  }).ElseIf(t.equal(t3.y), () => { c.assign(vec3(0.1, 0.07, 0.05).mul(lit)); }).ElseIf(t.equal(t3.z), () => { // The wall at the back: a door, a picture, a bench.
    const b = q.xy.toVar(), x0 = r1.sub(0.5).mul(1.1).toVar(), x1 = select(x0.greaterThan(0), x0.sub(0.95), x0.add(0.95)).toVar();
    c.assign(wall.mul(mix(1, 0.2, inBox(b, vec2(x0.sub(0.38), down), vec2(x0.add(0.38), 0.62))))); c.mulAssign(smoothstep(0, 0.03, abs(b.y.sub(0.72))).mul(0.25).add(0.75)); c.mulAssign(mix(1, 0.55, step(b.y, -0.4)));
    c.mulAssign(mix(1, 0.7, step(0, sin(b.x.sub(x0).mul(30))).mul(inBox(b, vec2(x0.sub(0.34), down.add(0.2)), vec2(x0.add(0.34), 0.5)))));
    c.assign(mix(c, vec3(0.13, 0.2, 0.24).add(picture.mul(0.25)), inBox(b, vec2(x1.sub(0.25), -0.05), vec2(x1.add(0.25), 0.35)))); c.assign(mix(c, vec3(0.32, 0.12, 0.08), inBox(b, vec2(wide.negate(), down), vec2(wide, down.add(0.55))).mul(step(0.4, r2)))); c.mulAssign(lit);
  }).Else(() => { // The walls at the sides: a cupboard and a shelf.
    const z = q.zy.toVar(), has = step(0.3, r3).toVar(); c.assign(mix(wall.mul(0.8), vec3(0.2, 0.11, 0.06), inBox(z, vec2(0.5, down), vec2(1.7, -0.35)).mul(has)));
    c.assign(mix(c, vec3(0.34, 0.36, 0.38), inBox(z, vec2(0.5, -0.35), vec2(1.7, -0.2)).mul(has))); c.assign(mix(c, vec3(0.16, 0.09, 0.05), inBox(z, vec2(0.3, 0.42), vec2(1.9, 0.5)))); c.mulAssign(lit);
  });
  If(bridge, () => { // Dark, with a desk full of small lights.
    const e = o.add(d.mul(float(1.1).div(d.z))).toVar(), g = vec2(e.x.add(a), e.y).toVar(), k = floor(g.mul(vec2(2.3, 5))), f = fract(g.mul(vec2(2.3, 5))), on = luck(k.add(floor(a.div(3)))).toVar(), led = inBox(f, vec2(0.15, 0.2), vec2(0.8, 0.75)).mul(step(0.55, on)).mul(step(abs(g.y.add(0.5)), 0.2));
    c.assign(mix(c.mul(vec3(0.05, 0.065, 0.06)), vec3(0.006, 0.008, 0.008), step(g.y, -0.62))); c.addAssign(led.mul(mix(vec3(0.05, 0.3, 0.2), select(on.greaterThan(0.85), vec3(0.4, 0.17, 0.03), vec3(0.05, 0.17, 0.3)), step(0.7, on))).mul(0.9));
  });
  // Somebody passes; in most cabins nobody ever does.
  If(r3.greaterThan(0.45).or(bridge), () => { const turn = CLOCK.mul(0.05).add(r1.mul(9)).toVar(), phase = fract(turn).toVar(), go = phase.mul(7).sub(0.5).mul(2.4).sub(1.2).toVar(), z = select(bridge, 1.9, 0.8).toVar(), e = o.add(d.mul(z.div(d.z))).toVar();
    If(phase.lessThan(0.25).and(z.div(d.z).lessThan(t)), () => { const b = vec2(e.x.sub(select(luck(vec2(floor(turn), r1)).greaterThan(0.5), go, go.negate())), e.y).toVar(), man = max(smoothstep(-0.02, 0.02, length(b.sub(vec2(0, 0.24)).mul(vec2(1.15, 0.9))).sub(0.115)).oneMinus(), smoothstep(-0.02, 0.02, length(max(abs(b.sub(vec2(0, -0.55))).sub(vec2(0.13, 0.5)), 0)).sub(0.1)).oneMinus());
      c.assign(mix(c, vec3(0.03, 0.024, 0.02).mul(select(bridge, 0.15, 1)), man.mul(0.96))); }); });
  // Curtains just behind the glass, drawn as far as whoever lives there likes; light comes through them.
  If(bridge.not(), () => { const e = o.add(d.mul(float(0.09).div(d.z))).toVar(), x = e.x.sub(side).div(w.mul(0.5)), open = select(r2.lessThan(0.16), 0.08, r3.mul(0.6).add(0.45)).toVar(), cover = smoothstep(open, open.add(0.02), abs(x.add(r1.sub(0.5).mul(0.15)).add(sin(e.y.mul(4)).mul(0.01)))), fold = sin(e.x.mul(74).add(sin(e.y.mul(3)))).mul(0.4).mul(sin(e.x.mul(31)).mul(0.3).add(0.7)).add(0.6), cloth = mix(vec3(0.5, 0.24, 0.1), select(r1.greaterThan(0.5), vec3(0.44, 0.36, 0.24), vec3(0.25, 0.27, 0.2)), r3);
    c.assign(mix(c, cloth.mul(fold).mul(e.y.mul(0.3).add(0.32)), cover.mul(0.95))); c.assign(mix(c, c.mul(0.55), step(abs(e.y.sub(h.mul(0.5)).add(0.05)), 0.02))); });
  // Frost has grown in from the frame.
  const rim = float(0.5).sub(abs(spot.sub(0.5))).mul(vec2(w, h)).toVar(), n = noise(at.zy.mul(0.9).add(at.xy.mul(0.7))).r.mul(0.7).add(noise(at.zy.add(at.xy).mul(3.3)).r.mul(0.3)), frost = smoothstep(0, 0.16, min(rim.x, rim.y.add(select(spot.y.lessThan(0.5), -0.05, 0.07))).add(n.sub(0.5).mul(0.42))).oneMinus().mul(select(bridge, 0.5, 0.85)).toVar();
  const seen = step(abs(N.y), 0.7), ice = select(seen.greaterThan(0), frost, 0).toVar(), behind = select(seen.greaterThan(0), c.mul(dimmed).mul(select(bridge, vec3(1), vec3(1.25, 1, 0.74).mul(r1.mul(0.7).add(0.75)))), vec3(0));
  color.rgb.assign(mix(color.rgb, vec3(0.42, 0.5, 0.56), ice.mul(0.75))); rough.assign(mix(rough, 0.7, ice)); glow.addAssign(behind.mul(POWER).mul(mix(vec3(1), vec3(0.5, 0.52, 0.5), ice)).mul(0.85));
};
