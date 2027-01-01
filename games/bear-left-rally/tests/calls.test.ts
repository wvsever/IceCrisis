import { expect, it } from 'vitest';
import { saidOf } from '../src/calls.ts';
it('says the notes as a co-driver does', () => {
  const bend = { kind: 'bend', from: 0, to: 50, way: 'left', grade: 4, radius: 90, long: true, tightens: false, opens: false } as const;
  expect(saidOf(bend)).toBe('left four long'); expect(saidOf({ ...bend, grade: 0, way: 'right', long: false, tightens: true })).toBe('hairpin right tightens'); expect(saidOf({ kind: 'crest', from: 0, to: 9, jump: true })).toBe('jump');
});
