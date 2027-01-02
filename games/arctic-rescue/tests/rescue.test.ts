import { describe, expect, it } from 'vitest';
import { centre, floeOf, makeFloe } from '../../../arctic-engine/sim/floes.ts';
import { digest } from '../../../arctic-engine/core/random.ts';
import { encode } from '../../../arctic-engine/sim/walker.ts';
import { MODE } from '../server/mode.ts';
import { BREAKING_ICE, faults, LOST_CUB, MISSIONS, missionOf, WHITEOUT } from '../src/missions/mission.ts';
import { newCompanion, PATIENCE, shows, STUCK, think } from '../src/sim/companions.ts';
import { newMap, solvable } from '../src/sim/map.ts';
import { advance, COUNTDOWN, foresee, gallops, known, most, newRescue, offer, packState, packTopology, RETURN, step, TUNE, unpack, withdraw, type Rescue } from '../src/sim/rescue.ts';

const E = encode({ act: true });
function play(seed: number, count: number, each: (s: Rescue) => void = () => {}, mission = LOST_CUB) { const s = newRescue(mission, seed, count), minds = s.bears.map(newCompanion), bots = s.bears.map(() => true); while (!s.over) { const seen = known(s); step(s, minds.map((m, n) => think(m, seen, n, bots))); each(s); } return s; }
/** A mission that has begun, without breaks, with all bears at the cub. */
function atCub(count = 2) { const s = newRescue(LOST_CUB, 3, count); s.tick = 100; s.breaks = []; s.bears.forEach((b, n) => { Object.assign(b, { x: s.cubs[0]!.body.x + 1 + n * 0.8, z: s.cubs[0]!.body.z - 1, on: s.cubs[0]!.body.on }); }); return s; }
const run = (s: Rescue, ticks: number, ...keys: number[]) => { for (let n = 0; n < ticks; n++) step(s, keys); };

