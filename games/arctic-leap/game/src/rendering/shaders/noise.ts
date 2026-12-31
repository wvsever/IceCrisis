import type { Node } from 'three/webgpu';
import { Fn, float, mix, vec2, vec3, vec4 } from 'three/tsl';

/** Lattice period, in cells. Rebase large world coordinates before sampling.
 * This is deterministic cosmetic value noise, not random gameplay state.
 */
export const NOISE_PERIOD = 251;
export const MAX_NOISE_OCTAVES = 5;

const wrap = (n: Node<'float'>) => n.sub(n.div(NOISE_PERIOD).floor().mul(NOISE_PERIOD));

/** Integer-valued arithmetic in the exact f32 range, avoiding sin-based hash
 * sensitivity across shader compilers. Input is a 2D lattice coordinate.
 */
export function latticeHash2D(p: Node<'vec2'>) {
  const x = wrap(p.x.floor()), y = wrap(p.y.floor());
  const n = wrap(x.mul(73).add(y.mul(157)).add(x.mul(y).mul(17)));
  return wrap(n.mul(n).mul(13).add(n.mul(97)).add(19)).div(NOISE_PERIOD);
}

/** Cubic interpolation, continuous across integer cell edges, [0,1).
 * Coordinates are dimensionless cells; choose explicit spatial scale and offset.
 */
export function valueNoise2D(p: Node<'vec2'>) {
  const i = p.floor().toVar(), f = p.fract().toVar();
  const t = f.mul(f).mul(vec2(3, 3).sub(f.mul(2))).toVar();
  // Four independent corners in XYZW lanes: (0,0), (1,0), (0,1), (1,1).
  // Preserve scalar polynomial evaluation order and period; sharing the
  // vector intermediates reduces repeated generated expressions.
  const wrap4 = (n: Node<'vec4'>) => n.sub(n.div(NOISE_PERIOD).floor().mul(NOISE_PERIOD));
  const x = wrap4(vec4(i.x, i.x.add(1), i.x, i.x.add(1))).toVar();
  const y = wrap4(vec4(i.y, i.y, i.y.add(1), i.y.add(1))).toVar();
  const n = wrap4(x.mul(73).add(y.mul(157)).add(x.mul(y).mul(17))).toVar();
  const corners = wrap4(n.mul(n).mul(13).add(n.mul(97)).add(19)).div(NOISE_PERIOD).toVar();
  return mix(mix(corners.x, corners.y, t.x), mix(corners.z, corners.w, t.x), t.y);
}

/** Fixed graph topology; each octave adds four lattice samples.
 * Normalized amplitudes 1, 1/2, ...; no dynamic shader loops or implicit time.
 */
export function fractalNoise2D(p: Node<'vec2'>, octaves: number) {
  if (!Number.isInteger(octaves) || octaves < 1 || octaves > MAX_NOISE_OCTAVES) {
    throw Error('Noise octave count must be an integer in [1, 5]');
  }
  let q = p;
  let sum: Node<'float'> = float(0);
  let weight = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum = sum.add(valueNoise2D(q).mul(weight));
    total += weight;
    weight *= 0.5;
    q = q.mul(2).add(vec2(17, 31));
  }
  return sum.div(total);
}

/** The hash and noise of `skyGlsl` and of the icebergs in GLSL, so that what both renderers draw with it lies in the same
 * place: curtains of the northern lights, cracks and slabs. New work takes `valueNoise2D`. */
export const skyHash2D = Fn(([p]: [Node<'vec2'>]) => {
  const q = vec3(p.x, p.y, p.x).mul(0.1031).fract().toVar();
  q.addAssign(q.dot(q.yzx.add(33.33)));
  return q.x.add(q.y).mul(q.z).fract();
});
export const skyNoise2D = Fn(([p]: [Node<'vec2'>]) => {
  const i = p.floor().toVar(), f = p.fract().toVar(), u = f.mul(f).mul(vec2(3, 3).sub(f.mul(2))).toVar();
  // `skyHash2D` at the four corners in XYZW lanes, (0,0), (1,0), (0,1), (1,1). They share two columns and two rows.
  const across = vec2(i.x, i.x.add(1)).mul(0.1031).fract().toVar(), up = vec2(i.y, i.y.add(1)).mul(0.1031).fract().toVar();
  const x = across.xyxy.toVar(), y = up.xxyy.toVar(), xs = x.add(33.33).toVar();
  const sum = x.mul(y.add(33.33)).add(y.mul(xs)).add(x.mul(xs)).toVar(), z = x.add(sum).toVar();
  const corners = z.add(y.add(sum)).mul(z).fract().toVar();
  return mix(mix(corners.x, corners.y, u.x), mix(corners.z, corners.w, u.x), u.y);
});

/** The sine noise of the pack ice and the slush around icebergs. */
const sineHash2D = (p: Node<'vec2'>) => p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract();
export const sineNoise2D = (p: Node<'vec2'>) => {
  const i = p.floor(), f = p.fract();
  const u = f.mul(f).mul(vec2(3, 3).sub(f.mul(2)));
  return mix(mix(sineHash2D(i), sineHash2D(i.add(vec2(1, 0))), u.x),
    mix(sineHash2D(i.add(vec2(0, 1))), sineHash2D(i.add(vec2(1, 1))), u.x), u.y);
};
