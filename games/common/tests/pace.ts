import { describe, expect, it } from 'vitest';
import { Pace } from '../view/pace.ts';

const run = (p: Pace, seconds: number, picture: (level: number) => number) => { for (let t = 0; t < seconds;) { const s = picture(p.level); t += s; p.feed(s); } return p.level; };
export const pace = () => describe('quality', () => {
  it('stays at the best on a card that keeps up', () => { expect(run(new Pace(), 60, () => 1 / 60)).toBe(0); });
  it('goes down on a slow card until it keeps up', () => { expect(run(new Pace(), 60, (l) => [0.05, 0.035, 0.0166, 0.0166][l]!)).toBeGreaterThanOrEqual(1); });
  it('keeps the best picture when the screen shows 30 a second whatever is drawn', () => { expect(run(new Pace(), 120, () => 1 / 30)).toBe(0); });
  it('comes back up after a slow moment', () => { const p = new Pace(); let t = 0; run(p, 6, (l) => 0.05 * 0.8 ** l); expect(p.level).toBeGreaterThan(0); for (; t < 1; t++) run(p, 120, () => 1 / 60); expect(p.level).toBe(0); });
});
