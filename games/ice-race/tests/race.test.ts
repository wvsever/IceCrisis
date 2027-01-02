import { describe, expect, it } from 'vitest';
import { BOOST, decode, encode, IDLE, fallsOf, isControl, isFlying, LAPS, MOST_FISH, newRace as raceOn, pack, ranking, RATE, slipstream, speedOf, step, TAP, unpack, type Boat, type Race } from '../src/sim/race.ts';
import { COLLAPSES, collapsesAt, CRUMBLES, fallsAt, LASTS, NEVER, SPOTS, swell, WARNING, waterAt } from '../src/sim/calving.ts';
import { FISH_AWAY, leapAt as leapOn } from '../src/sim/fish.ts';
import { COURSES, TRIALS } from '../src/sim/courses.ts';
import { seaAt } from '../../../arctic-engine/sim/sea.ts';
import { LEG_PLACES, SLALOM } from '../src/sim/slalom.ts';
import { PACK_ICE } from '../src/sim/pack-ice.ts';
import { PASSAGE, SHIP } from '../src/sim/passage.ts';
import { HARBOUR } from '../src/sim/harbour.ts';
import { SIZES, SPOTS as PLAN, type Spot } from '../src/view/harbour-plan.ts';
import { heart, onRamp, RAMP, rampHeight, SAMPLES } from '../src/sim/track.ts';
import { bot as botOn } from './bot.ts';

const lines = [0, 5, -5, 2.5, -2.5, 7, -7, 1];
const go = (race: Race) => { while (race.tick < 0) step(race, []); };

