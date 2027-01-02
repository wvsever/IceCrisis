import { describe, expect, it } from 'vitest';
import { fallsAt } from '../src/sim/calving.ts';
import { MOST } from '../src/view/swell.ts';

// The engine's tests look for old rendering in every game.
describe('rendering', () => {
  it('has room on the graphics card for all waves at once', () => {
    let most = 0;
    for (const seed of [1, 7, 4242]) for (let tick = 0; tick < 14_000; tick += 15) most = Math.max(most, fallsAt(seed, tick, [4000, 8000]).filter((f) => f.t > 0).length);
    expect(most).toBeGreaterThan(2); expect(most).toBeLessThanOrEqual(MOST);
  });
});
