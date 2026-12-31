import { expect, test } from 'vitest';
import { swellAt } from '../src/rendering/ocean';
import { swimWake } from '../src/feedback/swim-wake';
import { BEAR, DT } from '../src/simulation/constants';
import type { BearMode } from '../src/simulation/simulation';
import { waterSurfaceAt, SWELL_FADE } from '../src/rendering/water-surface';

test('the swell stays below the lip of the ice and moves without jumps', () => {
  let highest = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (i * 7.31) % 60, z = (i * 3.77) % 90, t = i * 0.13, height = swellAt(x, z, t);
    highest = Math.max(highest, Math.abs(height));
    expect(Math.abs(swellAt(x, z, t + 1 / 60) - height)).toBeLessThan(0.006);
  }
  expect(highest).toBeGreaterThan(0.05);
  expect(highest).toBeLessThan(0.18);
});

test('cosmetic water height uses the same world phase and distance attenuation as the ocean', () => {
  for (let i = 0; i < 250; i++) {
    const x = i * 0.17, z = -i * 0.11, time = i * 0.19;
    const h = swellAt(x, z, time);
    expect(waterSurfaceAt(x, z, time, x, z)).toBeCloseTo(h, 12);
    expect(waterSurfaceAt(x, z, time, x + 20, z)).toBeCloseTo(h * Math.exp(-20 * SWELL_FADE), 12);
    expect(Math.abs(waterSurfaceAt(x, z, time, x + 100, z))).toBeLessThanOrEqual(Math.abs(h));
  }
});

const swimmer = (x = 0, z = 0, vx = 0, vz = 0, mode: BearMode = 'swim') =>
  ({ mode, position: { x, y: BEAR.swimHeight, z }, velocity: { x: vx, y: 0, z: vz } });

test('swim wake follows actual fixed-step movement in world space', () => {
  const before = swimmer();
  const east = swimmer(BEAR.swimSpeed * DT, 0, BEAR.swimSpeed, 0);
  expect(swimWake(before, east)).toEqual({ x: 1, z: 0, strength: 1 });
  const north = swimmer(0, -BEAR.swimSpeed * DT, 0, -BEAR.swimSpeed);
  expect(swimWake(before, north)).toEqual({ x: 0, z: -1, strength: 1 });
  const slow = swimmer(BEAR.swimSpeed * DT / 2, 0, BEAR.swimSpeed, 0);
  expect(swimWake(before, slow).strength).toBeCloseTo(0.5);
  const diagonal = swimWake(before, swimmer(DT, DT, 1, 1));
  expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(1);
  expect(diagonal.strength).toBe(1);
});

test('no propulsion wake on entry, exit, pause in place or non-propulsive contact correction', () => {
  const before = swimmer(), moving = swimmer(DT, 0, 1, 0);
  for (const [a, b] of [
    [swimmer(0, 0, 0, 0, 'air'), moving],
    [before, swimmer(DT, 0, 1, 0, 'climb')],
    [before, swimmer(0, 0, 1, 0)],
    [before, swimmer(DT, 0, 0, 0)],
    [before, swimmer(-DT, 0, 1, 0)],
    [before, swimmer(Number.NaN, 0, 1, 0)],
  ] as const) expect(swimWake(a, b).strength).toBe(0);
  expect(swimWake(before, moving)).toEqual(swimWake(before, moving));
});