// Scooters have rules of their own, see snow.test.ts.
describe.each([...COURSES, ...TRIALS].filter((c) => !c.rules).map((c) => [c.name, c] as const))('%s', (_, course) => {
const { bank, between, distanceToLine, FISH, LENGTH, LINE, locate, OBSTACLES, pointAt, RAMPS, SHORE, slushFrom } = course;
const newRace = (boats: number, seed = 1) => raceOn(course, boats, seed), leapAt = (n: number, tick: number) => leapOn(course, n, tick), bot = (b: Boat, line = 0) => botOn(course, b, line);
const openSea = !!course.sea && !course.open;
const start = course.LINE.map((_, n) => (n / SAMPLES) * LENGTH), edge = Math.max(...start.flatMap((s) => [bank(s, -1).edge, bank(s, 1).edge]));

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
      const taken = [...OBSTACLES, ...RAMPS.map((r) => ({ ...r, radius: RAMP.half, wide: RAMP.wide, deep: 0, shut: false }))].filter((o) => Math.abs(between(s, o.s)) < o.deep + o.radius + 2).map((o) => [o.shut && o.side < 0 ? -99 : o.side - o.wide, o.shut && o.side > 0 ? 99 : o.side + o.wide] as const).sort((a, b) => a[0] - b[0]);
      let from = -bank(s, -1).edge, widest = 0;
      for (const [a, b] of [...taken, [bank(s, 1).edge, 0] as const]) { widest = Math.max(widest, a - from); from = Math.max(from, b); }
      expect(widest, `at ${(s / LENGTH).toFixed(3)}`).toBeGreaterThan(6.5);
    }
  });
  it('keeps the middle free of ice that stops a boat', () => {
    for (const o of OBSTACLES) expect(Math.abs(o.side) - o.wide).toBeGreaterThan(course === PACK_ICE ? 8 : 6);
  });
  it('has room for a boat on both sides of every ramp', () => {
    for (const r of RAMPS) for (const side of [1, -1]) for (let d = -RAMP.half; d <= RAMP.half; d++) expect(bank(r.s + d, side).edge - side * r.side - RAMP.wide).toBeGreaterThan(4.5);
  });
  it('keeps the start free of ice', () => {
    for (const o of OBSTACLES) expect(Math.abs(between(0, o.s)) - o.deep).toBeGreaterThan(40);
    for (let s = -32; s < 15; s++) for (const side of [1, -1]) expect(bank(s, side).edge).toBeGreaterThan(SHORE - 1);
  });
  it.runIf(course === PACK_ICE)('guides boats around a headland instead of stopping them', () => {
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
    console.log(course.name, 'finish times', times.map((t) => t.toFixed(1)).join(' '), 'lap', LENGTH.toFixed(0), 'm');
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
      race.boats.forEach((_, i) => { if (random() < 0.03) keys[i] = encode(random() < 0.8 ? 1 : -1, Math.floor(random() * 3) - 1, random() < 0.4, random() < 0.1, random() < 0.05); });
      step(race, keys);
      for (const b of race.boats) { expect(Math.abs(b.side)).toBeLessThan(bank(b.progress, b.side < 0 ? -1 : 1).edge); expect(distanceToLine(b.x, b.z)).toBeLessThan(edge + 0.5); expect(speedOf(b)).toBeLessThan(45); }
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
    const copy: Race = { course, tick: race.tick, boats: race.boats.map((b) => unpack(pack(b))), fish: [...race.fish], seed: race.seed, great: [...race.great] };
    for (let n = 0; n < 20; n++) { const keys = race.boats.map((b) => bot(b)); step(race, keys); step(copy, keys); }
    race.boats.forEach((b, n) => { expect(Math.hypot(b.x - copy.boats[n]!.x, b.z - copy.boats[n]!.z)).toBeLessThan(0.01); });
  });
  it('lets fish leap over open water only', () => {
    for (let n = 0; n < FISH.length; n++) for (let tick = 0; tick < 400; tick += 3) {
      const f = leapAt(n, tick); if (!f) continue;
      const p = locate(f.x, f.z, FISH[n]!.s);
      expect(Math.abs(p.side)).toBeLessThan(slushFrom(bank(p.s, p.side < 0 ? -1 : 1).edge) - 1);
      for (const o of OBSTACLES) expect(Math.hypot(heart(o, f.x, f.z).x - f.x, heart(o, f.x, f.z).z - f.z)).toBeGreaterThan(o.radius + 2);
      for (const r of RAMPS) { const { along, across } = onRamp(r, f.x, f.z); expect(Math.abs(along) > RAMP.half + 2 || Math.abs(across) > RAMP.wide + 2).toBe(true); }
    }
  });
  it('keeps a caught fish until the space bar is tapped, and then makes the boat faster for a while', () => {
    let tick = 1; while (!leapAt(0, tick + 1) || leapAt(0, tick + 1)!.part < 0.3) tick++;
    const race = newRace(1); race.tick = tick; const f = leapAt(0, tick + 1)!, p = locate(f.x, f.z, FISH[0]!.s);
    Object.assign(race.boats[0]!, { x: f.x, z: f.z, yaw: Math.atan2(p.tx, p.tz), progress: p.s, side: p.side });
    const quick = race.boats[0]!, slow: Race = { course, tick, boats: [{ ...quick }], fish: race.fish.map(() => Infinity), seed: 1, great: [] };
    step(race, [encode(1, 0)]); step(slow, [encode(1, 0)]);
    expect([quick.fish, quick.boost]).toEqual([1, 0]);
    expect(race.fish[0]).toBe(tick + 1 + FISH_AWAY); race.fish.fill(Infinity);
    for (let n = 0; n < 5; n++) { step(race, [encode(1, 0, true)]); step(slow, [encode(1, 0, true)]); }
    expect([quick.fish, quick.boost]).toEqual([1, 0]);
    for (let n = 0; n < 100; n++) { step(race, [encode(1, 0)]); step(slow, [encode(1, 0)]); }
    expect([quick.fish, quick.boost]).toEqual([0, BOOST - 100]);
    expect(speedOf(quick)).toBeGreaterThan(speedOf(slow.boats[0]!) + 4); expect(slow.boats[0]!.boost).toBe(0);
    for (let n = 0; n < BOOST; n++) step(race, [IDLE]);
    expect(quick.boost).toBe(0);
  });
  it('uses a fish when the space bar is held on a straight, keeps it while drifting, and one boost at a time', () => {
    const start = () => { const race = newRace(1); go(race); race.fish.fill(Infinity); Object.assign(race.boats[0]!, { fish: 2, vx: Math.sin(race.boats[0]!.yaw) * 20, vz: Math.cos(race.boats[0]!.yaw) * 20 }); return race; };
    const straight = start(); for (let n = 0; n < TAP + 30; n++) step(straight, [encode(1, 0, true)]);
    expect(straight.boats[0]!.fish).toBe(1); expect(straight.boats[0]!.boost).toBeGreaterThan(0);
    for (let n = 0; n < 12; n++) step(straight, [encode(1, 0, n % 4 < 2)]);
    expect(straight.boats[0]!.fish).toBe(1);
    // However short: whoever steers meanwhile only drifts. The other key always works.
    for (const long of [1, 3, TAP, TAP + 10]) {
      const bend = start(); for (let n = 0; n < long; n++) step(bend, [encode(1, n ? 1 : +(long === 1), true)]); step(bend, [encode(1, 1)]); step(bend, [encode(1, 0)]);
      expect([bend.boats[0]!.fish, bend.boats[0]!.boost]).toEqual([2, 0]);
    }
    const other = start(); step(other, [encode(1, 1, false, true)]); expect(other.boats[0]!.fish).toBe(1); expect(other.boats[0]!.boost).toBeGreaterThan(0);
  });
  it('turns tighter while drifting, with the stern out, and gains no speed by it', () => {
    const calm = { ...course, sea: undefined }; // In the air a boat hardly turns, so this is about flat water.
    const turned = (space: boolean) => {
      const race = raceOn(calm, 1), p = pointAt(0.96 * LENGTH, 8); race.tick = 1; race.fish.fill(Infinity);
      const b = race.boats[0]!; Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), vx: p.tx * 28, vz: p.tz * 28, progress: 0.96 * LENGTH, side: 8 });
      for (let n = 0; n < 60; n++) step(race, [encode(1, -1, space)]);
      const way = Math.atan2(b.vx, b.vz); return { way: way - Math.atan2(p.tx, p.tz), slip: b.yaw - way, speed: speedOf(b) };
    };
    const plain = turned(false), drift = turned(true);
    expect(drift.way).toBeGreaterThan(plain.way * 1.2); expect(drift.slip).toBeGreaterThan(plain.slip * 1.5); expect(drift.speed).toBeLessThan(30);
  });
  it('gives nobody more fish for being in front, and lets the lead change', () => {
    let front = 0, back = 0, changes = 0;
    for (let k = 0; k < 5; k++) {
      const race = newRace(8, k * 7919 + 1), had = race.boats.map(() => 0), got = race.boats.map(() => 0); let first = -1;
      while (race.boats.some((b) => !b.finish) && race.tick < 200 * RATE) { step(race, race.boats.map((b, n) => bot(b, lines[(n + k) % 8]))); race.boats.forEach((b, n) => { if (b.fish > had[n]!) got[n]!++; had[n] = b.fish; }); const l = ranking(race.boats)[0]!; if (race.tick > 300 && !race.boats[l]!.finish && l !== first) { if (first >= 0) changes++; first = l; } }
      const order = ranking(race.boats); front += got[order[0]!]! + got[order[1]!]!; back += got[order[6]!]! + got[order[7]!]!;
    }
    expect(front).toBeLessThan(back * 1.4); expect(changes / 5).toBeGreaterThan(4);
  }, 20_000);
  it('pulls a boat along behind another one, but not beside it or far away', () => {
    const behind = (back: number, aside: number) => { const race = newRace(2), p = pointAt(0.97 * LENGTH, 0); race.tick = 1; const yaw = Math.atan2(p.tx, p.tz); [[0, 0], [-back, aside]].forEach(([s, a], n) => Object.assign(race.boats[n]!, { x: p.x + p.tx * s! - p.tz * a!, z: p.z + p.tz * s! + p.tx * a!, yaw, vx: p.tx * 26, vz: p.tz * 26, progress: 0.97 * LENGTH + s!, side: a })); return [slipstream(race, 0), slipstream(race, 1)]; };
    expect(behind(8, 0)).toEqual([0, 1]); expect(behind(8, 4)[1]).toBe(0); expect(behind(30, 0)[1]).toBe(0);
  });
  it('turns off the ice by itself with only the gas held', () => {
    for (let part = 0.02; part < 1; part += 0.07) for (const side of [1, -1]) {
      const race = newRace(1), b = race.boats[0]!, p = pointAt(part * LENGTH, side * 9); race.tick = 1; race.fish.fill(Infinity);
      Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz) - (side * Math.PI) / 2, progress: part * LENGTH, side: side * 9 });
      for (let n = 0; n < (course === PACK_ICE ? 6 : openSea ? 14 : 10) * RATE; n++) step(race, [encode(1, 0)]);
      expect(b.progress, `at ${part.toFixed(2)} ${side}`).toBeGreaterThan(part * LENGTH + 18);
    }
  });
  // A wave can turn a boat that nobody steers, so that it ends up going the wrong way, but nobody stays where they are.
  it('lets nobody get caught between a jetty or a ship and the bank', () => {
    for (const o of OBSTACLES.filter((o) => o.shut)) for (const off of [-o.deep - 6, -o.deep - 3, o.deep + 4]) for (const side of [9, 12, 14.4]) for (const turn of [0, 1.57, -1.57]) {
      const race = newRace(1), b = race.boats[0]!, s = o.s + off, at = side * Math.sign(o.side), p = pointAt(s, at); race.tick = 1; race.fish.fill(Infinity);
      Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz) + turn, progress: s, side: at });
      for (let n = 0; n < (openSea ? 20 : 15) * RATE; n++) step(race, [encode(1, 0)]);
      expect(b.progress, `${o.kind} at ${(o.s / LENGTH).toFixed(3)}, ${off.toFixed(0)} ${side} ${turn}`)[b.progress < s ? 'toBeLessThan' : 'toBeGreaterThan'](b.progress < s ? s - 30 : o.s + o.deep + 4);
    }
  });
  it('puts a boat back in the middle, but gives nobody at speed anything', () => {
    for (let part = 0.02; part < 1; part += 0.005) {
      const race = newRace(1), b = race.boats[0]!, p = pointAt(part * LENGTH, -9); race.tick = 1; race.fish.fill(Infinity);
      Object.assign(b, { x: p.x, z: p.z, yaw: 1, vx: -8 * p.tx, vz: -8 * p.tz, progress: part * LENGTH, side: -9 }); step(race, [encode(0, 0, false, false, true)]);
      const at = pointAt(b.progress), there = course.movingAt(race.tick).filter((o) => Math.abs(between(o.s, b.progress)) < o.deep + o.radius + 3.1); expect(Math.abs(b.side)).toBeLessThan(there.length ? bank(b.progress, Math.sign(b.side)).edge - 2 : 7); for (const o of there) expect(Math.abs(b.side - o.side)).toBeGreaterThan(o.radius + 1.05); expect(b.y).toBeLessThan(0.1); expect(speedOf(b)).toBeLessThan(0.5); expect(Math.cos(b.yaw - Math.atan2(at.tx, at.tz))).toBeGreaterThan(0.99); expect(b.progress).toBeLessThan(part * LENGTH + 1);
      Object.assign(b, { vx: at.tx * 20, vz: at.tz * 20 }); const { x, z } = b; step(race, [encode(1, 0, false, false, true)]); expect(Math.hypot(b.x - x, b.z - z)).toBeGreaterThan(0.2);
    }
  });
  it('rewards a straight landing only', () => {
    const land = (turn: number) => { const race = newRace(1), b = race.boats[0]!, p = pointAt(0.97 * LENGTH); race.tick = 1; race.fish.fill(Infinity); Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz) + turn, vx: p.tx * 26, vz: p.tz * 26, progress: 0.97 * LENGTH, side: 0, y: 0.05, vy: -4, leap: 1 }); while (b.leap && race.tick < 20) step(race, [IDLE]); return speedOf(b); };
    expect(land(0)).toBeGreaterThan(31); expect(land(0.7)).toBeLessThan(27);
  });
  it('gives a fish to the nearest bear only, and to nobody who has finished', () => {
    let tick = 1; while (!leapAt(2, tick + 1) || leapAt(2, tick + 1)!.part < 0.3) tick++;
    const f = leapAt(2, tick + 1)!, p = locate(f.x, f.z, FISH[2]!.s);
    const race = newRace(3); race.tick = tick;
    [0.7, -0.5, 0].forEach((off, n) => Object.assign(race.boats[n]!, { x: f.x + off * p.tx, z: f.z + off * p.tz, yaw: Math.atan2(p.tz, -p.tx), progress: p.s + off, side: p.side, finish: n === 2 ? 1 : 0 }));
    step(race, []);
    expect(race.boats.filter((b) => b.fish).length).toBe(1);
    expect(race.boats[2]!.fish).toBe(0);
    // Who carries enough leaves it to the other.
    const [a, b] = race.boats; const had = a!.fish; race.fish[2] = -1e4; race.tick = tick; a!.fish = had ? MOST_FISH : 0; b!.fish = had ? 0 : MOST_FISH; step(race, []);
    expect([a!.fish, b!.fish]).toEqual(had ? [MOST_FISH, 1] : [1, MOST_FISH]);
  });
  it('makes boats fly from every ramp, over ice and other boats, and lands them in the channel', () => {
    for (const speed of [16, 28, 37]) for (const r of RAMPS) {
      const race = newRace(1), b = race.boats[0]!; race.tick = 1; race.fish.fill(Infinity);
      Object.assign(b, { x: r.x - r.tx * 12, z: r.z - r.tz * 12, yaw: Math.atan2(r.tx, r.tz), vx: r.tx * speed, vz: r.tz * speed, progress: r.s - 12, side: r.side });
      let top = 0, flight = 0, bumps = 0, down = false;
      for (let n = 0; n < 2.5 * RATE; n++) { const hit = step(race, [flight ? bot(b) : encode(1, 0)]); if (flight > 0.5 * RATE && !b.leap) down = true; if (down) break; bumps += hit.filter(() => b.y > 0).length; top = Math.max(top, b.y); if (b.leap) flight++; }
      expect(top).toBeGreaterThan(RAMP.high); expect(top).toBeLessThan(3); expect(flight).toBeGreaterThan(0.6 * RATE); expect(down).toBe(true); expect(bumps).toBe(0);
    }
  });
  it('lets a boat slide off the corner of a ramp without a jump sideways', () => {
    for (const r of RAMPS) for (let off = -4; off <= 4; off += 0.25) {
      const race = newRace(1), b = race.boats[0]!, x = r.x - r.tx * 9 - r.tz * off, z = r.z - r.tz * 9 + r.tx * off, p = locate(x, z, r.s); race.tick = 1; race.fish.fill(Infinity);
      Object.assign(b, { x, z, yaw: Math.atan2(r.tx, r.tz), vx: r.tx * 28, vz: r.tz * 28, progress: p.s, side: p.side });
      for (let n = 0; n < 45; n++) { const was = { ...b }; step(race, [encode(1, 0)]); expect(Math.hypot(b.x - was.x, b.z - was.z) - Math.max(speedOf(was), speedOf(b)) / RATE).toBeLessThan(0.25); }
    }
  });
  it('stops boats at the sides and the high end of a ramp', () => {
    for (const r of RAMPS) for (const [along, across, yaw] of [[RAMP.half + 5, 0, Math.PI], [2.2, RAMP.wide + 5, -Math.PI / 2], [2.2, -RAMP.wide - 5, Math.PI / 2]] as const) {
      const race = newRace(1), b = race.boats[0]!, x = r.x + r.tx * along - r.tz * across, z = r.z + r.tz * along + r.tx * across, p = locate(x, z, r.s); race.tick = 1; race.fish.fill(Infinity);
      const way = Math.atan2(r.tx, r.tz) - yaw; Object.assign(b, { x, z, yaw: way, vx: Math.sin(way) * 10, vz: Math.cos(way) * 10, progress: p.s, side: p.side });
      let hit = 0; for (let n = 0; n < 60; n++) { hit += step(race, [IDLE]).length; const at = onRamp(r, b.x, b.z); if (Math.abs(at.along) < RAMP.half && Math.abs(at.across) < RAMP.wide) expect(rampHeight(at.along) - b.y).toBeLessThan(0.45); }
      expect(hit).toBeGreaterThan(0);
    }
  });
});
});

