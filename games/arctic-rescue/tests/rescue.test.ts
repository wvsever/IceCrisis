import { describe, expect, it } from 'vitest';
import { centre, floeOf } from '../../common/sim/floes.ts';
import { digest } from '../../common/sim/random.ts';
import { encode } from '../../common/sim/walker.ts';
import { faults, LOST_CUB, MISSIONS } from '../src/missions/mission.ts';
import { newCompanion, think } from '../src/sim/companions.ts';
import { newMap, solvable } from '../src/sim/map.ts';
import { advance, COUNTDOWN, most, newRescue, offer, packState, packTopology, step, TUNE, unpack, withdraw, type Rescue } from '../src/sim/rescue.ts';

const E = encode({ act: true });
function play(seed: number, count: number, each: (s: Rescue) => void = () => {}) { const s = newRescue(LOST_CUB, seed, count), minds = s.bears.map(newCompanion), bots = s.bears.map(() => true); while (!s.over) { const seen = s.seen ? s : { ...s, cub: null }; step(s, minds.map((m, n) => think(m, seen, n, bots))); each(s); } return s; }
/** A mission that has begun, without breaks, with all bears at the cub. */
function atCub(count = 2) { const s = newRescue(LOST_CUB, 3, count); s.tick = 100; s.breaks = []; s.bears.forEach((b, n) => { Object.assign(b, { x: s.cub.body.x + 1 + n * 0.8, z: s.cub.body.z - 1, on: s.cub.body.on }); }); return s; }
const run = (s: Rescue, ticks: number, ...keys: number[]) => { for (let n = 0; n < ticks; n++) step(s, keys); };

