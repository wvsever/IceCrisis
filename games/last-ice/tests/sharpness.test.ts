import { expect, test } from 'vitest';
import { Sharpness } from '../src/view/sharpness';

/** Plays for some seconds on a card that needs `full` seconds for a picture with all points, and no less than a screen of 60 pictures allows. Counts the changes. */
const play = (s: Sharpness, seconds: number, full: number) => { let changes = 0; for (let t = 0; t < seconds;) { const one = Math.max(1 / 60, full * s.part ** 2); t += one; if (s.pass(one)) changes++; } return changes; };

test('a slow start takes sharpness away only for a while', () => {
  const s = new Sharpness(); play(s, 12, 0.1); expect(s.part).toBeLessThan(0.6); play(s, 30, 0.015); expect(s.part).toBe(1);
});
test('a card that is too slow settles instead of going up and down', () => {
  const s = new Sharpness(); play(s, 60, 0.0235); expect(s.part).toBe(1);
  play(s, 60, 0.03); expect(s.part).toBeLessThan(1); expect(s.part).toBeGreaterThan(0.8);
  const t = new Sharpness(); play(t, 300, 0.027); expect(play(t, 600, 0.027)).toBeLessThan(10);
  const u = new Sharpness(); play(u, 60, 0.08); expect(u.part).toBeCloseTo(0.84 ** 4);
});
