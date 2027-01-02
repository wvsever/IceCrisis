import { describe, expect, it } from 'vitest';
import { areaOf, centre, floeOf, gap, nearby, split } from '../../../arctic-engine/sim/floes.ts';
import { digest } from '../../../arctic-engine/core/random.ts';
import { encode } from '../../../arctic-engine/sim/walker.ts';
import { newArena, SLOTS } from '../src/sim/arena.ts';
import { newBot, think } from '../src/sim/bots.ts';
import { advance, COUNTDOWN, dismiss, freezing, hasEscape, iceLeft, newSurvival, packState, packTopology, ranking, step, TUNE, unpack, type Survival } from '../src/sim/survival.ts';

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
        const part = s.field.floes.reduce((a, f) => a + areaOf(f), 0) / s.area; expect(Math.abs(part - iceLeft(now))).toBeLessThan(now < 125 ? 0.13 : 0.03);
        s.field.floes.forEach((a, n) => { for (const b of s.field.floes.slice(n + 1)) if (nearby(s.field, a, b, s.tick, 0)) expect(gap(s.field, a, b, s.tick).width).toBeGreaterThan(0.1); });
      }
    });
    expect(most).toBeLessThan(130); expect(known.size).toBeGreaterThan(40);
  });
  it('only takes ice that was cracked', () => { let before = new Map<number, number>(); play(7, 4, (s) => { const now = new Map(s.field.floes.map((f) => [f.id, f.crack])); for (const [id, crack] of before) if (!now.has(id)) expect(crack).toBeGreaterThan(0); before = now; }); });
});
describe('the design', () => {
  it('takes the ice at the pace of the design', () => { for (const [seconds, part] of [[0, 1], [30, 0.88], [60, 0.55], [100, 0.2], [130, 0.09], [150, 0.06], [210, 0.03], [270, 0]] as const) expect(iceLeft(seconds)).toBeCloseTo(part, 6); });
  it('leaves everyone a way out in the first minute', () => { for (const seed of SEEDS) { const known = new Set<number>(); play(seed, 8, (s) => { if (s.tick > 60 * 60) { s.over = true; return; } for (const f of s.field.floes) if (f.crack === s.tick && !known.has(f.id)) { known.add(f.id); expect(hasEscape(s, f, s.tick)).toBe(true); } }); expect(known.size).toBeGreaterThan(5); } });
  it('spreads who goes over the match, and seldom ends in a draw', () => {
    const outs: number[] = [], firsts: number[] = []; let draws = 0; for (let seed = 101; seed <= 112; seed++) { const s = play(seed, 8), o = s.out.filter((t) => t).map((t) => t / 60).sort((a, b) => a - b); outs.push(...o); firsts.push(o[0]!); if (s.winners.length > 1) draws++; }
    const middle = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]!; expect(draws).toBeLessThanOrEqual(2); expect(middle(firsts)).toBeLessThan(190); expect(middle(outs)).toBeGreaterThan(180); expect(middle(outs)).toBeLessThan(255);
  }, 60_000);
  it('does not move the halves when ice breaks', () => {
    let seen = 0; const at = new Map<number, { x: number; z: number; r: number }>(); play(4, 4, (s) => { if (s.tick > 150 * 60) { s.over = true; return; }
      for (const f of s.field.floes) { const c = centre(s.field, f, s.tick); if (!at.has(f.id) && s.tick > 0) { seen++; const later = centre(s.field, f, s.tick + 60); expect(Math.hypot(later.x - c.x, later.z - c.z)).toBeLessThan(0.3); } at.set(f.id, { ...c, r: f.r }); } }); expect(seen).toBeGreaterThan(20);
    const s = newSurvival(1, 2), f = s.field.floes.reduce((a, b) => (b.area > a.area ? b : a)); s.tick = 6000; const c = centre(s.field, f, 6000), halves = split(s.field, f, s.random, 6000), sum = halves.reduce((a, h) => a + h.area, 0), mid = halves.map((h) => ({ ...centre(s.field, h, 6000), a: h.area })), x = mid.reduce((a, m) => a + m.x * m.a, 0) / sum, z = mid.reduce((a, m) => a + m.z * m.a, 0) / sum;
    expect(Math.hypot(x - c.x, z - c.z)).toBeLessThan(0.15);
  });
  it('keeps what will happen apart from what everyone sees', () => { const a = newSurvival(5, 2, 1), b = newSurvival(5, 2, 2); expect(packTopology(a)).toEqual(packTopology(b)); for (let n = 0; n < COUNTDOWN + 60 * 40; n++) { step(a, []); step(b, []); } expect(a.field.floes.map((f) => f.id)).not.toEqual(b.field.floes.map((f) => f.id)); });
});
describe('who wins', () => {
  it.each([2, 4, 8])('ends every match of %i bears in time', (count) => { for (const seed of SEEDS.slice(0, 3)) { const s = play(seed, count); expect(s.tick).toBeLessThanOrEqual(TUNE.cap * 60); expect(s.winners.length).toBeGreaterThan(0); expect(ranking(s)[0]!.place).toBe(1); } });
  it('is a draw when the last ones go in the same tick, whatever their order', () => { const s = sea(3); while (!s.over) step(s, []); expect(s.winners).toEqual([0, 1, 2]); expect(ranking(s).map((r) => r.place)).toEqual([1, 1, 1]); const at = s.tick; step(s, []); expect(s.tick).toBe(at); });
  it('is the last one left', () => { const s = sea(3); s.bears[1]!.stamina = 30; s.bears[2]!.stamina = 15; while (!s.over) step(s, []); expect(s.winners).toEqual([1]); expect(ranking(s).map((r) => [r.bear, r.place])).toEqual([[1, 1], [2, 2], [0, 3]]); });
  it('is a draw at the end of the time', () => { const s = newSurvival(1, 3); s.tick = TUNE.cap * 60 - 1; s.field.floes.forEach((f) => { f.crack = 0; f.due = 0; }); s.bears.forEach((b) => { const f = floeOf(s.field, b.on)!, c = centre(s.field, f, s.tick); b.x = c.x; b.z = c.z; }); step(s, []); expect(s.over).toBe(true); expect(s.winners).toEqual([0, 1, 2]); });
  it('names nobody alone when the last two leave in the same moment', () => { const s = newSurvival(1, 2); for (let n = 0; n < COUNTDOWN + 60; n++) step(s, []); dismiss(s, 0); dismiss(s, 1); step(s, []); expect(s.over).toBe(true); expect(s.winners).toEqual([0, 1]); });
  it('goes on when someone leaves, and then ends', () => { const s = newSurvival(1, 3); for (let n = 0; n < COUNTDOWN + 60; n++) step(s, []); dismiss(s, 0); step(s, []); expect(s.over).toBe(false); dismiss(s, 2); step(s, []); expect(s.winners).toEqual([1]); });
});
describe('strength', () => {
  it('runs out in the water', () => { const s = sea(2); s.bears[1]!.stamina = 100; s.bears[0]!.stamina = 100; const t = s.tick; while (!s.over) step(s, []); expect((s.tick - t) / 60).toBeGreaterThan(5); expect((s.tick - t) / 60).toBeLessThan(15); });
  it('is spent on a jump, and comes back more slowly on ice that cracks', () => {
    const make = (strength: number) => { const s = newSurvival(1, 2); s.tick = 60; s.bears.forEach((b) => { b.stamina = strength; }); return s; }, j = make(100); for (let n = 0; n < 9; n++) step(j, [encode({ jump: true }), 0]); expect(j.bears[0]!.stamina).toBeCloseTo(100 - TUNE.jump, 1); expect(j.bears[1]!.stamina).toBe(100);
    const r = make(50), f = floeOf(r.field, r.bears[0]!.on)!; f.crack = 1; f.due = 1e9; for (let n = 0; n < 60; n++) step(r, [0, 0]); const [slow, usual] = r.bears.map((b) => b.stamina - 50); expect(usual).toBeGreaterThan(1); expect(slow! / usual!).toBeCloseTo(TUNE.uneasy, 1);
  });
  it('is taken by the cold late in a match, on any ice', () => {
    const s = newSurvival(1, 2); s.tick = 200 * 60; s.nextFish = 1e9; s.bears.forEach((b) => { b.stamina = 50; }); const ice = s.bears.map((b) => floeOf(s.field, b.on)!); s.field.floes = ice; ice.forEach((f) => { f.crack = 1; f.due = 1e9; }); ice[1]!.crack = ice[1]!.due = 0;
    expect(freezing(60 * 60)).toBe(false); expect(freezing(s.tick)).toBe(true); step(s, []); const [cracked, sound] = s.bears.map((b) => 50 - b.stamina); expect(sound).toBeGreaterThan(0); expect(cracked).toBeCloseTo(sound!, 6);
  });
  it('lets the last bears go one by one more often than together', () => {
    let together = 0; for (let seed = 200; seed < 212; seed++) { const s = play(seed, 8), last = s.out.filter(Boolean).sort((a, b) => b - a); if (s.tick - last[1]! < 2 * 60) together++; } expect(together).toBeLessThan(6);
  }, 60000);
  it('can be found: fish appear', () => { let most = 0; play(2, 8, (s) => { most = Math.max(most, s.fish.length); if (s.tick > 60 * 60) s.over = true; }); expect(most).toBeGreaterThan(0); });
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
