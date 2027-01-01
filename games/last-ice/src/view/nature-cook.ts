import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RenderTarget, RepeatWrapping, RGBAFormat, UnsignedByteType, type Texture } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { place, Step } from './light-screen';
import { cookWaves } from './nature-waves';
import { abs, clamp, cos, dot, exp, float, floor, Fn, fract, If, length, Loop, max, min, mix, mod, pow, sin, smoothstep, sqrt, step, vec2, vec3, vec4, type N } from './tsl';

/** Shapes that the graphics card works out once at the start, seamless and finer than a photograph. Shared by all ice and snow. */
export const COOKED: { readonly snow: N; readonly cliff: N; readonly inside: N } = {
  /** Wind-packed snow. RG: the way it leans, B: height, A: how much a hollow is hidden. */
  snow: place(),
  /** Faces of broken ice, as if split with a chisel. RG: lean, from 0 to 1, B: height, A: crevices. */
  cliff: place(),
  /** What one sees inside ice. R: planes of old fractures, G: bubbles, B: milky veils, A: fine lumps and frost. */
  inside: place(),
};
/** Metres that the snow covers before it repeats, and how high it is. */
export const SNOW_TILE = 7.5, SNOW_HIGH = 0.075;

/** Packed snow on flat things, from two readings of the picture above. X is the way of the wind, `at` is in metres. `fine`: ridges and scales a hand high and less; `wide`: low drifts, metres long. Without its small shapes, or they would be boulders. RG of both: lean, B: height, 0.32 on average, A: how open. */
export const packed = (at: N): { fine: N; wide: N; /** How it leans, for a skin: the ridges die out on the smooth back of a drift. */ lean: N } => {
  const p = at.div(SNOW_TILE).toVar(), fine = COOKED.snow.sample(p.mul(1.4)).toVar(), wide = COOKED.snow.sample(p.mul(0.27).add(vec2(0.37, 0.61))).level(4).toVar(), g = fine.rg.mul(smoothstep(0.24, 0.48, wide.b).mul(0.75).add(0.15)).add(wide.rg.mul(1.1));
  return { fine, wide, lean: vec3(g.x, 0, g.y) };
};

/** A function of the shader, so that its lines are there only once. `takes`: a letter for each input, 2 for a vec2 and 1 for a number. */
export const word = (name: string, type: string, takes: string, body: (...a: N[]) => N): ((...a: N[]) => N) => Fn((a: N[]) => body(...a)).setLayout({ name, type, inputs: [...takes].map((t, n) => ({ name: `i${n}`, type: t === '2' ? 'vec2' : 'float' })) });
const hash = word('cookHash', 'float', '2', (p) => { const q = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar(); q.addAssign(dot(q, q.yzx.add(33.33))); return fract(q.x.add(q.y).mul(q.z)); });
const hash2 = (p: N): N => vec2(hash(p.add(17.3)), hash(p.add(91.7)));
const value = word('cookValue', 'float', '221', (p, per, s) => {
  const i = floor(p).toVar(), f = fract(p).toVar(); f.assign(f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)));
  const a = mod(i, per).add(s).toVar(), b = mod(i.add(1), per).add(s).toVar(); return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
});
const fbm = word('cookFbm', 'float', '221', (u, per, s) => { let v: N = float(0); for (let n = 0; n < 5; n++) v = v.add(value(u.mul(per).mul(2 ** n), per.mul(2 ** n), s.add(n * 13)).mul(0.5 ** (n + 1))); return v.div(0.97); });
/** x: distance to the nearest edge between cells, y: to the middle, z: chance of the cell. */
export const cells = word('cookCells', 'vec3', '221', (u, per, s) => {
  const p = u.mul(per).toVar(), i = floor(p).toVar(), a = float(9).toVar(), b = float(9).toVar(), id = float(0).toVar();
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const c = i.add(vec2(x, y)).toVar(), m = mod(c, per).add(s).toVar(), q = c.add(0.1).add(hash2(m).mul(0.8)).sub(p).toVar(), d = dot(q, q).toVar();
    If(d.lessThan(a), () => { b.assign(a); a.assign(d); id.assign(hash(m.add(5))); }).ElseIf(d.lessThan(b), () => { b.assign(d); });
  }
  return vec3(sqrt(b).sub(sqrt(a)), sqrt(a), id);
});
export const v2 = (x: number, y = x) => vec2(x, y), wave = (u: N, per: N, s: number): N => fbm(u, per, float(s));

