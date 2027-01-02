import { expect, it } from 'vitest';
import { recording, shares, V8 } from '../../audio/engine.ts';
it('makes pieces that repeat without a seam, all about as loud', () => {
  for (const rpm of V8.turns) for (const gas of [true, false]) { const r = recording(V8, rpm, gas, 22050); let power = 0, step = 0; for (let n = 1; n < r.length; n++) { power += r[n]! ** 2 / r.length; step = Math.max(step, Math.abs(r[n]! - r[n - 1]!)); } expect(Math.sqrt(power)).toBeGreaterThan(0.15); expect(Math.sqrt(power)).toBeLessThan(0.25); expect(Math.abs(r[0]! - r.at(-1)!)).toBeLessThanOrEqual(step); }
});
it('shares the sound between the two recordings that are nearest', () => { expect(shares(V8.turns, 100)[0]).toBe(1); expect(shares(V8.turns, 9999).at(-1)).toBe(1); expect(shares(V8.turns, 1800).filter((v) => v > 0)).toHaveLength(2); });
