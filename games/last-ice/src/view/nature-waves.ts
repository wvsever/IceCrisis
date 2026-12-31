import { HalfFloatType, UnsignedByteType } from 'three';
import { place } from './light-screen';
import { cells, v2, wave, type Paint } from './nature-cook';
import { cos, dot, exp, float, floor, fract, length, Loop, max, min, sin, smoothstep, vec2, vec4, type N } from './tsl';

/** Pictures of the sea, worked out once at the start like those in `nature-cook`. */
export const WAVES: { readonly sea: N; readonly foam: N } = {
  /** Wind waves of many lengths. RG: how the water slopes (0.5 on average), B: height from 0 to 1, A: the square of the slope. Far away, where a point holds many waves, RG fade out and A tells how rough the water is there. */
  sea: place(),
  /** What floats. R: a net of foam and G: splinters of ice; the more there is, the lower the value from which on it shows. B: grain. */
  foam: place(),
};
const COUNT = 56, SIZE = 1024;
/** The height of the sea, from 3 to 174 waves in a row. Each is steeper at its crest and pushes the smaller ones along, so that they crowd there. Whole numbers of waves keep it seamless. */
const sea = (u: N): N => {
  const p = u.toVar(), h = float(0).toVar();
  Loop(COUNT, ({ i }: N) => {
    const n = float(i).toVar(), t = n.div(COUNT - 1).toVar(), by = (k: number, s: number) => fract(sin(n.mul(k).add(s)).mul(43758.5453)), way = by(12.9898, 1.7).add(by(78.233, 4.1)).sub(1).mul(t.mul(0.9).add(1.1)).add(n.mod(2).mul(0.5).sub(0.25)).toVar();
    const k = floor(vec2(cos(way), sin(way)).mul(exp(t.mul(Math.log(58))).mul(3)).add(0.5)).toVar(), l = max(length(k), 1).toVar(), x = dot(k, p).add(by(37.719, 2.3)).mul(Math.PI * 2).toVar();
    const w = exp(sin(x).sub(1)).mul(float(0.26 / (Math.PI * 2)).mul(t.mul(-0.12).add(0.9)).div(l)).toVar(); h.addAssign(w); p.subAssign(k.div(l).mul(w.mul(cos(x)).mul(0.84)));
  });
  return h;
};
/** Foam gathers in a net between bubbles of many sizes; ice lies in splinters. */
const foam = (u: N): N => {
  const w = u.add(vec2(wave(u, v2(5), 3), wave(u, v2(5), 9)).sub(0.5).mul(0.11)).add(vec2(wave(u, v2(24), 5), wave(u, v2(24), 6)).sub(0.5).mul(0.02)).toVar(), net = (per: number, s: number, k: number): N => smoothstep(0, k, cells(w, v2(per), float(s)).x).oneMinus();
  const lace = max(net(9, 71, 0.62), max(net(21, 72, 0.7).mul(0.86), net(47, 73, 0.8).mul(0.66))), mist = wave(u, v2(7), 74);
  const bits = (per: number, s: number, most: number): N => { const c = cells(u.add(s * 0.13), v2(per), float(s)).toVar(); return smoothstep(0.04, 0.13, c.x.sub(fract(c.z.mul(53)).mul(0.22))).mul(c.z.mul(0.9).add(0.1)).mul(most); };
  return vec4(min(lace.mul(0.72).add(mist.mul(0.4)), 1), max(bits(17, 81, 1), max(bits(41, 82, 0.86), bits(90, 83, 0.72))), wave(u, v2(60), 75), 1);
};
export function cookWaves(paint: Paint) {
  WAVES.sea.value = paint(SIZE, HalfFloatType, {}, (_, u) => {
    const h = sea(u).toVar(), e = 1 / SIZE, g = vec2(sea(u.add(vec2(e, 0))), sea(u.add(vec2(0, e)))).sub(h).div(e).toVar(); return vec4(g, smoothstep(0.045, 0.115, h), dot(g, g));
  }).texture;
  WAVES.foam.value = paint(SIZE, UnsignedByteType, {}, (_, u) => foam(u), 4).texture;
}
