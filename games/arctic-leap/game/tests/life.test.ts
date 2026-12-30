import { expect, test } from 'vitest';
import { Life, type Seen } from '../src/audio/life';

const seen = (time: number, more: Partial<Seen> = {}): Seen => ({ time, breaths: 0, effort: 0, shake: 0, ...more });
const names = (life: Life, s: Seen) => life.follow(s).cues.map((c) => c.name);

test('every breath is heard once, louder and faster when the bear is tired', () => {
  const life = new Life(), calm = life.follow(seen(1, { breaths: 1 })).cues;
  expect(calm.map((c) => c.name)).toEqual(['breath']);
  expect(names(life, seen(1.02, { breaths: 1 }))).toEqual([]);
  const [tired] = life.follow(seen(2, { breaths: 2, effort: 1 })).cues;
  expect(tired!.gain).toBeGreaterThan(calm[0]!.gain);
  expect(tired!.rate).toBeGreaterThan(calm[0]!.rate);
});

test('the shake sounds once and falls silent when it breaks off', () => {
  const life = new Life();
  expect(life.follow(seen(1, { shake: 0.02 }))).toMatchObject({ cues: [{ name: 'shake' }], still: false });
  expect(life.follow(seen(1.1, { shake: 0.12 }))).toEqual({ cues: [], still: false });
  expect(life.follow(seen(1.2))).toEqual({ cues: [], still: true });
  expect(life.follow(seen(1.3))).toEqual({ cues: [], still: false });
});

test('ice is heard now and then, from all sides, the same way in every run', () => {
  const life = new Life(), run = () => { const heard = []; for (let t = 0; t < 600; t += 0.1) for (const cue of life.follow(seen(t)).cues) heard.push({ t, ...cue }); return heard; };
  const first = run(), gaps = first.slice(1).map((h, i) => h.t - first[i]!.t);
  expect(first[0]!.t).toBeGreaterThan(5);
  expect(Math.min(...gaps)).toBeGreaterThan(13);
  expect(Math.max(...gaps)).toBeLessThan(35);
  expect(new Set(first.map((h) => h.name))).toEqual(new Set(['ice-crack', 'ice-groan']));
  expect(first.some((h) => h.pan < -0.2) && first.some((h) => h.pan > 0.2)).toBe(true);
  // Time jumps back to zero: a new run.
  expect(run()).toEqual(first);
});
