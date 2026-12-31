import { describe, expect, it } from 'vitest';
import { PASSAGE, SHIP } from '../src/sim/passage.ts';
import { beam, Clock, fairway, PIECES, powerAt, scatter, STEP } from '../src/view/brash.ts';

const water = await fairway(PASSAGE), all = scatter(PASSAGE, water, PIECES.webgpu), pieces = Array.from({ length: PIECES.webgpu }, (_, n) => ({ x: all[n * 4]!, z: all[n * 4 + 1]!, size: all[n * 4 + 2]!, kind: all[n * 4 + 3]! })), found = pieces.filter((p) => p.size > 0);

describe('loose ice', () => {
  it('is plentiful, small, always the same, and starts in the water', () => {
    expect(found.length).toBeGreaterThan(PIECES.webgpu * 0.95);
    for (const p of found) { expect(p.size).toBeGreaterThanOrEqual(0.149); expect(p.size).toBeLessThanOrEqual(1.61); expect(Math.floor(p.kind)).toBeLessThan(7); expect(water.room(p.x, p.z)).toBeGreaterThan(p.size * 0.4); }
    expect(scatter(PASSAGE, water, 3000)).toEqual(scatter(PASSAGE, water, 3000));
  });
  it('does not begin on top of each other', () => {
    const cells = new Map<string, typeof found>(), key = (x: number, z: number) => `${x} ${z}`; let least = 1;
    for (const p of found) {
      const i = Math.floor(p.x / 1.6), j = Math.floor(p.z / 1.6);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of cells.get(key(i + a, j + b)) ?? []) least = Math.min(least, Math.hypot(o.x - p.x, o.z - p.z) / (o.size + p.size));
      const list = cells.get(key(i, j)); if (list) list.push(p); else cells.set(key(i, j), [p]);
    }
    expect(least).toBeGreaterThan(0.45);
  });
  it('is thin and small where one races, and close along the banks and in the track', () => {
    // Share of the water that is covered, by where it lies.
    const cover = (inside: (s: number, off: number) => boolean) => { let ice = 0, area = 0; for (let s = 0; s < PASSAGE.LENGTH; s += 1) for (let off = -26; off <= 26; off += 0.5) if (inside(s, off)) area += 0.5; for (const p of found) { const { s, side } = PASSAGE.locate(p.x, p.z, PASSAGE.nearest(p.x, p.z).s); if (inside(s, side)) ice += p.size ** 2 * 0.6; } return ice / area; };
    const edge = (s: number, off: number) => PASSAGE.bank(s, off < 0 ? -1 : 1).edge - Math.abs(off), back = (s: number) => s > 260;
    const race = cover((s, off) => back(s) && Math.abs(off) < 8), bank = cover((s, off) => back(s) && edge(s, off) > 0 && edge(s, off) < 2.5), track = cover((s, off) => s > 40 && s < 66 && Math.abs(off) < 8.5);
    expect(race).toBeLessThan(0.02); expect(bank).toBeGreaterThan(race * 8); expect(track).toBeGreaterThan(race * 12);
  });
});

describe('the map of the open water', () => {
  it('agrees with the rules about banks and ramps', () => {
    for (let s = 0; s < PASSAGE.LENGTH; s += 7) for (const side of [-1, 1]) { const p = PASSAGE.pointAt(s, side * (PASSAGE.bank(s, side).edge + 3)); if (PASSAGE.nearest(p.x, p.z).far > PASSAGE.bank(s, side).edge + 2) expect(water.room(p.x, p.z)).toBeLessThan(0); }
    for (const r of PASSAGE.RAMPS) expect(water.room(r.x, r.z)).toBeLessThan(-1);
  });
});

describe('the clock of the ice', () => {
  it('takes even steps at any speed, and no more than it can', () => {
    for (const fps of [30, 60, 144]) { const c = new Clock(); let steps = 0; c.next(0, 0); for (let n = 1; n <= fps * 10; n++) { steps += c.next((n / fps) * 60, 1 / fps); expect(c.part).toBeGreaterThanOrEqual(0); expect(c.part).toBeLessThanOrEqual(1); } expect(Math.abs(steps - 10 / STEP)).toBeLessThanOrEqual(1); }
    const c = new Clock(); c.next(0, 0); expect(c.next(60, 0.25)).toBeLessThanOrEqual(4);
  });
  it('begins anew when the time is set, and stands still in a still picture', () => {
    const c = new Clock(); expect(c.next(720, 0)).toBe(-1); expect(c.next(720, 0)).toBe(0); expect(c.next(5000, 0)).toBe(-1); expect(c.next(-180, 1 / 60)).toBe(-1); expect(c.next(-178, STEP)).toBe(1);
  });
});

it('gives the ship the width that the rules have, and lets it slow down at the end of its way', () => {
  expect(beam(0)).toBe(SHIP.wide); expect(beam(SHIP.long)).toBeCloseTo(0); expect(beam(-SHIP.long - 1)).toBe(0);
  // The drawing never lets ice into water that a boat cannot reach either, by more than a metre and a half.
  for (let a = 0; a < SHIP.long; a += 2) { const rules = a < SHIP.long - SHIP.wide ? SHIP.wide : Math.sqrt(SHIP.wide ** 2 - (a - SHIP.long + SHIP.wide) ** 2); expect(beam(a)).toBeLessThan(rules + 0.01); }
  expect(powerAt(600)).toBe(1); expect(powerAt((SHIP.travel / SHIP.pace + 60) * 60)).toBeLessThan(0.35);
});