describe('falling ice', () => {
  const { bank, LENGTH, locate, pointAt } = PACK_ICE, newRace = (boats: number) => raceOn(PACK_ICE, boats);
  it('drops ice into the channel beside both walls, again and again, with a warning', () => {
    for (const s of SPOTS.flat()) { const p = locate(s.x, s.z, s.s), { edge } = bank(p.s, -1); expect(-p.side).toBeLessThan(edge - 2.5); expect(edge + p.side + 6).toBeGreaterThan(8); }
    for (const seed of [1, 77, 123456]) {
      const seen = new Map<number, { from: number; to: number; wall: number }>();
      for (let tick = 0; tick < 100 * RATE; tick++) for (const f of fallsAt(seed, tick)) { const o = seen.get(f.id); if (o) o.to = f.t; else seen.set(f.id, { from: f.t, to: f.t, wall: f.spot.wall }); }
      for (const wall of [0, 1]) expect([...seen.values()].filter((f) => f.wall === wall).length).toBeGreaterThan(8);
      for (const f of seen.values()) expect(f.from).toBeLessThan(-WARNING);
    }
    expect(JSON.stringify(fallsAt(5, 900))).toBe(JSON.stringify(fallsAt(5, 900)));
    expect([1, 2, 3, 4, 5, 6].map((seed) => JSON.stringify(fallsAt(seed, 900).map((f) => f.t))).filter((v, n, all) => all.indexOf(v) === n).length).toBeGreaterThan(3);
  });
  it('brings down a part of the glacier in the second and the third lap, just before the leader gets there', () => {
    const race = newRace(3); race.tick = 1; expect(race.great).toEqual([NEVER, NEVER]);
    for (const [n, c] of COLLAPSES.entries()) {
      const b = race.boats[1]!, p = pointAt(c.at * LENGTH - 2, 0); Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), vx: p.tx * 28, vz: p.tz * 28, progress: c.at * LENGTH - 2, side: 0 });
      step(race, []); expect(race.great[n]).toBe(NEVER);
      for (let k = 0; k < 10; k++) step(race, []);
      const hit = race.great[n]!; expect(hit).toBeGreaterThan(race.tick + (CRUMBLES - 0.2) * RATE);
      const to = (c.part[0] + n + 1) * LENGTH - b.progress; expect(to / 28).toBeGreaterThan(CRUMBLES); expect(to / 28).toBeLessThan(CRUMBLES + 2.5);
      step(race, []); expect(race.great[n]).toBe(hit);
    }
  });
  it('lets nothing small fall where the front is gone, and lets loose blocks finish', () => {
    for (let seed = 1; seed < 80; seed++) {
      const great = [38 * RATE + seed * 5, 69 * RATE + seed * 7], last = new Map<number, number>();
      for (let tick = 0; tick < 110 * RATE; tick += 2) {
        // As in a race, nobody knows of a collapse before it begins to crumble.
        const known = great.map((g) => tick >= g - CRUMBLES * RATE ? g : NEVER), falls = fallsAt(seed, tick, known), now = new Set(falls.map((f) => f.id));
        expect(falls.filter((f) => f.t > 0).length).toBeLessThanOrEqual(6); // The shader of the water knows six.
        for (const [id, t] of last) if (!now.has(id)) { expect(t).toBeGreaterThan(LASTS - 0.1); last.delete(id); }
        for (const f of falls) { last.set(f.id, f.t); if (!f.big && f.spot.wall === 0) collapsesAt(known, tick).forEach((t, n) => { if (t > 0 && f.t < 0) expect(f.spot.s < COLLAPSES[n]!.part[0] * LENGTH || f.spot.s > COLLAPSES[n]!.part[1] * LENGTH).toBe(true); }); }
      }
    }
  });
  it('has waves that run outwards, die down and slope as their height says', () => {
    const spot = SPOTS[0]![1]!, high = (t: number, r: number) => swell([{ id: 0, spot, t }], spot.x + r, spot.z, 9).h;
    expect(high(1, 10)).toBeGreaterThan(1.5); expect(Math.abs(high(1, 45))).toBeLessThan(0.01); expect(high(4, 40)).toBeGreaterThan(0.4); expect(high(4, 40)).toBeLessThan(high(1, 10));
    expect(Math.abs(high(LASTS - 0.01, 75))).toBeLessThan(0.02);
    for (const [x, z] of [[8, 3], [-6, 9], [14, -5]] as const) {
      const f = [{ id: 0, spot, t: 1.3 }], a = swell(f, spot.x + x, spot.z + z, 9), b = swell(f, spot.x + x + 1e-4, spot.z + z, 9), c = swell(f, spot.x + x, spot.z + z + 1e-4, 9);
      const fall = Math.abs(a.h) * 0.06; // The slope leaves out that the wave gets lower further out.
      expect(Math.abs((b.h - a.h) / 1e-4 - a.sx)).toBeLessThan(fall + 0.01); expect(Math.abs((c.h - a.h) / 1e-4 - a.sz)).toBeLessThan(fall + 0.01);
    }
  });
  it('has one height for the water, however it is asked for', () => {
    const race = newRace(1); race.great = [2000, 1e9];
    for (const tick of [700, 2090, 3333]) for (let n = 0; n < 300; n++) { const falls = fallsOf(race, tick), x = -120 + ((n * 37) % 240), z = -90 + ((n * 53) % 170); expect(waterAt(falls, x, z, n % 9, 0.1)).toBeCloseTo(swell(falls, x, z, n % 9, 0.1).h, 12); }
    // Behind the ship as well.
    const behind = raceOn(PASSAGE, 1); let wet = 0;
    for (const tick of [700, 2090]) { const falls = fallsOf(behind, tick), { x: x0, z: z0, ax, az } = falls.find((f) => f.wake)!.wake!; for (let n = 0; n < 200; n++) { const aft = n * 0.3, x = x0 - ax * aft, z = z0 - az * aft, h = swell(falls, x, z, 9).h; if (Math.abs(h) > 0.05) wet++; expect(waterAt(falls, x, z, 9)).toBeCloseTo(h, 12); } }
    expect(wet).toBeGreaterThan(20);
  });
  it('moves boats with the waves, and never leaves one under the ice', () => {
    let tick = 0; while (!fallsAt(1, tick).some((f) => f.t >= 0)) tick++;
    const { spot } = fallsAt(1, tick).find((f) => f.t >= 0)!, race = newRace(2); race.tick = tick - 1;
    [0.4, 9].forEach((off, n) => { const x = spot.x + spot.dx * off, z = spot.z + spot.dz * off, p = locate(x, z, spot.s); Object.assign(race.boats[n]!, { x, z, yaw: Math.atan2(p.tx, p.tz), progress: p.s, side: p.side }); });
    const from = race.boats.map((b) => ({ x: b.x, z: b.z })); let fastest = 0;
    for (let n = 0; n < 4 * RATE; n++) { step(race, []); fastest = Math.max(fastest, speedOf(race.boats[1]!)); }
    expect(fastest).toBeGreaterThan(1.5);
    expect(Math.hypot(race.boats[0]!.x - spot.x, race.boats[0]!.z - spot.z)).toBeGreaterThan(3);
    for (const [n, b] of race.boats.entries()) expect(Math.hypot(b.x - from[n]!.x, b.z - from[n]!.z)).toBeLessThan(32);
  });
  it('is nowhere else', () => {
    for (const c of COURSES) if (!c.calves) { const race = raceOn(c, 1); expect(race.great).toEqual([]); for (let tick = 0; tick < 100 * RATE; tick += 7) expect(fallsOf(race, tick).filter((f) => !f.sea)).toEqual([]); }
  });
});

