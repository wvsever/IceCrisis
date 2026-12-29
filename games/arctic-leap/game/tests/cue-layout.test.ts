import { expect, test } from 'vitest';
import { BEAR_CLEARANCE, landingMarkSize, TRAJECTORY_DOTS, visitTrajectoryDots } from '../src/rendering/cue-layout';
import type { Vec3 } from '../src/simulation/math';

const p = (x: number, y = 0, z = 0): Vec3 => ({ x, y, z });
const dots = (path: Vec3[]) => {
  const result: Vec3[] = [];
  visitTrajectoryDots(path, (x, y, z) => result.push({ x, y, z }));
  return result;
};

test('safe mark footprint responds to predicted edge clearance, not a new collision rule', () => {
  expect(landingMarkSize({ verdict: 'safe', inset: 0.25 })).toBe(0.25);
  expect(landingMarkSize({ verdict: 'safe', inset: 2 })).toBe(0.42);
  expect(landingMarkSize({ verdict: 'uncertain', inset: -0.2 })).toBe(0.29);
  expect(landingMarkSize({ verdict: 'water', inset: -Infinity })).toBe(0.34);
});

test('uneven simulation samples produce evenly spaced dots on a straight path', () => {
  const path = [p(0), p(1), p(1.1), p(1.12), p(2), p(2), p(5), p(8)];
  const before = structuredClone(path);
  const marks = dots(path);
  expect(marks.length).toBeGreaterThan(5);
  expect(marks.length).toBeLessThanOrEqual(TRAJECTORY_DOTS);
  const spacing = marks[1]!.x - marks[0]!.x;
  expect(spacing).toBeGreaterThanOrEqual(0.48 - 1e-9);
  for (let i = 1; i < marks.length; i++) expect(marks[i]!.x - marks[i - 1]!.x).toBeCloseTo(spacing, 8);
  expect(marks[0]!.x).toBeGreaterThan(BEAR_CLEARANCE);
  expect(marks.at(-1)!.x).toBeCloseTo(7.6, 8);
  expect(path).toEqual(before);
});

test('short, empty and degenerate paths produce no distracting dots', () => {
  for (const path of [[], [p(0)], [p(0), p(0)], [p(0), p(1), p(1.1)]]) expect(dots(path)).toEqual([]);
});

test('curved paths stay on the original segments and clear both endpoints', () => {
  const path = [p(0), p(1), p(3, 0), p(3, 3), p(5, 3)];
  const marks = dots(path);
  expect(marks.length).toBeGreaterThan(2);
  for (const m of marks) {
    expect(m.z).toBe(0);
    expect(m.x >= 1 && (m.y === 0 || m.x === 3 || m.y === 3)).toBe(true);
    expect(Math.hypot(m.x, m.z)).toBeGreaterThanOrEqual(BEAR_CLEARANCE);
    expect(Math.hypot(m.x - 5, m.y - 3, m.z)).toBeGreaterThanOrEqual(0.4 - 1e-9);
  }
  expect(dots([p(0), p(1), p(100)]).length).toBe(TRAJECTORY_DOTS);
});
