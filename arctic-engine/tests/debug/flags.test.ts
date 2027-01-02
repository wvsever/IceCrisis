import { expect, it } from 'vitest';
import { Flags } from '../../debug/flags.ts';

const ALL = { steady: { name: 'A', says: '' }, clouds: { name: 'B', says: '' } };
const kept = (now: string | null = null) => { const k = { now, read: () => k.now, write: (v: string) => { k.now = v; } }; return k; };

it('has everything off, and keeps a choice for the next time', () => {
  const k = kept(), f = new Flags(ALL, k); expect([f.on('steady'), f.on('clouds')]).toEqual([false, false]);
  f.set('clouds', true); f.set('steady', true); f.set('clouds', false); expect(k.now).toBe('steady'); expect(new Flags(ALL, k).on('steady')).toBe(true);
});
it('lets the address go before what is kept, also an empty one, and passes over names that it does not know', () => {
  expect(new Flags(ALL, kept('steady'), 'clouds, gone,toString').names).toBe('clouds'); expect(new Flags(ALL, kept('steady'), '').names).toBe(''); expect(new Flags(ALL, kept('gone,steady')).names).toBe('steady');
});
it('starts with what says so, until somebody switches it off or the address says otherwise', () => {
  const some = { ...ALL, steady: { ...ALL.steady, start: true } }, k = kept(); expect(new Flags(some, k).names).toBe('steady'); expect(new Flags(some, kept('clouds')).names).toBe('steady,clouds');
  const f = new Flags(some, k); f.set('steady', false); expect(k.now).toBe('-steady'); expect(new Flags(some, k).on('steady')).toBe(false); f.set('steady', true); expect(k.now).toBe(''); expect(new Flags(some, k).on('steady')).toBe(true);
  expect(new Flags(some, kept(), '').names).toBe(''); expect(new Flags(some, kept('-steady'), 'steady').names).toBe('steady');
});
