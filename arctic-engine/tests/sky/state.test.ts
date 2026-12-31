import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { blend, CLOUDED, facing, stormy, under, type LightState } from '../../sky/state.ts';
import { DAY, DUSK, GOLDEN, NIGHT } from '../../sky/states.ts';

const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : v instanceof Vector3 ? v.toArray() : v && typeof v === 'object' ? Object.values(v).flatMap(numbers) : []);
const states = { DAY, GOLDEN, DUSK, NIGHT };

describe('a state of the light', () => {
  it('has its sun above the horizon and one long, and no light below zero', () => {
    for (const [name, l] of Object.entries(states)) { expect(l.sun.length(), name).toBeCloseTo(1, 9); expect(l.sun.y, name).toBeGreaterThan(0); const { sun, ...rest } = l; expect(sun).toBeTruthy(); expect(Math.min(...numbers(rest)), name).toBeGreaterThanOrEqual(0); }
  });
  it('turns to another side at its own height', () => {
    const l = facing(GOLDEN, new Vector3(3, 9, 4)); expect(l.sun.length()).toBeCloseTo(1, 9); expect(l.sun.y).toBeCloseTo(GOLDEN.sun.y, 9); expect(l.sun.x / l.sun.z).toBeCloseTo(0.75, 9);
  });
});

describe('blending', () => {
  it('begins and ends at the two states', () => { expect(blend(DAY, NIGHT, 0)).toBe(DAY); expect(blend(DAY, NIGHT, 1)).toBe(NIGHT); });
  it('has no jump on the way, whatever the two are', () => {
    // What reaches the materials: a sun that goes out may move while it is out.
    const seen = (l: LightState) => { const { sun, ...rest } = l, { shine, glare, glow, colour, strength, greyGlow, mirrorSun, night, disc, ...calm } = rest; return [...numbers(calm), ...colour.map((c) => c * strength), ...[shine, glare, glow, greyGlow, mirrorSun].flat(), ...[sun.x, sun.y, sun.z].map((v) => v * strength), night.much, disc]; };
    const all = Object.values(states);
    for (const a of all) for (const b of all) {
      const ends = [seen(a), seen(b)] as const, steps = 200; let was = seen(blend(a, b, 1e-6));
      for (let n = 1; n <= steps; n++) { const now = seen(blend(a, b, Math.min(1 - 1e-6, n / steps))); now.forEach((v, i) => { expect(Math.abs(v - was[i]!)).toBeLessThanOrEqual((Math.max(ends[0][i]!, ends[1][i]!, Math.abs(ends[0][i]!), Math.abs(ends[1][i]!)) * 12) / steps + 1e-6); }); was = now; }
    }
  });
  it('moves a sun that is near, and puts one that is far away out before the other comes up', () => {
    const low = facing(GOLDEN, DAY.sun), half = blend(DAY, low, 0.5); expect(half.sun.angleTo(DAY.sun)).toBeCloseTo(half.sun.angleTo(low.sun), 6); expect(half.strength).toBeGreaterThan(3);
    const dark = blend(DAY, NIGHT, 0.5); expect(dark.strength).toBe(0); expect(blend(DAY, NIGHT, 0.4).sun).toBe(DAY.sun); expect(blend(DAY, NIGHT, 0.6).sun).toBe(NIGHT.sun);
  });
});

describe('weather', () => {
  it('leaves the light alone when there is none', () => { expect(under(NIGHT, stormy(0))).toEqual({ ...NIGHT, disc: 0 }); });
  it('closes the sky and the sight and takes the sun away as a storm grows', () => {
    let was = under(DAY, stormy(0)); for (let s = 0.02; s <= 1.0001; s += 0.02) { const now = under(DAY, stormy(s)); expect(now.sees).toBeLessThan(was.sees); expect(now.strength).toBeLessThan(was.strength); expect(now.closed).toBeGreaterThanOrEqual(was.closed); was = now; }
    expect(was.sees).toBeCloseTo(55, 0); expect(was.closed).toBe(1);
  });
  it('keeps a night dark', () => { const l = under(NIGHT, stormy(1)); expect(l.grey[1] * l.exposure).toBeLessThan(0.1); });
  it('can hide the sun without hiding the land', () => { const l = under(DAY, CLOUDED); expect(l.closed).toBe(1); expect(l.sees).toBeGreaterThan(800); });
});
