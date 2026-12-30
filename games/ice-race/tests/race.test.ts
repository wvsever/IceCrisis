import { describe, expect, it } from 'vitest';
import { encode, IDLE, isControl, LAPS, newRace, pack, ranking, RATE, speedOf, step, unpack, type Race } from '../src/sim/race.ts';
import { distanceToLine, FLOES, LANE, LENGTH, LINE, locate, pointAt, SAMPLES, SHORE } from '../src/sim/track.ts';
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
  it('leaves room beside every floe', () => {
    for (const f of FLOES) expect(LANE + distanceToLine(f.x, f.z) - f.radius).toBeGreaterThan(8);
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
      for (const b of race.boats) { expect(distanceToLine(b.x, b.z)).toBeLessThan(SHORE + 0.5); expect(speedOf(b)).toBeLessThan(45); }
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
    const copy: Race = { tick: race.tick, boats: race.boats.map((b) => unpack(pack(b))) };
    for (let n = 0; n < 20; n++) { const keys = race.boats.map((b) => bot(b)); step(race, keys); step(copy, keys); }
    race.boats.forEach((b, n) => { expect(Math.hypot(b.x - copy.boats[n]!.x, b.z - copy.boats[n]!.z)).toBeLessThan(0.01); });
  });
  it('only knows nine controls', () => {
    expect([0, 8].every(isControl)).toBe(true);
    expect([-1, 9, 1.5, NaN, '1', null].some(isControl)).toBe(false);
    expect(LAPS).toBe(3);
  });
});