const snow = (u: N): N => {
  const w = u.add(vec2(wave(u, v2(4), 3), wave(u, v2(4), 9)).sub(0.5).mul(vec2(0.09, 0.05))).toVar();
  // Ridges along the wind: steep on one side, with a long tail.
  const a = value(w.mul(vec2(5, 19)), v2(5, 19), float(1)).toVar(), b = value(w.mul(vec2(9, 41)).add(a.mul(0.8)), v2(9, 41), float(2)).toVar(), ridge = (v: N, k: number) => pow(abs(v.mul(2).sub(1)).oneMinus(), k), ridges = ridge(a, 2.2).mul(0.62).add(ridge(b, 2).mul(0.26));
  const where = smoothstep(0.34, 0.62, wave(u, v2(3), 21)), h = wave(w, v2(5, 9), 31).mul(0.24).add(ridges.mul(mix(0.12, 0.62, where))).toVar();
  // A crust that the wind has broken away in scales.
  const edge = wave(u, v2(6, 9), 41).add(wave(u, v2(40), 43).sub(0.5).mul(0.12)).toVar(); h.addAssign(smoothstep(0.5, 0.512, edge).mul(0.13).add(smoothstep(0.6, 0.61, edge).mul(0.09)));
  // Lumps that rolled and froze on.
  const c = cells(u, v2(46), float(51)).toVar(), d = cells(u, v2(120), float(61)).toVar(), ball = (r: N) => sqrt(max(0, r.mul(r).oneMinus()));
  h.addAssign(step(0.9, c.z).mul(ball(c.y.div(fract(c.z.mul(77)).mul(0.24).add(0.16)))).mul(0.17).add(step(0.82, d.z).mul(ball(d.y.div(0.33))).mul(0.07)));
  return h.add(wave(u, v2(90), 71).sub(0.5).mul(0.075)).add(value(u.mul(700), v2(700), float(81)).sub(0.5).mul(0.016));
};
/** The outside of many tilted planes: sharp creases, never a step. */
const facets = word('cookFacets', 'float', '2211', (u, per, s, steep) => {
  const p = u.mul(per).toVar(), i = floor(p).toVar(), top = float(-9).toVar();
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const c = i.add(vec2(x, y)).toVar(), m = mod(c, per).add(s).toVar(), q = p.sub(c).sub(hash2(m)).toVar(), t = hash2(m.add(31)).sub(0.5); top.assign(max(top, hash(m.add(7)).mul(0.55).add(dot(q, t).mul(1.1)).sub(length(q).mul(steep)))); }
  return top;
});
const cliff = (u: N): N => {
  const w = u.add(vec2(wave(u, v2(6), 3), wave(u, v2(6), 9)).sub(0.5).mul(0.025)).toVar(), soft = smoothstep(0.35, 0.65, wave(u, v2(3), 77)).toVar(), planes = (x: number, y: number, s: number, steep: number) => facets(w, v2(x, y), float(s), float(steep));
  const h = planes(5, 3, 1, 0.42).mul(0.62).add(planes(12, 8, 2, 0.5).mul(0.3).mul(soft.add(0.35))).add(planes(31, 23, 3, 0.55).mul(0.11).mul(soft));
  return h.mul(0.85).add(wave(u, v2(5, 9), 5).mul(0.14)).add(wave(u, v2(60, 80), 6).sub(0.5).mul(0.028)).add(wave(u, v2(160), 7).sub(0.5).mul(0.008));
};
const inside = (u: N): N => {
  const line = (d: N, w: number) => exp(d.mul(d).negate().div(w * w)), w = u.add(vec2(wave(u, v2(3), 5), wave(u, v2(3), 6)).sub(0.5).mul(0.16)).add(vec2(wave(u, v2(22), 7), wave(u, v2(22), 8)).sub(0.5).mul(0.02)).toVar();
  const a = cells(w, v2(3, 2), float(11)).toVar(), b = cells(w.add(0.37), v2(7, 5), float(12)), c = cells(w.add(0.71), v2(15, 17), float(13)), m = smoothstep(0.42, 0.6, wave(u, v2(4), 15)).toVar(), k = smoothstep(0.45, 0.62, wave(u.add(0.4), v2(5), 16)).toVar();
  // Thin lines, some with a feathered plane beside them.
  const cracks = line(a.x, 0.012).mul(0.9).add(line(b.x, 0.017).mul(m).mul(0.8)).add(line(c.x, 0.03).mul(m).mul(k).mul(0.5)).add(smoothstep(0, 0.2, a.x).oneMinus().mul(k).mul(0.22).mul(wave(u, v2(30, 9), 17)));
  // Bubbles in strings, as air freezes in.
  const bubbles = float(0).toVar();
  for (let n = 0; n < 4; n++) { const per = 1 + n * 0.9, q = cells(u.add(n * 0.13), v2(38 * per, 20 * per), float(20 + n)).toVar(), r = fract(q.z.mul(91)).mul(0.16).add(0.09).toVar(); bubbles.addAssign(step(0.62, q.z).mul(smoothstep(r.mul(0.5), r, q.y).oneMinus().mul(0.45).add(line(q.y.sub(r.mul(0.85)), 0.04))).mul(smoothstep(0.38, 0.62, wave(u.add(n * 0.21), v2(5, 3), 30 + n)))); }
  return vec4(min(cracks, 1), min(bubbles, 1), smoothstep(0.36, 0.72, wave(w, v2(4, 6), 40)).mul(wave(u, v2(9, 40), 41).mul(0.45).add(0.55)), wave(u, v2(24), 50));
};

