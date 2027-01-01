import { describe, expect, it } from 'vitest';
import { rolling, smooth } from '../../core/rolling.ts';
import { groundOf } from '../../sim/ground.ts';

describe('ground', () => {
  const area = { x: -40, z: -60, w: 80, h: 120 }, made = (x: number, z: number) => rolling(x * 0.05, z * 0.05, 3) * 4, ground = groundOf(area, 1, made);
  it('follows what it was made from', () => { for (const [x, z] of [[0, 0], [12.3, -40.7], [-30.2, 55.5]] as const) expect(Math.abs(ground.height(x, z) - made(x, z))).toBeLessThan(0.1); });
  it('says how steep it is', () => { for (const [x, z] of [[3.4, 8.1], [-22.7, -31.2]] as const) { const g = ground.at(x, z), e = 1e-3; expect(g.y).toBeCloseTo(ground.height(x, z), 6); expect(g.dx).toBeCloseTo((ground.height(x + e, z) - ground.height(x - e, z)) / (2 * e), 2); expect(g.dz).toBeCloseTo((ground.height(x, z + e) - ground.height(x, z - e)) / (2 * e), 2); } });
  it('makes only what is asked for, and the same as all at once', () => { let asked = 0; const lazy = groundOf({ x: 0, z: 0, w: 512, h: 512 }, 1, (x, z) => { asked++; return made(x, z); }); const one = lazy.height(20, 20); expect(asked).toBeLessThan(40_000); void lazy.grid; expect(lazy.height(20, 20)).toBe(one); expect(asked).toBeGreaterThan(200_000); });
});
describe('rolling', () => {
  it('stays between 0 and 1 and has no steps', () => { let most = 0; for (let n = 0; n < 4000; n++) { const v = rolling(n * 0.01, n * 0.003, 9); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); most = Math.max(most, Math.abs(v - rolling((n + 1) * 0.01, (n + 1) * 0.003, 9))); } expect(most).toBeLessThan(0.05); });
  it('goes from 0 to 1', () => { expect([smooth(2, 4, 1), smooth(2, 4, 3), smooth(2, 4, 9)]).toEqual([0, 0.5, 1]); });
});