describe('waves in a channel', () => {
  const race = (course: typeof PACK_ICE) => raceOn(course, 1), straight = (c: typeof PACK_ICE) => { let best = 0, most = 0; for (let n = 0; n < SAMPLES; n++) { const p = c.LINE[n]!, v = c.open!(p.x, p.z); if (v > most) { most = v; best = n; } } return (best / SAMPLES) * c.LENGTH; };
  it.each([PACK_ICE, HARBOUR])('are high on open water, low in sharp bends, and gone at the ice and at every ramp', (c) => {
    const s = straight(c), p = c.pointAt(s); expect(c.open!(p.x, p.z)).toBeGreaterThan(0.95);
    for (const r of c.RAMPS) expect(c.open!(r.x, r.z)).toBeLessThan(0.01);
    for (let k = 0; k < c.LENGTH; k += 5) for (const side of [-1, 1]) { const q = c.pointAt(k, side * c.bank(k, side).edge); expect(c.open!(q.x, q.z)).toBeLessThan(0.12); }
    expect(Math.min(...c.LINE.map((q) => c.open!(q.x, q.z)))).toBeLessThan(0.25);
  });
  it('lift a fast boat off the water and leave a slow one on it', () => {
    const top = (speed: number, high: number) => {
      const c = { ...PACK_ICE, RAMPS: [], calves: false, open: undefined, sea: { ...PACK_ICE.sea!, waves: PACK_ICE.sea!.waves.map((w) => ({ ...w, a: w.a * high })) } }, r = race(c), b = r.boats[0]!; let most = 0;
      for (let from = 0; from < 20; from++) { const p = c.pointAt(0); r.tick = 1 + from * 37; Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), progress: 0, side: 0, y: 0, vy: 0 }); for (let n = 0; n < 60; n++) { const q = c.pointAt(b.progress); b.vx = q.tx * speed; b.vz = q.tz * speed; step(r, [IDLE]); if (n > 5) most = Math.max(most, b.y); } }
      return most;
    };
    const [slow, fast, higher] = [top(5, 1), top(28, 1), top(28, 1.8)]; expect(slow).toBeLessThan(0.1); expect(fast).toBeGreaterThan(0.6); expect(higher).toBeGreaterThan(fast + 0.3); expect(higher).toBeLessThan(5);
  });
  it('are the same for the server and a browser that begins from what the server said', () => {
    const a = race(HARBOUR); for (let n = 0; n < 5 * RATE; n++) step(a, [botOn(HARBOUR, a.boats[0]!)]);
    const b = { ...race(HARBOUR), tick: a.tick, fish: [...a.fish], boats: [unpack(pack(a.boats[0]!))] }; let air = 0;
    for (let n = 0; n < 8 * RATE; n++) { const key = botOn(HARBOUR, a.boats[0]!); step(a, [key]); step(b, [key]); if (a.boats[0]!.y > 0.2) air++; expect(Math.abs(a.boats[0]!.y - b.boats[0]!.y)).toBeLessThan(0.02); }
    expect(air).toBeGreaterThan(5);
  });
});