describe('missions', () => {
  it('are all sound', () => { for (const m of MISSIONS) expect(faults(m)).toEqual([]); });
  it('are refused when they are not', () => { const bad = (o: object) => faults({ ...LOST_CUB, ...o }); expect(bad({ version: 0 })).toContain('version'); expect(bad({ rules: 'other/1' })).toContain('rules'); expect(bad({ sites: [[2, 0]] })).toContain('places'); expect(bad({ channel: [3, 1] })).toContain('channel'); expect(bad({ breaks: { ...LOST_CUB.breaks, warning: 0 } })).toContain('breaks'); expect(bad({ storm: [[5, 0], [1, 0]] })).toContain('storm'); expect(() => newMap({ ...LOST_CUB, version: 0 }, 1)).toThrow(/version/); });
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keep a way for the cub to the shore through every break, with seed %i', (seed) => {
    const { field, breaks, site, shelters, shore } = newMap(LOST_CUB, seed); expect(breaks.length).toBeGreaterThan(40);
    breaks.forEach((b, n) => { expect(floeOf(field, b.id)!.firm).toBe(false); field.floes = field.floes.filter((f) => f.id !== b.id); if (n % 12 === 0 || n === breaks.length - 1) for (const from of [site.id, ...shelters.map((s) => s.id)]) expect(solvable(field, from, shore)).toBe(true); });
  });
});
describe('a whole mission', () => {
  it.each([[1, 2], [4, 3], [8, 4], [29, 4]])('is finished by companions, with seed %i and %i bears', (seed, count) => {
    const s = play(seed, count, (q) => { for (const w of [...q.warmth, q.cub.warmth, ...q.bears.map((b) => b.stamina)]) expect(w >= 0 && w <= 100).toBe(true); }); expect(s.outcome).toBe('rescued'); expect(s.tick / 60).toBeGreaterThan(120); expect(s.tick / 60).toBeLessThan(900); const at = s.tick; step(s, []); expect(s.tick).toBe(at);
  }, 30_000);
  it('is the same for the same seed', () => { const all = () => { const out: string[] = []; play(2, 3, (q) => { if (q.tick % 900 === 0) out.push(digest([packTopology(q), packState(q)])); }); return out; }; expect(all()).toEqual(all()); }, 30_000);
});
describe('the cub', () => {
  it('is secret until it is seen, and its calls are only rough', () => {
    const s = newRescue(LOST_CUB, 3, 2); let calls = 0; for (let n = 0; n < COUNTDOWN + 1300; n++) { step(s, [0, 0]); const p = packState(s); expect(p.cub).toBeNull(); if (s.call?.tick === s.tick) { calls++; expect(s.call.r).toBe(45); expect(Math.hypot(s.call.x - s.cub.body.x, s.call.z - s.cub.body.z)).toBeGreaterThan(3); } } expect(calls).toBeGreaterThan(2);
    const near = atCub(); step(near, [0, 0]); expect(packState(near).cub).not.toBeNull();
  });
  it('needs a steady hand: letting go starts over', () => { const s = atCub(); run(s, TUNE.calm - 5, E); expect(s.cub.mode).toBe('lost'); run(s, 1, 0); run(s, TUNE.calm - 5, E); expect(s.cub.mode).toBe('lost'); run(s, 5, E); expect([s.cub.mode, s.cub.guide]).toEqual(['follow', 0]); });
  it('has one helper at a time, and the first one goes on', () => { const s = atCub(); run(s, 10, 0, E); run(s, 10, E, E); expect(s.work.map((w) => w.by)).toEqual([1]); run(s, TUNE.calm, E, E); expect([0, 1]).toContain(s.cub.guide); });
  it('changes its guide only for someone who asks', () => { const s = atCub(); run(s, TUNE.calm, E); run(s, 60, 0, 0); expect(s.cub.guide).toBe(0); run(s, TUNE.hand, 0, E); expect(s.cub.guide).toBe(1); });
  it('waits when its guide goes for good, and takes another', () => { const s = atCub(3); run(s, TUNE.calm, E); withdraw(s, 0); run(s, 30, 0, 0, 0); expect([s.cub.mode, s.cub.guide]).toEqual(['wait', -1]); run(s, TUNE.hand, 0, 0, E); expect(s.cub.guide).toBe(2); expect(s.over).toBe(false); });
  it('gets over wide water only with help', () => { let helped = 0; play(1, 2, (s) => { const w = s.work.find((o) => o.need === TUNE.boost); if (w) helped++; }); expect(helped).toBeGreaterThan(30); }, 30_000);
  it('is lost when it freezes', () => { const s = atCub(); s.cub.warmth = 0.05; s.tick = 60 * 500; run(s, 200, 0, 0); expect(s.outcome).toBe('cub-lost'); });
});
describe('bears', () => {
  const tired = () => { const s = atCub(); Object.assign(s.bears[1]!, { x: 400, z: 400, y: -0.42, mode: 'swim', on: 0, stamina: 0.05 }); run(s, 3, 0, 0); return s; };
  it('can be pulled up in time', () => { const s = tired(), b = s.bears[1]!; expect(b.mode).toBe('out'); Object.assign(s.bears[0]!, { x: 401.5, z: 400, y: -0.42, mode: 'swim', on: 0 }); expect(offer(s, 0)).toMatchObject({ at: 1, what: 'save' }); run(s, TUNE.save, E, 0); expect(b.mode).toBe('swim'); expect(b.stamina).toBeGreaterThan(TUNE.saved - 2); expect(s.window[1]).toBe(0); });
  it('are lost when nobody comes', () => { const s = tired(); run(s, LOST_CUB.window * 60 + 5, 0, 0); expect(s.outcome).toBe('bear-lost'); });
  it('have less strength when they are cold', () => { expect(most(0)).toBeLessThan(most(100)); expect(most(100)).toBe(100); const s = atCub(); s.warmth[0] = 0; run(s, 5, 0, 0); expect(s.bears[0]!.stamina).toBeLessThan(50); });
  it('get warm in a shelter', () => { const s = atCub(), p = s.shelters[0]!, f = floeOf(s.field, p.id)!, c = centre(s.field, f, 0); Object.assign(s.bears[0]!, { x: c.x, z: c.z - 1, on: f.id }); s.warmth[0] = 50; run(s, 60, 0, 0); expect(s.warmth[0]).toBeGreaterThan(57); });
});
describe('the end', () => {
  const home = (s: Rescue) => { for (const b of [...s.bears, s.cub.body]) Object.assign(b, { x: 0, z: -8, on: s.shore, mode: 'ground' }); s.bears.forEach((b, n) => { b.x = 3 * n + 2; }); s.cub.mode = 'follow'; s.seen = true; return s; };
  it('is a success in the last tick', () => { const s = home(atCub()); s.tick = LOST_CUB.cap * 60 - 1; run(s, 1, 0, 0); expect(s.outcome).toBe('rescued'); });
  it('is no success when the cub freezes in the same tick', () => { const s = home(atCub()); s.cub.warmth = -20; s.cub.body.mode = 'swim'; s.cub.body.mode = 'ground'; run(s, 1, 0, 0); expect(s.outcome).toBe('cub-lost'); });
  it('needs everyone who is still in', () => { const s = home(atCub(3)); Object.assign(s.bears[2]!, { x: 400, z: 400, y: -0.42, on: 0, mode: 'swim' }); run(s, 5, 0, 0, 0); expect(s.over).toBe(false); expect(s.cub.mode).toBe('safe'); withdraw(s, 2); expect(s.outcome).toBe('rescued'); });
  it('comes with the time', () => { const s = atCub(); s.tick = LOST_CUB.cap * 60 - 1; run(s, 1, 0, 0); expect(s.outcome).toBe('too-late'); });
  it('comes when nobody is left', () => { const s = atCub(); withdraw(s, 0); expect(s.over).toBe(false); withdraw(s, 1); expect(s.outcome).toBe('nobody-left'); });
});
it('lets a browser play the same ticks ahead', () => {
  const s = newRescue(LOST_CUB, 3, 2), key = encode({ heading: 0.2 }); while (s.tick < 60) step(s, [key, 0]); const w = unpack(s.tick, s.field.rev, structuredClone(packTopology(s)), structuredClone(packState(s))); for (let n = 0; n < 12; n++) { step(s, [key, 0]); advance(w, [key, 0]); } s.bears.forEach((b, n) => expect(Math.hypot(b.x - w.bears[n]!.x, b.z - w.bears[n]!.z)).toBeLessThan(0.02));
});
