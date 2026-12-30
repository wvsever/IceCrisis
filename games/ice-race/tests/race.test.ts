import { describe, expect, it } from 'vitest';
import { BOOST, encode, IDLE, isControl, LAPS, newRace, pack, ranking, RATE, speedOf, step, unpack, type Race } from '../src/sim/race.ts';
import { FISH, FISH_AWAY, leapAt } from '../src/sim/fish.ts';
import { bank, BERGS, between, distanceToLine, LENGTH, LINE, locate, OBSTACLES, pointAt, SAMPLES, SHORE, slushFrom } from '../src/sim/track.ts';
import { bot } from './bot.ts';

const lines = [0, 5, -5, 2.5, -2.5, 7, -7, 1];
const go = (race: Race) => { while (race.tick < 0) step(race, []); };

describe('track', () => {
  it('is a closed channel that never comes near itself and has no bend too sharp for its width', () => {
    expect(LENGTH).toBeGreaterThan(550);
    for (let i = 0; i < SAMPLES; i++) {
      const a = LINE[i]!, b = LINE[(i + 1) % SAMPLES]!;
      const bend = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz));
      expect(LENGTH / SAMPLES / Math.max(bend, 1e-9)).toBeGreaterThan(SHORE);
      for (let j = i + 1; j < SAMPLES; j++) {
        const gap = (Math.min(j - i, SAMPLES - j + i) * LENGTH) / SAMPLES;
        if (gap > 90) expect(Math.hypot(a.x - LINE[j]!.x, a.z - LINE[j]!.z)).toBeGreaterThan(2 * SHORE + 4);
      }
    }
  });
  it('finds places back, with right as positive', () => {
    for (const s of [0, 100, 333, LENGTH - 2]) for (const side of [-10, 0, 10]) {
      const p = pointAt(s, side), found = locate(p.x, p.z, s + 3);
      expect(found.side).toBeCloseTo(side, 0);
      expect(Math.abs(((found.s - s + LENGTH * 1.5) % LENGTH) - LENGTH / 2)).toBeLessThan(1);
    }
  });
  it('leaves a way for two boats through the ice everywhere', () => {
    for (let s = 0; s < LENGTH; s += 1) {
      const taken = OBSTACLES.filter((o) => Math.abs(between(s, o.s)) < o.radius + 2).map((o) => [o.side - o.radius, o.side + o.radius] as const).sort((a, b) => a[0] - b[0]);
      let from = -bank(s, -1).edge, widest = 0;
      for (const [a, b] of [...taken, [bank(s, 1).edge, 0] as const]) { widest = Math.max(widest, a - from); from = Math.max(from, b); }
      expect(widest, `at ${(s / LENGTH).toFixed(3)}`).toBeGreaterThan(6.5);
    }
  });
  it('can be passed on both sides of every iceberg', () => {
    for (const b of BERGS) for (const side of [1, -1]) {
      for (const o of OBSTACLES) if (Math.abs(between(b.s, o.s)) < 5) expect(bank(o.s, side).edge - side * o.side - o.radius).toBeGreaterThan(6.5);
    }
  });
  it('keeps the start free of ice', () => {
    for (const o of OBSTACLES) expect(Math.abs(between(0, o.s))).toBeGreaterThan(40);
    for (let s = -32; s < 15; s++) for (const side of [1, -1]) expect(bank(s, side).edge).toBeGreaterThan(SHORE - 1);
  });
  it('guides boats around a headland instead of stopping them', () => {
    const race = newRace(1); go(race);
    const b = race.boats[0]!, p = pointAt(0.2 * LENGTH, -14); Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), progress: 0.2 * LENGTH, side: -14 });
    for (let n = 0; n < 10 * RATE; n++) step(race, [encode(1, b.side < -14 ? 1 : 0)]);
    expect(b.progress).toBeGreaterThan(0.26 * LENGTH);
  });
});

