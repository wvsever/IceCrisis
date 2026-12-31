import { describe, expect, test } from 'vitest';
import { SOUND_IDS } from '../src/assets/ids';
import { admit, AMBIENCE_LEVEL, cueFor, CUES, GENERATED, MAX_VOICES, placeSound, type CueName, type Playing } from '../src/audio/mapping';
import { CLIMB_GRIPS, loudness, RATE, SHAKING, synthesize, TAKES } from '../src/audio/synth';
import type { Moment } from '../src/feedback/moments';
import { SHAKE_LENGTH, SHAKE_RATE } from '../../../../arctic-engine/creatures/shake.ts';
import { GRIPS } from '../src/rendering/effects';
import { createRandom } from '../src/simulation/math';

const ears = { x: 0, z: 0, yaw: 0 }, at = (x: number, z: number) => ({ x, y: 0, z }), middle = () => 0.5;
const fish = (x: number, z: number, type: 'fish-cue' | 'fish-out' | 'fish-in' = 'fish-out'): Moment => ({ type, fish: 0, position: at(x, z) });

describe('which sound belongs to a moment', () => {
  test('every moment has its sound, or is meant to be silent', () => {
    const p = at(0, 0), yaw = 0, floe = 0;
    const expected: [Moment, CueName | null][] = [
      [{ type: 'step', position: p, yaw, floe, paw: 'FL', running: true }, 'step'], [{ type: 'stroke', position: p, yaw }, 'stroke'],
      [{ type: 'charge-start' }, null], [{ type: 'charge-cancel' }, null], [{ type: 'charge-full' }, 'charge-full'], [{ type: 'landing-safe' }, 'landing-safe'],
      [{ type: 'launch', position: p, yaw, floe, speed: 6 }, 'jump'], [{ type: 'land', position: p, yaw, floe, speed: 6, inset: 1 }, 'land'],
      [{ type: 'splash', position: p, speed: 6 }, 'splash'], [{ type: 'climb', position: p, yaw, floe }, 'climb'], [{ type: 'climbed', position: p, yaw, floe }, null],
      [fish(1, 1, 'fish-cue'), 'fish-cue'], [fish(1, 1), 'fish-out'], [fish(1, 1, 'fish-in'), 'fish-in'],
      [{ type: 'snap' }, 'snap'], [{ type: 'snap-missed' }, null], [{ type: 'catch', position: p, fish: 0, points: 10 }, 'catch'],
      [{ type: 'streak-lost' }, 'streak-lost'], [{ type: 'energy-low' }, 'energy-low'], [{ type: 'end', arrived: true }, 'arrive'], [{ type: 'end', arrived: false }, 'tired'],
    ];
    for (const [moment, name] of expected) expect(cueFor(moment, ears, middle)?.name ?? null, moment.type).toBe(name);
  });

  test('a harder landing is louder, within limits', () => {
    const land = (speed: number) => cueFor({ type: 'land', position: at(0, 0), yaw: 0, floe: 0, speed, inset: 1 }, ears, middle)!.gain;
    expect(land(8)).toBeGreaterThan(land(4));
    expect(land(100)).toBeLessThan(1.3);
    expect(land(0)).toBeGreaterThan(0.4);
  });

  test('fish come from their own side, for any direction of view, and fade with distance', () => {
    // Looking along +Z with Y up, +X is on the left.
    expect(placeSound({ x: 5, z: 0 }, ears).pan).toBeLessThan(-0.5);
    expect(placeSound({ x: -5, z: 0 }, ears).pan).toBeGreaterThan(0.5);
    expect(placeSound({ x: 0, z: 9 }, ears).pan).toBeCloseTo(0);
    // Turned to face +X, a fish further along +Z is on the right.
    expect(placeSound({ x: 0, z: 5 }, { x: 0, z: 0, yaw: Math.PI / 2 }).pan).toBeGreaterThan(0.5);
    const gains = [1, 5, 10, 20].map((z) => cueFor(fish(0, z), ears, middle)!.gain);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
    expect(cueFor(fish(0, 40), ears, middle)).toBeNull();
    // The announcement matters only for the next gap.
    expect(cueFor(fish(0, 18, 'fish-cue'), ears, middle)).toBeNull();
  });

  test('variation is slight, repeatable, and leaves the informative cues alone', () => {
    const steps = () => { const random = createRandom(5); return Array.from({ length: 200 }, () => cueFor({ type: 'step', position: at(0, 0), yaw: 0, floe: 0, paw: 'FL', running: true }, ears, random)!); };
    expect(steps()).toEqual(steps());
    expect(new Set(steps().map((c) => c.rate)).size).toBeGreaterThan(100);
    for (const { rate, gain } of steps()) { expect(Math.abs(rate - 1)).toBeLessThanOrEqual(0.12); expect(Math.abs(20 * Math.log10(gain))).toBeLessThanOrEqual(1.51); }
    for (const type of ['landing-safe', 'charge-full', 'energy-low'] as const) expect(cueFor({ type }, ears, Math.random)).toMatchObject({ rate: 1, gain: 1, pan: 0 });
  });
});

