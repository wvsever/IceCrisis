import { Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { BREATH, Breathing } from '../src/view/breath.ts';

afterEach(() => { vi.restoreAllMocks(); });
/** Puffs in the first second and a half, in pictures of a sixtieth, at this speed. */
const puffs = (fast: number) => { const puff = vi.spyOn(BREATH, 'puff').mockImplementation(() => {}), bear = new Breathing(); for (let n = 0; n < 90; n++) bear.update(new Vector3(1, 2, 3), 0, 0, 10, n / 60, fast); return puff.mock.calls; };

it('lets a bear breathe out in a few puffs from its mouth, that go along with the boat', () => {
  const all = puffs(0); expect(all).toHaveLength(6); for (const [x, y, z, , , vz] of all) { expect([x, y, z]).toEqual([1, 2, 3]); expect(vz).toBeGreaterThan(9); }
});
it('shows no breath at full speed, where the wind tears it away', () => { expect(puffs(1)).toHaveLength(0); });
