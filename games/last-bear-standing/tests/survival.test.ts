import { describe, expect, it } from 'vitest';
import { areaOf, centre, floeOf, gap, nearby } from '../../common/sim/floes.ts';
import { digest } from '../../common/sim/random.ts';
import { encode } from '../../common/sim/walker.ts';
import { newArena, SLOTS } from '../src/sim/arena.ts';
import { newBot, think } from '../src/sim/bots.ts';
import { advance, COUNTDOWN, dismiss, iceLeft, newSurvival, packState, packTopology, ranking, step, TUNE, unpack, type Survival } from '../src/sim/survival.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];
function play(seed: number, count: number, each: (s: Survival) => void = () => {}) { const s = newSurvival(seed, count), bots = s.bears.map((_, n) => newBot(seed, n)); while (!s.over) { step(s, bots.map((b, n) => think(b, s, n))); each(s); } return s; }
/** Without ice under anyone: everyone swims with the same strength. */
const sea = (count: number) => { const s = newSurvival(1, count); s.tick = 100; s.field.floes = []; s.bears.forEach((b) => { b.mode = 'swim'; b.on = 0; b.stamina = 10; b.y = -0.42; }); return s; };

describe('arena', () => {
  it.each(SEEDS)('is the same from every start, with seed %i', (seed) => {
    const { field, starts } = newArena(seed); expect(new Set(starts).size).toBe(SLOTS); const own = starts.map((id) => floeOf(field, id)!);
    const view = own.map((f) => [f.area, Math.hypot(f.x, f.z), ...field.floes.filter((o) => o !== f && nearby(field, f, o, -1e9, 3)).map((o) => gap({ ...field, sway: 0 }, f, o, 0).width).filter((w) => w < 4).sort((a, b) => a - b)]);
    for (const v of view) { expect(v.length).toBe(view[0]!.length); v.forEach((n, k) => expect(Math.abs(n - view[0]![k]!)).toBeLessThan(0.05)); }
  });
});
describe('ice', () => {
  it.each(SEEDS)('follows the schedule, warns in time, leaves a way out and never overlaps, with seed %i', (seed) => {
    const known = new Map<number, number>(); let most = 0;
    play(seed, 8, (s) => {
      if (s.tick <= 0) return; const now = s.tick / 60; most = Math.max(most, s.field.floes.length);
      for (const f of s.field.floes) if (f.crack && !known.has(f.id)) { known.set(f.id, f.crack); expect(f.due - f.crack).toBeGreaterThanOrEqual(TUNE.warning[1] * 60); }
      if (s.tick % 300 === 0) {
        const part = s.field.floes.reduce((a, f) => a + areaOf(f), 0) / s.area; expect(Math.abs(part - iceLeft(now))).toBeLessThan(0.09);
        s.field.floes.forEach((a, n) => { for (const b of s.field.floes.slice(n + 1)) if (nearby(s.field, a, b, s.tick, 0)) expect(gap(s.field, a, b, s.tick).width).toBeGreaterThan(0.1); });
      }
    });
    expect(most).toBeLessThan(130); expect(known.size).toBeGreaterThan(40);
  });
  it('only takes ice that was cracked', () => { let before = new Map<number, number>(); play(7, 4, (s) => { const now = new Map(s.field.floes.map((f) => [f.id, f.crack])); for (const [id, crack] of before) if (!now.has(id)) expect(crack).toBeGreaterThan(0); before = now; }); });
});
describe('who wins', () => {
  it.each([2, 4, 8])('ends every match of %i bears in time', (count) => { for (const seed of SEEDS.slice(0, 3)) { const s = play(seed, count); expect(s.tick).toBeLessThanOrEqual(TUNE.cap * 60); expect(s.winners.length).toBeGreaterThan(0); expect(ranking(s)[0]!.place).toBe(1); } });
  it('is a draw when the last ones go in the same tick, whatever their order', () => { const s = sea(3); while (!s.over) step(s, []); expect(s.winners).toEqual([0, 1, 2]); expect(ranking(s).map((r) => r.place)).toEqual([1, 1, 1]); const at = s.tick; step(s, []); expect(s.tick).toBe(at); });
  it('is the last one left', () => { const s = sea(3); s.bears[1]!.stamina = 30; s.bears[2]!.stamina = 15; while (!s.over) step(s, []); expect(s.winners).toEqual([1]); expect(ranking(s).map((r) => [r.bear, r.place])).toEqual([[1, 1], [2, 2], [0, 3]]); });
  it('is a draw at the end of the time', () => { const s = newSurvival(1, 3); s.tick = TUNE.cap * 60 - 1; s.field.floes.forEach((f) => { f.crack = 0; f.due = 0; }); s.bears.forEach((b) => { const f = floeOf(s.field, b.on)!, c = centre(s.field, f, s.tick); b.x = c.x; b.z = c.z; }); step(s, []); expect(s.over).toBe(true); expect(s.winners).toEqual([0, 1, 2]); });
  it('goes on when someone leaves, and then ends', () => { const s = newSurvival(1, 3); for (let n = 0; n < COUNTDOWN + 60; n++) step(s, []); dismiss(s, 0); step(s, []); expect(s.over).toBe(false); dismiss(s, 2); step(s, []); expect(s.winners).toEqual([1]); });
});
describe('strength', () => {
  it('runs out in the water', () => { const s = sea(2); s.bears[1]!.stamina = 100; s.bears[0]!.stamina = 100; const t = s.tick; while (!s.over) step(s, []); expect((s.tick - t) / 60).toBeGreaterThan(5); expect((s.tick - t) / 60).toBeLessThan(15); });
  it('comes from a fish once, for the nearest bear', () => {
    const s = newSurvival(1, 2), f = s.field.floes.find((o) => o.id === s.bears[0]!.on)!; s.tick = 60 * 100; const c = centre(s.field, f, s.tick + 1), [a, b] = s.bears; for (const w of [a!, b!]) { w.on = f.id; w.stamina = 50; } a!.x = c.x + 0.9; b!.x = c.x - 0.4; a!.z = b!.z = c.z; s.fish = [{ id: 1, on: f.id, x: 0, z: 0 }]; s.nextFish = 1e9;
    step(s, []); expect(s.fish).toEqual([]); expect(b!.stamina).toBeGreaterThan(50 + TUNE.fish.points - 1); expect(a!.stamina).toBeLessThan(52);
  });
});
describe('the same again', () => {
  it('gives the same match for the same seed and keys', () => { const all = () => { const out: string[] = []; const s = play(5, 8, (q) => { if (q.tick % 600 === 0) out.push(digest([packTopology(q), packState(q), q.random.s])); }); return [...out, digest(s.out), s.winners.join()]; }; expect(all()).toEqual(all()); });
  it('lets a browser play the same ticks ahead', () => {
    const s = newSurvival(3, 4), key = encode({ heading: 1 }); while (s.tick < 200) step(s, [key, 0, 0, 0]); const w = unpack(s.tick, s.field.rev, structuredClone(packTopology(s)), structuredClone(packState(s))), rev = s.field.rev;
    for (let n = 0; n < 12; n++) { step(s, [key, 0, 0, 0]); advance(w, [key, 0, 0, 0]); } expect(s.field.rev).toBe(rev); s.bears.forEach((b, n) => { expect(Math.hypot(b.x - w.bears[n]!.x, b.z - w.bears[n]!.z)).toBeLessThan(0.02); expect(w.bears[n]!.mode).toBe(b.mode); });
  });
  it('moves nobody before the start', () => { const s = newSurvival(3, 4), f = floeOf(s.field, s.bears[0]!.on)!; for (let n = 0; n < COUNTDOWN - 1; n++) step(s, [encode({ heading: 1, jump: true })]); const c = centre(s.field, f, s.tick); expect(Math.hypot(s.bears[0]!.x - c.x, s.bears[0]!.z - c.z)).toBeLessThan(0.01); });
});