describe('how many sounds at once', () => {
  const playing = (name: CueName, start: number, end = 10): Playing => ({ name, start, end });

  test('a sound does not start twice at the same moment, and the oldest copy gives way', () => {
    expect(admit([playing('land', 1)], 'land', 1.02).play).toBe(false);
    expect(admit([playing('step', 1), playing('step', 1.2), playing('step', 1.1)], 'step', 2)).toEqual({ play: true, replaces: 0 });
    expect(admit([playing('land', 1, 1.5)], 'land', 2)).toEqual({ play: true, replaces: -1 });
  });

  test('when everything sounds, an important cue replaces the least important, never the other way round', () => {
    const full = [playing('step', 1), playing('step', 1.1), ...Array.from({ length: MAX_VOICES - 2 }, () => playing('arrive', 0))];
    expect(admit(full, 'landing-safe', 2)).toEqual({ play: true, replaces: 0 });
    expect(admit(Array.from({ length: MAX_VOICES }, () => playing('arrive', 0)), 'step', 2).play).toBe(false);
  });
});

describe('generated sounds', () => {
  for (const name of [...SOUND_IDS, ...GENERATED].filter((n) => n !== 'ambience')) test(`${name} is short, clean and the same every time`, () => {
    const [data, ...others] = synthesize(name);
    expect(others).toHaveLength(0);
    expect(data!.every(Number.isFinite)).toBe(true);
    expect(data!.length / RATE).toBeLessThan(name === 'arrive' || name === 'tired' || name === 'splash' ? 2.2 : name === 'ice-crack' || name === 'ice-groan' ? 3.2 : 1.6);
    expect(loudness([data!], RATE)).toBeGreaterThan(0.005);
    // Starts and ends in silence.
    const peak = data!.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    expect(Math.abs(data![0]!)).toBeLessThan(peak * 0.1);
    expect(Math.abs(data!.at(-1)!)).toBeLessThan(peak * 0.001);
    expect(synthesize(name)[0]).toEqual(data);
  });

  test('the ambience is stereo and repeats without a seam', () => {
    const channels = synthesize('ambience');
    expect(channels).toHaveLength(2);
    for (const data of channels) {
      expect(data.every(Number.isFinite)).toBe(true);
      let largest = 0;
      for (let i = 1; i < data.length; i++) largest = Math.max(largest, Math.abs(data[i]! - data[i - 1]!));
      expect(Math.abs(data[0]! - data.at(-1)!)).toBeLessThanOrEqual(largest);
      // As loud just after the seam as just before it.
      const half = RATE / 2, ratio = loudness([data.slice(0, half)], RATE, true) / loudness([data.slice(-half)], RATE, true);
      expect(Math.abs(20 * Math.log10(ratio))).toBeLessThan(4);
    }
  });

  test('footsteps come in versions that differ in grain, each silent at both ends and about as loud', () => {
    const [data] = synthesize('step'), length = data!.length / TAKES.step!, takes = Array.from({ length: TAKES.step! }, (_, i) => data!.slice(i * length, (i + 1) * length));
    expect(Number.isInteger(length)).toBe(true);
    const peak = data!.reduce((a, b) => Math.max(a, Math.abs(b)), 0), levels = takes.map((t) => 20 * Math.log10(loudness([t], RATE)));
    for (const take of takes) { expect(Math.abs(take[0]!)).toBeLessThan(peak * 0.1); expect(Math.abs(take.at(-1)!)).toBeLessThan(peak * 0.001); }
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(4);
    for (let i = 1; i < takes.length; i++) expect(takes[i]).not.toEqual(takes[0]);
  });

  test('climbing out and shaking dry keep time with the picture', () => {
    expect(SHAKING).toEqual({ rate: SHAKE_RATE, seconds: SHAKE_LENGTH });
    const down = GRIPS.map(([at]) => at);
    for (const [at] of CLIMB_GRIPS) expect(down).toContain(at);
    const [climb] = synthesize('climb'), part = (from: number, to: number) => loudness([climb!.slice(from * RATE, to * RATE)], RATE);
    // The first paw is heard when it is seen.
    expect(part(CLIMB_GRIPS[0][0], CLIMB_GRIPS[0][0] + 0.06)).toBeGreaterThan(2 * part(CLIMB_GRIPS[0][0] - 0.1, CLIMB_GRIPS[0][0] - 0.02));
  });

  test('ice far away stays below everything that tells the player something', () => {
    for (const ice of ['ice-crack', 'ice-groan'] as const) {
      expect(CUES[ice].ducks).toBeUndefined();
      for (const name of ['landing-safe', 'charge-full', 'energy-low', 'fish-cue', 'fish-out'] as const) { expect(CUES[ice].level).toBeLessThan(CUES[name].level); expect(CUES[ice].rank).toBeLessThan(CUES[name].rank); }
    }
  });

  test('cues stand well above the ambience, and the one for a safe landing above footsteps and fish', () => {
    for (const name of ['landing-safe', 'charge-full', 'energy-low', 'fish-out'] as const) expect(CUES[name].level).toBeGreaterThan(AMBIENCE_LEVEL + 10);
    for (const name of ['step', 'stroke', 'fish-cue', 'fish-out', 'fish-in', 'charge-full'] as const) expect(CUES['landing-safe'].level).toBeGreaterThan(CUES[name].level);
  });
});