describe('missions', () => {
  it('are all sound', () => { for (const m of MISSIONS) expect(faults(m)).toEqual([]); });
  it('are refused when they are not', () => { const bad = (o: object) => faults({ ...LOST_CUB, ...o }); expect(bad({ version: 0 })).toContain('version'); expect(bad({ rules: 'other/1' })).toContain('rules'); expect(bad({ sites: [[2, 0]] })).toContain('places'); expect(bad({ channel: [3, 1] })).toContain('channel'); expect(bad({ breaks: { ...LOST_CUB.breaks, warning: 0 } })).toContain('breaks'); expect(bad({ storm: [[5, 0], [1, 0]] })).toContain('storm'); expect(() => newMap({ ...LOST_CUB, version: 0 }, 1)).toThrow(/version/); });
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keep a way for the cub to the shore through every break, with seed %i', (seed) => {
    const { field, breaks, sites, shelters, shore } = newMap(LOST_CUB, seed); expect(breaks.length).toBeGreaterThan(40);
    breaks.forEach((b, n) => { expect(floeOf(field, b.id)!.firm).toBe(false); field.floes = field.floes.filter((f) => f.id !== b.id); if (n % 12 === 0 || n === breaks.length - 1) for (const from of [sites[0]!.id, ...shelters.map((s) => s.id)]) expect(solvable(field, from, shore)).toBe(true); });
  });
});
describe('every mission', () => {
  it('has words of its own and the sea that is drawn around the first', () => { expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length); for (const m of MISSIONS) expect([missionOf(m.id), m.width, m.length]).toEqual([m, LOST_CUB.width, LOST_CUB.length]); expect(missionOf('no such')).toBe(LOST_CUB); });
  it('is the one that the host chose, also in the browser', () => { const m = MODE.start(3, [true, true], 9, { slots: [-1, -2], course: 'whiteout' }), w = unpack(m.tick, m.rev, m.shapes() as never, m.state() as never); expect(w.mission).toBe(WHITEOUT); });
  it.each([[1, 2], [2, 4], [6, 2]])('ends well in a whiteout when the cub gets warm on the way, with seed %i and %i bears', (seed, count) => { let warm = 0; const s = play(seed, count, (q) => { if (q.cubs[0]!.mode !== 'lost' && q.shelters.some((p) => p.id === q.cubs[0]!.body.on)) warm++; }, WHITEOUT); expect(s.outcome).toBe('rescued'); expect(warm).toBeGreaterThan(300); }, 30_000);
});
describe('two cubs', () => {
  const begun = (count = 2) => { const s = newRescue(BREAKING_ICE, 3, count); s.tick = 100; s.breaks = []; return s; }, by = (s: Rescue, n: number, k: number, more = 0) => { const { x, z, on } = s.cubs[k]!.body; Object.assign(s.bears[n]!, { x: x + 1 + more, z: z - 1, on }); };
  it('wait in two places, and each is found, calmed and led by itself', () => {
    const s = begun(), [a, b] = s.cubs as [Rescue['cubs'][0], Rescue['cubs'][0]]; expect(Math.hypot(a.body.x - b.body.x, a.body.z - b.body.z)).toBeGreaterThan(40); by(s, 0, 1); run(s, TUNE.calm, E, 0); expect([a.mode, a.seen, b.mode, b.guide]).toEqual(['lost', false, 'follow', 0]); expect(packState(s).cubs[0]).toBeNull();
    by(s, 1, 0); run(s, 1, 0, 0); run(s, TUNE.calm, 0, E); expect([a.guide, b.guide]).toEqual([1, 0]);
  });
  it('can have the same guide, and do not stand in each other', () => { const s = begun(1), [a, b] = s.cubs; by(s, 0, 0); run(s, TUNE.calm, E); Object.assign(b!, { mode: 'follow', guide: 0, seen: true }); Object.assign(b!.body, { ...a!.body }); run(s, 180, 0); expect(Math.hypot(a!.body.x - b!.body.x, a!.body.z - b!.body.z)).toBeGreaterThan(0.9); });
  it('both have to come home', () => { const s = begun(), home = { x: 0, z: -8, on: s.shore }; s.bears.forEach((b, n) => Object.assign(b, home, { x: 4 + 3 * n })); Object.assign(s.cubs[0]!, { mode: 'follow', seen: true }); Object.assign(s.cubs[0]!.body, home); run(s, 5, 0, 0); expect([s.cubs[0]!.mode, s.over]).toEqual(['safe', false]); Object.assign(s.cubs[1]!, { mode: 'follow', seen: true }); Object.assign(s.cubs[1]!.body, home, { x: -3 }); run(s, 1, 0, 0); expect(s.outcome).toBe('rescued'); });
  it('are both shown in their own place to a browser that has seen only the second', () => { const s = begun(); s.cubs[1]!.seen = true; const w = unpack(s.tick, s.field.rev, structuredClone(packTopology(s)), structuredClone(packState(s))); expect(w.cubs[0]).toBeNull(); expect(w.cubs[1]!.body.x).toBeCloseTo(s.cubs[1]!.body.x, 2); });
  it.each([[1, 2], [3, 3], [6, 4]])('are brought home by companions, with seed %i and %i bears', (seed, count) => { expect(play(seed, count, () => {}, BREAKING_ICE).outcome).toBe('rescued'); }, 30_000);
});
describe('listening', () => {
  const still = () => { const s = newRescue(WHITEOUT, 3, 2); s.tick = 100; s.breaks = []; return s; };
  it('makes the cub heard better than it calls by itself, once for each time', () => { const s = still(); expect(offer(s, 0)).toMatchObject({ at: 0, what: 'listen' }); run(s, TUNE.listen - 1, E, 0); expect(s.calls[0]).toBeNull(); run(s, 1, E, 0); const [call] = s.calls; expect(call!.r).toBeLessThanOrEqual(TUNE.most); expect(Math.hypot(call!.x - s.cubs[0]!.body.x, call!.z - s.cubs[0]!.body.z)).toBeLessThan(call!.r); run(s, TUNE.listen + 5, E, 0); expect(s.calls[0]).toBe(call); run(s, 1, 0, 0); run(s, TUNE.listen, E, 0); expect(s.calls[0]).not.toBe(call); });
  it('can be done by two at once, and not in the water or once the cub is seen', () => { const s = still(); run(s, 10, E, E); expect(s.work.map((w) => [w.by, w.at])).toEqual([[0, 0], [1, 1]]); s.bears[0]!.mode = 'swim'; expect(offer(s, 0)).toBeNull(); s.bears[0]!.mode = 'ground'; s.cubs[0]!.seen = true; expect(offer(s, 0)).toBeNull(); });
  it('is known to a browser, which has no cub yet', () => { const s = still(), w = unpack(s.tick, s.field.rev, structuredClone(packTopology(s)), structuredClone(packState(s))); for (let n = 0; n < 20; n++) { step(s, [E, 0]); foresee(w, [E, 0]); } expect(w.cubs[0]).toBeNull(); expect(w.work).toEqual(s.work); });
});
describe('a whole mission', () => {
  it.each([[1, 2], [4, 3], [8, 4], [29, 4]])('is finished by companions, with seed %i and %i bears', (seed, count) => {
    const s = play(seed, count, (q) => { for (const w of [...q.warmth, q.cubs[0]!.warmth, ...q.bears.map((b) => b.stamina)]) expect(w >= 0 && w <= 100).toBe(true); }); expect(s.outcome).toBe('rescued'); expect(s.tick / 60).toBeGreaterThan(120); expect(s.tick / 60).toBeLessThan(900); const at = s.tick; step(s, []); expect(s.tick).toBe(at);
  }, 30_000);
  it('is the same for the same seed', () => { const all = () => { const out: string[] = []; play(2, 3, (q) => { if (q.tick % 900 === 0) out.push(digest([packTopology(q), packState(q)])); }); return out; }; expect(all()).toEqual(all()); }, 30_000);
});
describe('the cub', () => {
  it('is secret until it is seen, and its calls are only rough', () => {
    const s = newRescue(LOST_CUB, 3, 2); let calls = 0; for (let n = 0; n < COUNTDOWN + 1300; n++) { step(s, [0, 0]); const p = packState(s); expect(p.cubs[0]).toBeNull(); if (s.calls[0]?.tick === s.tick) { calls++; expect(s.calls[0].r).toBe(45); expect(Math.hypot(s.calls[0].x - s.cubs[0]!.body.x, s.calls[0].z - s.cubs[0]!.body.z)).toBeGreaterThan(3); } } expect(calls).toBeGreaterThan(2);
    const near = atCub(); step(near, [0, 0]); expect(packState(near).cubs[0]).not.toBeNull();
  });
  it('needs a steady hand: letting go starts over', () => { const s = atCub(); run(s, TUNE.calm - 5, E); expect(s.cubs[0]!.mode).toBe('lost'); run(s, 1, 0); run(s, TUNE.calm - 5, E); expect(s.cubs[0]!.mode).toBe('lost'); run(s, 5, E); expect([s.cubs[0]!.mode, s.cubs[0]!.guide]).toEqual(['follow', 0]); });
  it('has one helper at a time, and the first one goes on', () => { const s = atCub(); run(s, 10, 0, E); run(s, 10, E, E); expect(s.work.map((w) => w.by)).toEqual([1]); run(s, TUNE.calm - 11, E, E); expect(s.cubs[0]!.guide).toBe(1);
    // Both still hold the button: the cub stays with the one who calmed it, until the other asks anew.
    run(s, TUNE.keep + 60, E, E); expect(s.cubs[0]!.guide).toBe(1); run(s, 1, 0, 0); run(s, TUNE.hand, E, 0); expect(s.cubs[0]!.guide).toBe(0); run(s, 1, 0, 0); run(s, 60, 0, E); expect(s.cubs[0]!.guide).toBe(0); });
  it('changes its guide only for someone who asks', () => { const s = atCub(); run(s, TUNE.calm, E); run(s, TUNE.keep, 0, 0); expect(s.cubs[0]!.guide).toBe(0); run(s, TUNE.hand, 0, E); expect(s.cubs[0]!.guide).toBe(1); });
  it('waits when its guide goes for good, and takes another', () => { const s = atCub(3); run(s, TUNE.calm, E); withdraw(s, 0); run(s, 30, 0, 0, 0); expect([s.cubs[0]!.mode, s.cubs[0]!.guide]).toEqual(['wait', -1]); run(s, TUNE.hand, 0, 0, E); expect(s.cubs[0]!.guide).toBe(2); expect(s.over).toBe(false); });
  it('gets over wide water only with help', () => { let helped = 0; play(1, 2, (s) => { const w = s.work.find((o) => o.need === TUNE.boost); if (w) helped++; }); expect(helped).toBeGreaterThan(30); }, 30_000);
  it.each([1, 2, 3, 4])('comes home with one bear, with seed %i', (seed) => {
    const s = newRescue(LOST_CUB, seed, 2), minds = s.bears.map(newCompanion); let gone = false;
    while (!s.over) { const seen = known(s); step(s, minds.map((m, n) => think(m, seen, n, [true, true]))); if (!gone && s.cubs[0]!.guide >= 0) { gone = true; withdraw(s, s.cubs[0]!.guide); } } expect(s.outcome).toBe('rescued');
  }, 30_000);
  it('comes back over the water it was helped over when its guide stays there, but not at once', () => {
    const s = atCub(1); run(s, TUNE.calm, E); run(s, 1, 0); const a = makeFloe(501, [-5, -5, 5, -5, 5, 5, -5, 5])!, b = makeFloe(502, [-5, 6, 5, 6, 5, 16, -5, 16])!;
    s.field = { floes: [a, b, s.field.floes[0]!], rev: 9, nextId: 600, sway: 0, spread: 0 }; Object.assign(s.cubs[0]!.body, { x: 0, z: 9, on: 502, vx: 0, vz: 0, mode: 'ground' }); Object.assign(s.bears[0]!, { x: 0, z: 0, on: 501 }); s.cubs[0]!.behind = 501;
    run(s, (RETURN - 1) * 60, 0); expect(s.cubs[0]!.body.on).toBe(502); run(s, 6 * 60, 0); expect(s.cubs[0]!.body.on).toBe(501);
  });
  it('is left to a person for a while by a computer bear, and then calmed by it', () => {
    const after = (bots: boolean[]) => { const s = atCub(2), minds = s.bears.map(newCompanion); let n = 0; s.warmth = [100, 100]; while (s.cubs[0]!.mode === 'lost' && n < 4000) { const seen = known(s); step(s, minds.map((m, k) => (bots[k] ? think(m, seen, k, bots) : 0))); s.away = [false, false]; n++; } return n; };
    expect(after([true, true])).toBeLessThan(PATIENCE); expect(after([false, true])).toBeGreaterThan(PATIENCE); expect(after([false, true])).toBeLessThan(PATIENCE + TUNE.calm + 300);
  });
  it('walks into the lee when it stands cold on the ice of a shelter, also when its guide stands outside', () => {
    const s = atCub(1); run(s, TUNE.calm, E); run(s, 1, 0); const lee = s.shelters[0]!, f = floeOf(s.field, lee.id)!, side = TUNE.shelterReach + 1; Object.assign(f, { shape: [-12, -12, 12, -12, 12, 12, -12, 12], r: 17, x: lee.x, z: lee.z }); s.field.rocks = [];
    Object.assign(s.cubs[0]!.body, { x: lee.x + side, z: lee.z, on: lee.id, vx: 0, vz: 0, mode: 'ground' }); Object.assign(s.bears[0]!, { x: lee.x + side + 2, z: lee.z, on: lee.id, mode: 'ground' }); s.cubs[0]!.warmth = 40; run(s, 10 * 60, 0); expect(s.cubs[0]!.warmth).toBeGreaterThanOrEqual(TUNE.cosy - 5);
  });
  it('is shown a way home by a computer bear when a person gets no further with it, and the way to a shelter when it is cold', () => {
    const s = atCub(2); run(s, TUNE.calm, E); run(s, 1, 0); const bot = newCompanion(), cub = s.cubs[0]!; cub.warmth = 100; expect(cub.guide).toBe(0); expect(shows(bot, s, 0)).toBe(0);
    s.tick += STUCK * 60; expect(shows(bot, s, 0)).toBe(0); s.tick += STUCK * 60; const to = shows(bot, s, 0); expect(to).toBeGreaterThan(0); expect(to).not.toBe(cub.body.on); expect(solvable(s.field, to, s.shore)).toBe(true);
    const cold = newCompanion(); cub.warmth = 30; expect(shows(cold, s, 0)).toBeGreaterThan(0); cub.body.on = s.shelters[0]!.id; expect(shows(cold, s, 0)).toBe(cub.body.on); cub.warmth = TUNE.cosy; expect(shows(cold, s, 0)).toBe(0);
  });
  it('gallops when its guide is well ahead, but not near the guide or near the edge', () => {
    const s = atCub(1); run(s, TUNE.calm, E); run(s, 1, 0); const cub = s.cubs[0]!, c = cub.body, f = floeOf(s.field, c.on)!, m = centre(s.field, f, s.tick); Object.assign(c, { x: m.x, z: m.z }); const put = (d: number) => Object.assign(s.bears[0]!, { x: m.x, z: m.z - d });
    put(TUNE.behind + 1); expect(gallops(s, cub)).toBe(true); put(TUNE.behind - 1); expect(gallops(s, cub)).toBe(false); put(20); c.z = m.z + Math.max(...f.shape.filter((_, n) => n % 2 === 1)) - 0.3; expect(gallops(s, cub)).toBe(false); c.z = m.z; cub.guide = -1; expect(gallops(s, cub)).toBe(false);
  });
  it('is helped over the widest water by a guide who stands a step from the other edge', () => { const s = atCub(1); run(s, TUNE.calm, E); run(s, 1, 0); const a = makeFloe(501, [-5, -5, 5, -5, 5, 5, -5, 5])!, b = makeFloe(502, [-5, 8.4, 5, 8.4, 5, 18, -5, 18])!; s.field = { floes: [a, b, s.field.floes[0]!], rev: 9, nextId: 600, sway: 0, spread: 0 }; Object.assign(s.cubs[0]!.body, { x: 0, z: 0, on: 501, vx: 0, vz: 0 }); Object.assign(s.bears[0]!, { x: 4, z: 9.1, on: 502 }); run(s, 300, 0); expect(s.cubs[0]!.mode).toBe('blocked'); expect(offer(s, 0)?.what).toBe('boost'); run(s, TUNE.boost + 120, E); expect(s.cubs[0]!.body.on).toBe(502); });
  it('is not left on ice that leads nowhere', () => {
    for (const seed of [1, 2, 3]) {
      const s = newRescue(LOST_CUB, seed, 1); s.cubs[0]!.seen = true; s.cubs[0]!.mode = 'wait'; s.bears[0]!.z = -10; const f = s.field.floes.find((o) => !o.firm && !s.breaks.some((b) => b.id === o.id))! ?? s.field.floes[1]!; const last = s.breaks.at(-1)!.tick + 600;
      // Everywhere in turn, as far as the breaks leave ice there.
      Object.assign(s.cubs[0]!.body, { x: f.x, z: f.z, on: f.id }); while (s.tick < last) { s.cubs[0]!.warmth = s.warmth[0] = 100; step(s, [0]); } expect(solvable(s.field, s.cubs[0]!.body.on, s.shore)).toBe(true);
    }
  }, 30_000);
  it('does not freeze before anyone has found it, but does once it is led', () => { const s = newRescue(LOST_CUB, 3, 2); s.breaks = []; while (!s.over) step(s, [0, 0]); expect(s.outcome).toBe('too-late'); expect(s.cubs[0]!.warmth).toBeGreaterThanOrEqual(TUNE.patient); }, 30_000);
  it('goes on by itself once it is on the shore', () => { const s = atCub(); run(s, TUNE.calm, E); run(s, 1, 0); Object.assign(s.cubs[0]!.body, { x: 0, z: -0.5, on: s.shore }); for (const [n, b] of s.bears.entries()) Object.assign(b, { x: 2 + n * 2, z: -1.6, on: s.shore }); run(s, 240, 0, 0); expect(s.outcome).toBe('rescued'); });
  it('lands where it hops by itself', () => { for (const width of [1.2, 1.5, 1.7, 1.85]) { const s = atCub(1); run(s, TUNE.calm, E); const a = makeFloe(501, [-5, -5, 5, -5, 5, 5, -5, 5])!, b = makeFloe(502, [-5, 5 + width, 5, 5 + width, 5, 15 + width, -5, 15 + width])!; s.field = { floes: [{ ...a }, { ...b }, s.field.floes[0]!], rev: 9, nextId: 600, sway: 0, spread: 0 }; Object.assign(s.cubs[0]!.body, { x: 0, z: 0, on: 501, vx: 0, vz: 0 }); Object.assign(s.bears[0]!, { x: 0, z: 11, on: 502 }); let wet = false; for (let n = 0; n < 500; n++) { s.cubs[0]!.warmth = 90; step(s, [0]); wet ||= s.cubs[0]!.body.mode === 'swim'; } expect([width, s.cubs[0]!.body.on, wet]).toEqual([width, 502, false]); } });
  it('is lost when it freezes', () => { const s = atCub(); run(s, TUNE.calm, E); run(s, 1, 0); s.cubs[0]!.warmth = 0.05; s.tick = 60 * 500; run(s, 200, 0, 0); expect(s.outcome).toBe('cub-lost'); });
});
describe('someone who does nothing', () => {
  it('is played by the computer after a while, so the mission still ends well, and takes over with any key', () => {
    const m = MODE.start(3, [false, true], 9, { slots: [1, -1], course: '' }), bear = () => m.where(0).z; for (let n = 0; n < COUNTDOWN + TUNE.idle - 5; n++) m.step([0, 0]); const z = bear(); expect(m.minded!(0)).toBe(false); for (let n = 0; n < 600; n++) m.step([0, 0]); expect(m.minded!(0)).toBe(true); expect(bear()).not.toBe(z);
    m.step([encode({ heading: 1 }), 0]); expect(m.minded!(0)).toBe(false); while (!m.over) m.step([0, 0]); expect((m.result([]) as { outcome: string }).outcome).toBe('rescued');
  }, 30_000);
});
describe('bears', () => {
  const tired = () => { const s = atCub(); Object.assign(s.bears[1]!, { x: 400, z: 400, y: -0.42, mode: 'swim', on: 0, stamina: 0.05 }); run(s, 3, 0, 0); return s; };
  it('can be pulled up in time', () => { const s = tired(), b = s.bears[1]!; expect(b.mode).toBe('out'); Object.assign(s.bears[0]!, { x: 401.5, z: 400, y: -0.42, mode: 'swim', on: 0 }); expect(offer(s, 0)).toMatchObject({ at: 1, what: 'save' }); run(s, TUNE.save, E, 0); expect(b.mode).toBe('swim'); expect(b.stamina).toBeGreaterThan(TUNE.saved - 2); expect(s.window[1]).toBe(0); });
  it('are lost when nobody comes', () => { const s = tired(); run(s, LOST_CUB.window * 60 + 5, 0, 0); expect(s.outcome).toBe('bear-lost'); });
  it('have less strength when they are cold', () => { expect(most(0)).toBeLessThan(most(100)); expect(most(100)).toBe(100); const s = atCub(); s.warmth[0] = 0; run(s, 5, 0, 0); expect(s.bears[0]!.stamina).toBeLessThan(50); });
  it('get warm in a shelter', () => { const s = atCub(), p = s.shelters[0]!, f = floeOf(s.field, p.id)!, c = centre(s.field, f, 0); Object.assign(s.bears[0]!, { x: c.x, z: c.z - 1, on: f.id }); s.warmth[0] = 50; run(s, 60, 0, 0); expect(s.warmth[0]).toBeGreaterThan(57); });
});
describe('the end', () => {
  const home = (s: Rescue) => { for (const b of [...s.bears, s.cubs[0]!.body]) Object.assign(b, { x: 0, z: -8, on: s.shore, mode: 'ground' }); s.bears.forEach((b, n) => { b.x = 3 * n + 2; }); s.cubs[0]!.mode = 'follow'; s.cubs[0]!.seen = true; return s; };
  it('is a success in the last tick', () => { const s = home(atCub()); s.tick = LOST_CUB.cap * 60 - 1; run(s, 1, 0, 0); expect(s.outcome).toBe('rescued'); });
  it('is no success when the cub freezes in the same tick', () => { const s = home(atCub()); s.cubs[0]!.warmth = -20; s.cubs[0]!.body.mode = 'swim'; s.cubs[0]!.body.mode = 'ground'; run(s, 1, 0, 0); expect(s.outcome).toBe('cub-lost'); });
  it('needs everyone who is still in', () => { const s = home(atCub(3)); Object.assign(s.bears[2]!, { x: 400, z: 400, y: -0.42, on: 0, mode: 'swim' }); run(s, 5, 0, 0, 0); expect(s.over).toBe(false); expect(s.cubs[0]!.mode).toBe('safe'); withdraw(s, 2); expect(s.outcome).toBe('rescued'); });
  it('comes with the time', () => { const s = atCub(); s.tick = LOST_CUB.cap * 60 - 1; run(s, 1, 0, 0); expect(s.outcome).toBe('too-late'); });
  it('comes when nobody is left', () => { const s = atCub(); withdraw(s, 0); expect(s.over).toBe(false); withdraw(s, 1); expect(s.outcome).toBe('nobody-left'); });
});
it('replays from the keys alone', () => {
  const s = newRescue(LOST_CUB, 103, 2), minds = s.bears.map(newCompanion), keys: number[][] = []; while (!s.over) { const seen = known(s), k = minds.map((m, n) => think(m, seen, n, [true, true])); keys.push(k); step(s, k); }
  const t = newRescue(LOST_CUB, 103, 2); for (const k of keys) step(t, k); expect(digest(packState(t))).toBe(digest(packState(s)));
}, 30_000);
it('lets a browser know that its bear stands still to help', () => {
  const s = atCub(), go = encode({ heading: 1, act: true }); s.cubs[0]!.seen = true; const w = unpack(s.tick, s.field.rev, structuredClone(packTopology(s)), structuredClone(packState(s))); for (let n = 0; n < 12; n++) { step(s, [go, 0]); foresee(w, [go, 0]); } expect(Math.hypot(s.bears[0]!.x - w.bears[0]!.x, s.bears[0]!.z - w.bears[0]!.z)).toBeLessThan(0.02); expect(w.work).toEqual(s.work);
});
it('lets a browser play the same ticks ahead', () => {
  const s = newRescue(LOST_CUB, 3, 2), key = encode({ heading: 0.2 }); while (s.tick < 60) step(s, [key, 0]); const w = unpack(s.tick, s.field.rev, structuredClone(packTopology(s)), structuredClone(packState(s))); for (let n = 0; n < 12; n++) { step(s, [key, 0]); advance(w, [key, 0]); } s.bears.forEach((b, n) => expect(Math.hypot(b.x - w.bears[n]!.x, b.z - w.bears[n]!.z)).toBeLessThan(0.02));
});
