import { expect, test } from 'vitest';
import { farBergGeometry } from '../src/rendering/scenery';
import { decorate } from '../src/world/decoration';
import { generateCourse } from '../src/world/generate';

const RINGS = 7, SPOKES = 60, VERTICES = RINGS * (SPOKES + 1) + 1;
const TRIANGLES = (RINGS - 1) * SPOKES * 2 + SPOKES;

test.each([1, 3, 7])('distant iceberg geometry is deterministic, bounded and seam-continuous for seed %i', seed => {
  const course = generateCourse(seed), original = JSON.stringify(course);
  const plan = decorate(course), bergs = plan.farBergs;
  const geometry = farBergGeometry(bergs), again = farBergGeometry(bergs);
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  expect(position.count).toBe(VERTICES * bergs.length);
  expect(geometry.getAttribute('aLocal').itemSize).toBe(4);
  expect(geometry.index!.count).toBe(TRIANGLES * 3 * bergs.length);
  expect(Array.from(position.array)).toEqual(Array.from(again.getAttribute('position').array));
  expect(Array.from(normal.array)).toEqual(Array.from(again.getAttribute('normal').array));
  for (let i = 0; i < position.count; i++) {
    expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true);
    expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 4);
    const b = bergs[Math.floor(i / VERTICES)]!;
    expect(Math.hypot(position.getX(i) - b.x, position.getZ(i) - b.z)).toBeLessThan(b.width);
    expect(position.getY(i)).toBeGreaterThanOrEqual(-2);
    expect(position.getY(i)).toBeLessThan(b.height * 1.4);
  }
  for (let b = 0; b < bergs.length; b++) for (let ring = 0; ring < RINGS; ring++) {
    const a = b * VERTICES + ring * (SPOKES + 1), z = a + SPOKES;
    for (const attr of [position, normal]) {
      expect(attr.getX(a)).toBe(attr.getX(z));
      expect(attr.getY(a)).toBe(attr.getY(z));
      expect(attr.getZ(a)).toBe(attr.getZ(z));
    }
  }
  const low = farBergGeometry(bergs.slice(0, 7));
  expect(Array.from(low.getAttribute('position').array)).toEqual(Array.from(position.array).slice(0, low.getAttribute('position').array.length));
  expect(JSON.stringify(course)).toBe(original);
  expect(decorate(course)).toEqual(plan);
  geometry.dispose(); again.dispose(); low.dispose();
});
