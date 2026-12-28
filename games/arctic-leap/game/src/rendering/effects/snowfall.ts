import { createRandom } from '../../simulation/math';
import { Pool } from './pool';

/** Shared immutable seed attributes for both snowfall materials. No simulation RNG or per-frame uploads. */
export function snowfallPool(count: number): Pool {
  const random = createRandom(29), pool = new Pool(count, ['from', 'go']);
  for (let i = 0; i < count; i++) pool.set(pool.add(0, 1), 0, random(), random(), random(), 0.012 + 0.016 * random());
  pool.geometry.deleteAttribute('go');
  return pool;
}
