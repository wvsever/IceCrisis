// Frozen scalar graph from the pre-optimization implementation, qualification only.
import { float, mix, vec2 } from 'three/tsl';
const wrap = n => n.sub(n.div(251).floor().mul(251));
const hash = p => {
  const x = wrap(p.x.floor()), y = wrap(p.y.floor());
  const n = wrap(x.mul(73).add(y.mul(157)).add(x.mul(y).mul(17)));
  return wrap(n.mul(n).mul(13).add(n.mul(97)).add(19)).div(251);
};
export function scalarValueNoise(p) {
  const i = p.floor(), f = p.fract();
  const t = f.mul(f).mul(vec2(3, 3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), t.x),
    mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), t.x), t.y);
}
export function scalarFractalNoise(p, octaves) {
  let q = p, sum = float(0), weight = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum = sum.add(scalarValueNoise(q).mul(weight));
    total += weight;
    weight *= 0.5;
    q = q.mul(2).add(vec2(17, 31));
  }
  return sum.div(total);
}
