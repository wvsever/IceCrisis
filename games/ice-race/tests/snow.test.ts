import { describe, expect, it } from 'vitest';
import { autopilot } from '../src/sim/autopilot.ts';
import { FJELL } from '../src/sim/fjell.ts';
import { encode, isFlying, newRace, pack, RATE, speedOf, step, unpack } from '../src/sim/race.ts';
import { CELL, LAND } from '../src/sim/snow-course.ts';

const { snow, LENGTH, pointAt } = FJELL, GAS = encode(1, 0);
const run = (boats: number, ticks: number, key = (race: ReturnType<typeof newRace>, n: number) => autopilot(race.course, race.boats[n]!, [0, 2, -4, 5, -1, -6, 3.5, 1][n]!, n % 2 === 0)) => { const race = newRace(FJELL, boats, 3); while (race.tick < ticks) step(race, race.boats.map((_, n) => key(race, n))); return race; };

describe('the ground of a snow course', () => {
  it('is smooth: its slope is that of its heights', () => {
    for (let n = 0; n < 400; n++) { const x = LAND.x + 5 + (n * 37.3) % 360, z = LAND.z + 5 + (n * 53.9) % 280, g = snow.at(x, z), e = 1e-3; expect((snow.height(x + e, z) - snow.height(x - e, z)) / (2 * e)).toBeCloseTo(g.dx, 2); expect((snow.height(x, z + e) - snow.height(x, z - e)) / (2 * e)).toBeCloseTo(g.dz, 2); }
  });
  it('never lies under the sea, and the trail can be climbed', () => {
    expect(Math.min(...Array.from({ length: 800 }, (_, n) => { const p = pointAt((n / 800) * LENGTH, ((n * 7) % 24) - 12); return snow.height(p.x, p.z); }))).toBeGreaterThan(0.1);
    // Over ten metres, beside the kickers.
    for (let s = 0; s < LENGTH; s += 4) { const side = 8 * (FJELL.RAMPS.some((r) => Math.abs(FJELL.between(r.s, s)) < 14 && r.side > 0) ? -1 : 1), a = pointAt(s, side), b = pointAt(s + 10, side); expect(Math.abs(snow.height(b.x, b.z) - snow.height(a.x, a.z)) / 10).toBeLessThan(0.4); }
  });
  it('covers the land with its grid', () => { const { width, height, data } = snow.grid; expect((width - 1) * CELL).toBe(LAND.w); expect(data.length).toBe(width * height); expect(data.every(Number.isFinite)).toBe(true); });
  it('has a flat lake that the trail crosses', () => { const p = pointAt(0.125 * LENGTH, 7), g = snow.at(p.x, p.z); expect(snow.ice(p.x, p.z)).toBeGreaterThan(0.9); expect(Math.hypot(g.dx, g.dz)).toBeLessThan(0.05); });
});

describe('the trail', () => {
  it('never comes near itself and has no bend too sharp for its width', () => {
    const { LINE, SHORE } = FJELL, N = LINE.length;
    for (let i = 0; i < N; i++) {
      const a = LINE[i]!, b = LINE[(i + 1) % N]!; expect(LENGTH / N / Math.max(1e-9, Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz))), `bend at ${i / N}`).toBeGreaterThan(SHORE);
      for (let j = i + 1; j < N; j++) if (Math.min(j - i, N - j + i) * LENGTH / N > 90) expect(Math.hypot(a.x - LINE[j]!.x, a.z - LINE[j]!.z), `${i / N} and ${j / N}`).toBeGreaterThan(2 * SHORE + 8);
    }
  });
});

describe('snow scooters', () => {
  it('stand on the ground before the start and stay where they are without gas', () => {
    const race = run(8, 3 * RATE, () => encode(0, 0));
    for (const b of race.boats) { expect(b.y).toBeCloseTo(snow.height(b.x, b.z), 3); expect(speedOf(b)).toBeLessThan(0.5); }
  });
  it('finish three laps, all eight, in a time that fits the race', () => {
    const race = run(8, 210 * RATE); for (const b of race.boats) { expect(b.finish).toBeGreaterThan(100 * RATE); expect(b.finish).toBeLessThan(200 * RATE); }
  });
  it('fly from every kicker and land on the trail', () => {
    for (const k of FJELL.RAMPS) {
      const race = newRace(FJELL, 1, 1), b = race.boats[0]!, p = pointAt(k.s - 24, k.side); race.tick = 1;
      Object.assign(b, { x: p.x, z: p.z, y: snow.height(p.x, p.z), yaw: Math.atan2(p.tx, p.tz), vx: p.tx * 26, vz: p.tz * 26, progress: k.s - 24, side: k.side });
      let air = 0, high = 0, hit = 0; for (let n = 0; n < 4 * RATE; n++) { for (const o of step(race, [autopilot(FJELL, b, k.side)])) hit = Math.max(hit, o.power); if (isFlying(FJELL, b)) { air++; high = Math.max(high, b.y - snow.height(b.x, b.z)); } }
      expect(air / RATE, `kicker at ${k.s / LENGTH}`).toBeGreaterThan(0.4); expect(high).toBeLessThan(7); expect(hit, `kicker at ${k.s / LENGTH}`).toBeLessThan(8);
    }
  });
  it('are slower in loose snow and slide on ice', () => {
    const at = (part: number, side: number) => { const race = newRace(FJELL, 1, 1), b = race.boats[0]!, p = pointAt(part * LENGTH, side); race.tick = 1; Object.assign(b, { x: p.x, z: p.z, y: snow.height(p.x, p.z), yaw: Math.atan2(p.tx, p.tz), progress: part * LENGTH, side }); return { race, b }; };
    const trail = at(0.02, 0), deep = at(0.02, 11); for (let n = 0; n < RATE; n++) { step(trail.race, [GAS]); step(deep.race, [GAS]); } expect(speedOf(deep.b)).toBeLessThan(speedOf(trail.b) - 1);
    const sideways = (part: number) => { const { race, b } = at(part, 0), p = pointAt(part * LENGTH); b.vx = -p.tz * 5; b.vz = p.tx * 5; for (let n = 0; n < 30; n++) step(race, [encode(0, 0)]); return speedOf(b); };
    expect(sideways(0.125)).toBeGreaterThan(2 * sideways(0.02));
  });
  it('get back on the trail with R, on the ground', () => {
    const race = newRace(FJELL, 1, 1), b = race.boats[0]!; race.tick = 1; step(race, [encode(0, 0, false, false, true)]); expect(Math.abs(b.side)).toBeLessThan(1); expect(b.y).toBeCloseTo(snow.height(b.x, b.z), 1);
  });
  it('go the same way again from a state that was sent', () => {
    const a = run(4, 12 * RATE), b = { ...a, boats: a.boats.map((o) => unpack(pack(o))), fish: [...a.fish], great: [] };
    for (let n = 0; n < 30; n++) { const keys = a.boats.map((o) => autopilot(FJELL, o)); step(a, keys); step(b, keys); }
    a.boats.forEach((o, n) => expect(Math.hypot(o.x - b.boats[n]!.x, o.y - b.boats[n]!.y, o.z - b.boats[n]!.z)).toBeLessThan(0.01));
  });
});