describe('the open sea', () => {
  const sea = SLALOM.sea!, run = (from: number, to: number) => {
    const race = raceOn(SLALOM, 1), b = race.boats[0]!; let air = 0, all = 0, top = 0;
    while (!b.finish && race.tick < 200 * RATE) { step(race, [botOn(SLALOM, b)]); const part = SLALOM.wrap(b.progress) / SLALOM.LENGTH; if (race.tick < 0 || part < from || part > to) continue; all++; if (isFlying(SLALOM, b)) air++; top = Math.max(top, b.y); }
    return { air: air / all, top };
  };
  it('has waves that slope, rise and run on as their height says', () => {
    for (const [x, z, t] of [[8, 3, 2], [-60, 90, 31], [140, -50, 77.7]] as const) {
      const e = 1e-4, w = seaAt(sea, t, x, z); expect((seaAt(sea, t, x + e, z).h - w.h) / e).toBeCloseTo(w.sx, 3); expect((seaAt(sea, t, x, z + e).h - w.h) / e).toBeCloseTo(w.sz, 3); expect((seaAt(sea, t + e, x, z).h - w.h) / e).toBeCloseTo(w.up, 2);
      expect(swell(fallsOf({ ...raceOn(SLALOM, 1), tick: 0 }, t * RATE), x, z, 1).h).toBeCloseTo(w.h, 9);
    }
    let high = 0, low = 0; for (let n = 0; n < 40_000; n++) { const { h } = seaAt(sea, n * 0.05, n * 0.31, n * 0.17); high = Math.max(high, h); low = Math.min(low, h); }
    expect(high).toBeGreaterThan(1.4); expect(high).toBeLessThanOrEqual(sea.top); expect(low).toBeGreaterThan(-sea.top);
  });
  it('makes boats jump against the waves, and carries them with the waves', () => {
    const against = run(0.28, 0.72), along = run(0.02, 0.2); expect(against.air).toBeGreaterThan(0.12); expect(against.top).toBeGreaterThan(0.6); expect(against.top).toBeLessThan(5); expect(along.air).toBeLessThan(against.air * 0.8);
  });
  it('has a leg of a platform exactly where the rules have one, all inside the measured water', () => {
    const legs = SLALOM.OBSTACLES.filter((o) => o.high > 50); expect(legs.length).toBe(LEG_PLACES.length);
    legs.forEach((o, n) => { const p = LEG_PLACES[n]!; expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeLessThan(0.35); });
    for (const { x, z } of SLALOM.LINE) { expect(Math.abs(x + 0.5)).toBeLessThan(187 - 24); expect(Math.abs(z + 4.5)).toBeLessThan(147 - 24); }
  });
  it('is for a test build only', () => { expect(TRIALS).toContain(SLALOM); expect(COURSES).not.toContain(SLALOM); });
});