/** Paints a seamless picture once. */
export type Paint = (size: number, type: typeof HalfFloatType | typeof UnsignedByteType, inputs: Record<string, unknown>, how: (u: Record<string, N>, at: N) => N, anisotropy?: number) => RenderTarget;

/** Works the pictures out; they stay for the next level. */
export function cook(renderer: WebGPURenderer) {
  if (COOKED.snow.value !== COOKED.snow.none) return;
  const before = renderer.getRenderTarget();
  const paint: Paint = (size, type, inputs, how, anisotropy = 8) => {
    const t = new RenderTarget(size, size, { type, format: RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy }), s = new Step(inputs, how);
    s.draw(renderer, t); s.dispose(); return t;
  };
  /** From heights: the way it leans, the height, and how deep a place lies between its neighbours. */
  const lean = (size: number, high: (u: N) => N, tile: number, tall: number, packed: boolean): Texture => {
    const raw = paint(size, HalfFloatType, {}, (_, u) => vec4(high(u))), t = paint(size, HalfFloatType, { from: raw.texture }, ({ from }, u) => {
      const at = (p: N) => from.sample(p).level(0).r, e = 1 / size, h = at(u).toVar(), low = float(0).toVar();
      Loop(24, ({ i }: N) => { const a = float(i).mul(2.399).toVar(), r = float(i).mul(1.3).add(4).div(size); low.addAssign(max(0, at(u.add(vec2(cos(a), sin(a)).mul(r))).sub(h))); });
      const way = (x: number, y: number) => at(u.sub(vec2(x, y))).sub(at(u.add(vec2(x, y)))), g = vec2(way(e, 0), way(0, e)).mul((tall / tile / 2) * size);
      return vec4(packed ? clamp(g, -1, 1).mul(0.5).add(0.502) : g, h, clamp(low.div(24).mul(9).oneMinus(), 0, 1));
    });
    raw.dispose(); return t.texture;
  };
  COOKED.snow.value = lean(2048, snow, SNOW_TILE, SNOW_HIGH, false); COOKED.cliff.value = lean(1024, cliff, 10.9, 2.1, true);
  COOKED.inside.value = paint(1024, UnsignedByteType, {}, (_, u) => inside(u), 4).texture; cookWaves(paint);
  renderer.setRenderTarget(before);
}
