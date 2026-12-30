import { expect, test } from 'vitest';
import { FAR_BERG, farBergGeometry } from '../src/rendering/scenery';
import { decorate, type FarBerg } from '../src/world/decoration';
import { generateCourse } from '../src/world/generate';

const { rings: RINGS, spokes: SPOKES } = FAR_BERG, VERTICES = RINGS * (SPOKES + 1) + 1;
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

test('equal-sized berg families have distinct silhouettes within the same mesh budget', () => {
  const base: FarBerg = { kind: 'table', x: 0, z: 0, yaw: 0, width: 40, depth: 24, height: 15, seed: 145 };
  const families = ['table', 'dome', 'wedge', 'peaks'] as const;
  const meshes = families.map(kind => farBergGeometry([{ ...base, kind }]));
  try {
    const arrays = meshes.map(mesh => Array.from(mesh.getAttribute('position').array));
    expect(new Set(arrays.map(a => JSON.stringify(a))).size).toBe(families.length);
    // Compare the average normalized radial reach at the shoulder and lower wall.
    // Tabular shelf fragments retain more of their footprint than eroded domes.
    const radial = (mesh: typeof meshes[number], ring: number) => {
      const p = mesh.getAttribute('position');
      let sum = 0;
      for (let s = 0; s < SPOKES; s++) {
        const i = ring * (SPOKES + 1) + s;
        sum += Math.hypot(p.getX(i) / (base.width / 2), p.getZ(i) / (base.depth / 2));
      }
      return sum / SPOKES;
    };
    const shoulder = (mesh: typeof meshes[number]) => radial(mesh, 5) / radial(mesh, 2);
    expect(shoulder(meshes[0]!)).toBeGreaterThan(shoulder(meshes[1]!) + 0.1);
    expect(shoulder(meshes[0]!)).toBeGreaterThan(shoulder(meshes[3]!) + 0.1);
    for (const mesh of meshes) {
      expect(mesh.getAttribute('position').count).toBe(VERTICES);
      expect(mesh.index!.count).toBe(TRIANGLES * 3);
      expect(mesh.getAttribute('aLocal').count).toBe(VERTICES);
      expect(mesh.getAttribute('aLocal').itemSize).toBe(4);
    }
  } finally { for (const mesh of meshes) mesh.dispose(); }
});