describe('the harbour', () => {
  /** Points all around the footprint, and inside it. */
  const footprint = ({ thing, x, z, turn }: Spot) => { const [w, front, back] = SIZES[thing], s = Math.sin(turn), c = Math.cos(turn), at: [number, number][] = []; for (let i = -4; i <= 4; i++) for (let j = 0; j <= 8; j++) { const a = (w * i) / 4, b = -back + ((front + back) * j) / 8; at.push([x + a * c + b * s, z - a * s + b * c]); } return at; };
  it('has nothing on land that stands in the water', () => {
    for (const p of PLAN.filter((p) => !p.afloat)) for (const [x, z] of footprint(p)) { const at = HARBOUR.nearest(x, z); expect(at.far - HARBOUR.bank(at.s, at.side).edge, `${p.thing} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeGreaterThan(p.thing === 'boathouse' ? 0 : 0.6); }
  });
  it('has nothing that stands in something else', () => {
    const inside = ({ thing, x, z, turn }: Spot, [px, pz]: [number, number]) => { const [w, front, back] = SIZES[thing], s = Math.sin(turn), c = Math.cos(turn), a = (px - x) * c - (pz - z) * s, b = (px - x) * s + (pz - z) * c; return Math.abs(a) < w && b < front && b > -back; };
    const clash = PLAN.flatMap((a, n) => PLAN.filter((b, k) => k !== n && footprint(b).some((p) => inside(a, p))).map((b) => `${a.thing} ${a.x.toFixed(0)},${a.z.toFixed(0)} / ${b.thing} ${b.x.toFixed(0)},${b.z.toFixed(0)}`)); expect(clash).toEqual([]);
  });
  it('draws everything that can be hit where the rules have it, and as large', () => {
    for (const o of HARBOUR.OBSTACLES) if (o.kind !== 'growler') {
      const p = PLAN.find((p) => p.thing === o.kind && Math.hypot(p.x - o.x, p.z - o.z) < 16)!, [w, front] = SIZES[p.thing], across = o.kind === 'jetty' || o.kind === 'pier';
      expect(Math.abs((across ? w : front) - o.half - o.radius)).toBeLessThan(0.5); if (!across) expect(Math.abs(w - o.radius)).toBeLessThan(0.5);
    }
  });
});

describe('the icebreaker passage', () => {
  const { bank, LENGTH, movingAt, MOVERS, RAMPS } = PASSAGE;
  it('moves the same way for everyone, whatever was asked before', () => {
    const at = (tick: number) => JSON.stringify(movingAt(tick)), first = at(1234); at(7); at(-90); expect(at(1234)).toBe(first);
    expect(new Set([0, 100, 200].map(at)).size).toBe(3);
    for (const c of COURSES) if (c !== PASSAGE) expect(c.movingAt(500)).toEqual([]);
  });
  it('lets the ship sail on slowly, straight ahead, and stop in time', () => {
    const ship = (tick: number) => movingAt(tick).find((o) => o.kind === 'icebreaker')!, from = ship(-200);
    expect(ship(0).s).toBe(from.s); expect(ship(60 * RATE).s - from.s).toBeCloseTo(60 * SHIP.pace, 5); expect(ship(400 * RATE).s - from.s).toBeCloseTo(SHIP.travel, 5);
    for (let t = 0; t < 200 * RATE; t += 600) expect(ship(t).ax).toBeGreaterThan(0.999);
  });
  it('leaves a way for two boats past the ship and the drifting ice at any time', () => {
    for (let tick = 0; tick < 150 * RATE; tick += 47) for (const o of movingAt(tick).filter((o) => !o.quiet)) for (let d = -o.deep; d <= o.deep; d += 4) {
      const left = o.side - o.wide + bank(o.s + d, -1).edge, right = bank(o.s + d, 1).edge - o.side - o.wide; expect(Math.max(left, right)).toBeGreaterThan(8); if (o.kind === 'icebreaker') expect(Math.min(left, right)).toBeGreaterThan(8);
    }
  });
  it('never brings drifting ice to a ramp, to other ice or to the banks', () => {
    for (let tick = 0; tick < 150 * RATE; tick += 47) { const all = movingAt(tick); all.filter((o) => o.kind === 'floe').forEach((o) => {
      for (const r of RAMPS) { const { along, across } = onRamp(r, o.x, o.z); expect(Math.hypot(Math.max(0, Math.abs(along) - RAMP.half), Math.max(0, Math.abs(across) - RAMP.wide))).toBeGreaterThan(o.radius); }
      for (const p of [...PASSAGE.OBSTACLES, ...all]) if (p !== o) expect(Math.hypot(p.x - o.x, p.z - o.z)).toBeGreaterThan(o.radius + p.radius + 1);
      expect(bank(o.s, Math.sign(o.side) || 1).edge - Math.abs(o.side)).toBeGreaterThan(o.radius + 1);
    }); }
    expect(MOVERS.filter((m) => m.kind === 'floe').length).toBeGreaterThan(6); expect(LENGTH).toBeGreaterThan(800);
  });
  it('has waves behind the ship that slope as they are high, and rise as the time says', () => {
    const falls = fallsOf(raceOn(PASSAGE, 1), 900).filter((f) => f.wake), e = 1e-4, ship = movingAt(900)[0]!; expect(falls.length).toBe(1);
    let top = 0;
    for (let aft = 1; aft < 80; aft += 3) for (const side of [-6, 0, 5]) {
      const x = ship.x - ship.ax * (SHIP.long + aft) - ship.az * side, z = ship.z - ship.az * (SHIP.long + aft) + ship.ax * side, at = swell(falls, x, z, 9); top = Math.max(top, at.h);
      expect(at.sx).toBeCloseTo((swell(falls, x + e, z, 9).h - swell(falls, x - e, z, 9).h) / (2 * e), 4); expect(at.sz).toBeCloseTo((swell(falls, x, z + e, 9).h - swell(falls, x, z - e, 9).h) / (2 * e), 4);
      expect(swell(falls, x, z, 9, 1).h).toBeCloseTo(swell(fallsOf(raceOn(PASSAGE, 1), 840).filter((f) => f.wake), x, z, 9).h, 2);
    }
    expect(top).toBeGreaterThan(0.35); expect(swell(falls, ship.x + ship.ax * 60, ship.z + ship.az * 60, 9).h).toBe(0);
    for (const c of COURSES) if (c !== PASSAGE) expect(fallsOf(raceOn(c, 1), 900).some((f) => f.wake)).toBe(false);
  });
  it('makes fast boats fly off the waves behind the ship', () => {
    const race = raceOn(PASSAGE, 1), b = race.boats[0]!; race.tick = 300; race.fish.fill(Infinity); const s = movingAt(300)[0]!.s - SHIP.long - 45, p = PASSAGE.pointAt(s, 2); let high = 0;
    Object.assign(b, { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), vx: p.tx * 26, vz: p.tz * 26, progress: s, side: 2 });
    for (let n = 0; n < 1.4 * RATE; n++) { step(race, [encode(1, 0)]); high = Math.max(high, b.y); } expect(high).toBeGreaterThan(0.25); expect(high).toBeLessThan(2.5);
  });
  it('stops boats at the ship, and pushes nobody through the ice', () => {
    const race = raceOn(PASSAGE, 1), b = race.boats[0]!; race.tick = 1; race.fish.fill(Infinity);
    for (let n = 0; n < 12 * RATE; n++) step(race, [encode(1, 0)]);
    const ship = movingAt(race.tick)[0]!; expect(Math.hypot(heart(ship, b.x, b.z).x - b.x, heart(ship, b.x, b.z).z - b.z)).toBeGreaterThan(ship.radius);
  });
});

describe('controls', () => {
  it('turns less when a stick turns the wheel less, and then the space bar boosts instead of drifting', () => {
    const turned = (wheel: number) => { const race = raceOn(HARBOUR, 1), b = race.boats[0]!; race.tick = 1; const from = b.yaw; for (let n = 0; n < 50; n++) step(race, [encode(1, wheel)]); return from - b.yaw; };
    // The waves turn a boat as well, so this compares with one that nobody steers.
    const none = turned(0), some = turned(0.4) - none, all = turned(1) - none; expect(some).toBeGreaterThan(all * 0.25); expect(some).toBeLessThan(all * 0.55); expect(turned(-0.4) - none).toBeCloseTo(-some, 1);
    const race = raceOn(HARBOUR, 1), b = race.boats[0]!; race.tick = 1; b.fish = 1; for (let n = 0; n < TAP + 2; n++) step(race, [encode(1, 0.2, true)]); expect(b.boost).toBeGreaterThan(0);
  });
  it('only knows its own controls', () => {
    for (const gas of [-1, 0, 1]) for (const wheel of [-1, 0, 1]) for (const space of [false, true]) for (const boost of [false, true]) for (const back of [false, true]) expect(decode(encode(gas, wheel, space, boost, back))).toEqual({ gas, wheel, space, boost, back });
    for (let n = -5; n <= 5; n++) expect(decode(encode(-1, n / 5, true, false, true))).toEqual({ gas: -1, wheel: n / 5, space: true, boost: false, back: true });
    expect([0, encode(1, 1, true, true, true)].every(isControl)).toBe(true);
    expect([-1, encode(1, 1, true, true, true) + 1, 1.5, NaN, '1', null].some(isControl)).toBe(false);
    expect(LAPS).toBe(3);
  });
});