describe('race', () => {
  it('holds everyone until the countdown is over', () => {
    const race = newRace(2), at = race.boats[0]!.x;
    while (race.tick < 0) step(race, [encode(1, 0), encode(1, 0)]);
    expect(race.boats[0]!.x).toBe(at);
    for (let n = 0; n < 60; n++) step(race, [encode(1, 0), IDLE]);
    expect(race.boats[0]!.progress).toBeGreaterThan(race.boats[1]!.progress);
  });
  it('steers right with the right key', () => {
    const race = newRace(1); go(race);
    for (let n = 0; n < 60; n++) step(race, [encode(1, 1)]);
    expect(race.boats[0]!.side).toBeGreaterThan(newRace(1).boats[0]!.side);
  });
  it('lets eight boats finish three laps, each with its own time', () => {
    const race = newRace(8);
    while (race.boats.some((b) => !b.finish) && race.tick < 300 * RATE) step(race, race.boats.map((b, n) => bot(b, lines[n])));
    const times = race.boats.map((b) => b.finish / RATE);
    console.log('finish times', times.map((t) => t.toFixed(1)).join(' '), 'lap', LENGTH.toFixed(0), 'm');
    expect(times.every((t) => t > 60 && t < 180)).toBe(true);
    expect(new Set(times).size).toBe(8);
    expect(race.boats[ranking(race.boats)[0]!]!.finish).toBe(Math.min(...race.boats.map((b) => b.finish)));
  });
  it('does not count laps for crossing the line back and forth', () => {
    const race = newRace(1); go(race);
    for (let n = 0; n < 40; n++) for (const gas of [1, -1]) for (let k = 0; k < 150; k++) step(race, [encode(gas, 0)]);
    expect(race.boats[0]!.progress).toBeLessThan(LENGTH);
    expect(race.boats[0]!.finish).toBe(0);
  });
  it('keeps boats in the channel, moving and finite, whatever the keys do', () => {
    let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const race = newRace(8), keys = race.boats.map(() => IDLE); go(race);
    for (let n = 0; n < 120 * RATE; n++) {
      race.boats.forEach((_, i) => { if (random() < 0.03) keys[i] = encode(random() < 0.8 ? 1 : -1, Math.floor(random() * 3) - 1); });
      step(race, keys);
      for (const b of race.boats) { expect(Math.abs(b.side)).toBeLessThan(bank(b.progress, b.side < 0 ? -1 : 1).edge); expect(distanceToLine(b.x, b.z)).toBeLessThan(SHORE + 0.5); expect(speedOf(b)).toBeLessThan(45); }
    }
  });
  it('gets away from the ice with the nose straight against it', () => {
    for (const turn of [Math.PI / 2, -Math.PI / 2]) {
      const race = newRace(1); go(race);
      const b = race.boats[0]!; b.yaw += turn;
      for (let n = 0; n < 4 * RATE; n++) step(race, [encode(1, 0)]);
      const from = b.progress;
      for (let n = 0; n < 12 * RATE; n++) step(race, [n < 90 ? encode(-1, 0) : bot(b)]);
      expect(b.progress).toBeGreaterThan(from + 60);
    }
  });
  it('bumps boats apart without making speed', () => {
    const race = newRace(2); go(race);
    const [a, b] = race.boats as [typeof race.boats[0], typeof race.boats[0]];
    b!.x = a!.x + 1; b!.z = a!.z; a!.vx = 10; b!.vx = -10;
    const bumps = step(race, []);
    expect(bumps.length).toBeGreaterThanOrEqual(2);
    expect(speedOf(a!) + speedOf(b!)).toBeLessThan(20);
  });
  it('goes on the same from a snapshot', () => {
    const race = newRace(3); go(race);
    for (let n = 0; n < 600; n++) step(race, race.boats.map((b) => bot(b)));
    const copy: Race = { tick: race.tick, boats: race.boats.map((b) => unpack(pack(b))), fish: [...race.fish] };
    for (let n = 0; n < 20; n++) { const keys = race.boats.map((b) => bot(b)); step(race, keys); step(copy, keys); }
    race.boats.forEach((b, n) => { expect(Math.hypot(b.x - copy.boats[n]!.x, b.z - copy.boats[n]!.z)).toBeLessThan(0.01); });
  });
  it('lets fish leap over open water only', () => {
    for (let n = 0; n < FISH.length; n++) for (let tick = 0; tick < 400; tick += 3) {
      const f = leapAt(n, tick); if (!f) continue;
      const p = locate(f.x, f.z, FISH[n]!.s);
      expect(Math.abs(p.side)).toBeLessThan(slushFrom(bank(p.s, p.side < 0 ? -1 : 1).edge) - 1);
      for (const o of OBSTACLES) expect(Math.hypot(o.x - f.x, o.z - f.z)).toBeGreaterThan(o.radius + 2);
    }
  });
  it('makes a boat faster for a while when it catches a fish, and takes the fish away', () => {
    let tick = 1; while (!leapAt(0, tick + 1) || leapAt(0, tick + 1)!.part < 0.3) tick++;
    const race = newRace(1); race.tick = tick; const f = leapAt(0, tick + 1)!, p = locate(f.x, f.z, FISH[0]!.s);
    Object.assign(race.boats[0]!, { x: f.x, z: f.z, yaw: Math.atan2(p.tx, p.tz), progress: p.s, side: p.side });
    const quick = race.boats[0]!, slow: Race = { tick, boats: [{ ...quick }], fish: race.fish.map(() => Infinity) };
    for (let n = 0; n < 100; n++) { step(race, [encode(1, 0)]); step(slow, [encode(1, 0)]); }
    expect(quick.boost).toBe(BOOST - 99);
    expect(speedOf(quick)).toBeGreaterThan(speedOf(slow.boats[0]!) + 4);
    expect(race.fish[0]).toBe(tick + 1 + FISH_AWAY);
    for (let n = 0; n < BOOST; n++) step(race, [IDLE]);
    expect(quick.boost).toBe(0);
  });
  it('gives a fish to the nearest bear only, and to nobody who has finished', () => {
    let tick = 1; while (!leapAt(2, tick + 1) || leapAt(2, tick + 1)!.part < 0.3) tick++;
    const f = leapAt(2, tick + 1)!, p = locate(f.x, f.z, FISH[2]!.s);
    const race = newRace(3); race.tick = tick;
    [1.6, -1.2, 0].forEach((off, n) => Object.assign(race.boats[n]!, { x: f.x + off * p.tx, z: f.z + off * p.tz, yaw: Math.atan2(p.tz, -p.tx), progress: p.s + off, side: p.side, finish: n === 2 ? 1 : 0 }));
    step(race, []);
    expect(race.boats.filter((b) => b.boost).length).toBe(1);
    expect(race.boats[2]!.boost).toBe(0);
  });
  it('only knows nine controls', () => {
    expect([0, 8].every(isControl)).toBe(true);
    expect([-1, 9, 1.5, NaN, '1', null].some(isControl)).toBe(false);
    expect(LAPS).toBe(3);
  });
});
