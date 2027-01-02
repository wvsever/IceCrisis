import { expect, it } from 'vitest';
import { Revs, REVS } from '../src/revs.ts';
import { yard as made } from '../src/sim/yard.ts';
import { plays } from './person.ts';
it('lets the engine that is heard breathe: it never stands at one note for a whole donut', () => {
  const revs = new Revs(), heard: number[] = []; plays(made(), { late: 0.2, hand: 0.1, patient: 2, wrong: 1.5, seed: 8 }, 1, (r, k) => { if (r.tick > 0) { revs.step(r.car, k.gas, 1 / 60); heard.push(revs.rpm); } });
  for (let n = 120; n + 120 < heard.length; n += 120) { const part = heard.slice(n, n + 120); expect(Math.max(...part) - Math.min(...part)).toBeGreaterThan(120); } expect(Math.max(...heard)).toBeLessThanOrEqual(REVS.most);
});
