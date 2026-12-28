import type { Node } from 'three/webgpu';
import { float, mix, vec2 } from 'three/tsl';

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
  const i = p.floor(), f = p.fract();
  const t = f.mul(f).mul(vec2(3, 3).sub(f.mul(2)));
  return mix(mix(latticeHash2D(i), latticeHash2D(i.add(vec2(1, 0))), t.x),
    mix(latticeHash2D(i.add(vec2(0, 1))), latticeHash2D(i.add(vec2(1, 1))), t.x), t.y);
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
