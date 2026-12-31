import { MeshStandardMaterial, PerspectiveCamera, type InstancedMesh } from 'three';
import { describe, expect, test } from 'vitest';
import { PACK_FAR, PackIce, packGeometry } from '../src/rendering/pack-ice';
import { SCENERY } from '../src/rendering/scenery';

import { floeTop } from '../src/simulation/course';
import { decorate, routeDistance } from '../src/world/decoration';
import { DEFAULT_SEED, generateCourse } from '../src/world/generate';
import { PACK_CLEARANCE, PACK_CROWN, PACK_PLAIN, PACK_REACH, PACK_RIDGED, PACK_SHAPES, PACK_SMALL, placePack } from '../src/world/pack';

const courses = [1, 2, 7, DEFAULT_SEED].map((seed) => generateCourse(seed));
const field = (course: (typeof courses)[number]) => placePack(course, decorate(course).nearBergs);

describe.each(courses.map((course) => [course.seed, course] as const))('pack ice of seed %i', (_, course) => {
  const pack = field(course);

  test('fills the sea, but never within reach of the player', () => {
    expect(pack.length).toBeGreaterThan(250);
    for (const f of pack) {
      expect(routeDistance(course, f.x, f.z) - f.radius).toBeGreaterThanOrEqual(PACK_CLEARANCE);
      expect(routeDistance(course, f.x, f.z)).toBeLessThanOrEqual(PACK_REACH);
    }
  });

  test('lies apart from each other and from the icebergs', () => {
    const { nearBergs } = decorate(course);
    pack.forEach((a, i) => {
      for (const b of nearBergs) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.radius + b.radius);
      for (const b of pack.slice(i + 1)) if (Math.hypot(a.x - b.x, a.z - b.z) < (a.radius + b.radius) * 0.9) throw new Error('two floes lie in each other');
    });
  });

  test('is small and bare near the course, so that it never looks like the next floe', () => {
    const near = pack.filter((f) => routeDistance(course, f.x, f.z) <= PACK_PLAIN);
    expect(near.length).toBeGreaterThan(20);
    for (const f of near) {
      expect(f.radius).toBeLessThanOrEqual(PACK_SMALL);
      expect(f.bare).toBe(1);
    }
  });

  test('is lower than the floes to land on', () => {
    const lowest = Math.min(...course.floes.map(floeTop));
    for (const f of pack) expect(f.height * PACK_CROWN).toBeLessThan(lowest);
  });
});

test('the same seed gives the same field and leaves the course alone', () => {
  const course = generateCourse(7), plain = JSON.stringify(course);
  expect(field(course)).toEqual(field(generateCourse(7)));
  expect(field(course)).not.toEqual(field(courses[0]!));
  expect(JSON.stringify(course)).toBe(plain);
});

test('the largest floes come first, so that lower graphics levels lose only small ones', () => {
  const pack = field(courses[0]!), widest = (part: typeof pack) => Math.max(...part.map((f) => f.radius));
  expect(widest(pack.slice(0, 20))).toBeGreaterThan(6);
  expect(widest(pack.slice(-20))).toBeLessThan(3.01);
  expect(SCENERY.low.pack).toBeLessThan(SCENERY.medium.pack);
  expect(SCENERY.medium.pack).toBeLessThan(SCENERY.high.pack);
});

test.each(Array.from({ length: PACK_SHAPES }, (_, i) => i))('shape %i is closed, stays in its circle and has a simpler version', (shape) => {
  const triangles = [false, true].map((simple) => {
    const g = packGeometry(shape, simple), { position, normal } = g.attributes;
    for (let i = 0; i < position!.count; i++) {
      expect(Math.hypot(position!.getX(i), position!.getZ(i))).toBeLessThanOrEqual(1);
      expect(Number.isFinite(normal!.getX(i) + normal!.getY(i) + normal!.getZ(i))).toBe(true);
    }
    expect(Math.max(...g.index!.array)).toBe(position!.count - 1);
    if (shape < PACK_SHAPES - PACK_RIDGED) for (let i = 0; i < position!.count; i++) expect(position!.getY(i)).toBeLessThanOrEqual(PACK_CROWN + 1e-6);
    return g.index!.count / 3;
  });
  expect(triangles[1]).toBeLessThan(triangles[0]! * (shape < PACK_SHAPES - PACK_RIDGED ? 0.3 : 0.5));
});

test('only floes in view are drawn, and distant ones simply', () => {
  const course = courses[0]!, pack = field(course), ice = new PackIce(pack, new MeshStandardMaterial()), camera = new PerspectiveCamera(58, 16 / 9, 0.1, 600), { x, z } = course.floes[0]!.anchor;
  const drawn = (yaw: number) => {
    camera.position.set(x, 4, z);
    camera.rotation.set(0, yaw, 0);
    ice.look(camera);
    const meshes = ice.group.children as InstancedMesh[], sum = (from: number) => meshes.filter((_, i) => i % 2 === from).reduce((n, m) => n + (m.visible ? m.count : 0), 0);
    return { near: sum(0), far: sum(1) };
  };
  let turns = 0, near = 0;
  for (let i = 0; i < 8; i++) { const d = drawn((i * Math.PI) / 4); expect(d.near + d.far).toBeLessThan(pack.length); turns += d.near + d.far; near += d.near; }
  expect(turns).toBeGreaterThanOrEqual(pack.length);
  expect(near).toBeGreaterThan(0);
  expect(near).toBeLessThan(turns / 2);
  expect(PACK_FAR).toBeGreaterThan(PACK_CLEARANCE);
  ice.dispose();
});

test.each(Array.from({ length: PACK_SHAPES }, (_, i) => i))('shape %i has a recessed waterline and matching major LOD outline corners', (shape) => {
  const high = packGeometry(shape), low = packGeometry(shape, true);
  const a = high.getAttribute('position'), b = low.getAttribute('position');
  const wet = Array.from({ length: a.count }, (_, i) => i).filter(i => a.getY(i) === 0);
  const spokes = wet.length;
  expect(spokes).toBeGreaterThanOrEqual(12);
  for (let i = 0; i < spokes; i++) {
    const waterline = 2 * spokes + i, lip = 4 * spokes + i;
    expect(wet[i]).toBe(waterline);
    expect(Math.hypot(a.getX(waterline), a.getZ(waterline))).toBeLessThan(Math.hypot(a.getX(lip), a.getZ(lip)));
    if (i % 2 === 0) {
      // Retained major corners have exactly the same deformed lip and keel.
      for (const [hi, lo] of [[i, i / 2], [lip, spokes / 2 + i / 2]] as const) {
        expect([a.getX(hi), a.getY(hi), a.getZ(hi)]).toEqual([b.getX(lo), b.getY(lo), b.getZ(lo)]);
      }
    }
  }
  // The original closed two-ring distant body uses four triangles per major
  // corner; the three representative ridge slabs contribute ten each.
  const ridgeTriangles = shape >= PACK_SHAPES - PACK_RIDGED ? 30 : 0;
  expect(low.index!.count / 3).toBe(4 * (spokes / 2) + ridgeTriangles);
  expect(Math.min(...Array.from({ length: spokes }, (_, i) => a.getY(i)))).toBeLessThan(-2);
  const again = packGeometry(shape);
  expect(again.getAttribute('position').array).toEqual(a.array);
  expect(again.index!.array).toEqual(high.index!.array);
  high.dispose(); low.dispose(); again.dispose();
});

test.each(Array.from({ length: PACK_SHAPES - PACK_RIDGED }, (_, i) => i))('shape %i has a watertight body at both levels', (shape) => {
  for (const simple of [false, true]) {
    const geometry = packGeometry(shape, simple), index = geometry.index!.array;
    const edges = new Map<string, number>();
    for (let i = 0; i < index.length; i += 3) {
      const corners = [index[i]!, index[i + 1]!, index[i + 2]!];
      for (let j = 0; j < 3; j++) {
        const a = corners[j]!, b = corners[(j + 1) % 3]!;
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect([...edges.values()].every(count => count === 2)).toBe(true);
    geometry.dispose();
  }
});

test('decorative planforms include both broad slabs and narrow lead fragments', () => {
  const rimAspect = (shape: number) => {
    const geometry = packGeometry(shape, true);
    const p = geometry.getAttribute('position');
    // Non-ridged far shells contain two rings and two caps.
    const spokes = (p.count - 2) / 2;
    const xs = Array.from({ length: spokes }, (_, i) => p.getX(spokes + i));
    const zs = Array.from({ length: spokes }, (_, i) => p.getZ(spokes + i));
    const aspect = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...zs) - Math.min(...zs));
    geometry.dispose();
    return aspect;
  };
  const broad = rimAspect(0), narrow = rimAspect(1);
  expect(narrow).toBeGreaterThan(1.35);
  expect(narrow).toBeGreaterThan(broad * 1.35);
});

test.each(Array.from({ length: PACK_SHAPES }, (_, i) => i))('shape %i retains non-degenerate triangles in both LODs', (shape) => {
  for (const simple of [false, true]) {
    const geometry = packGeometry(shape, simple), p = geometry.getAttribute('position'), index = geometry.index!.array;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i]!, b = index[i + 1]!, c = index[i + 2]!;
      const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a);
      const vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a);
      expect(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)).toBeGreaterThan(1e-7);
    }
    geometry.dispose();
  }
});

test.each([PACK_SHAPES - PACK_RIDGED, PACK_SHAPES - 1])('ridge family %i keeps the main tilted sails at both levels', (shape) => {
  const near = packGeometry(shape), far = packGeometry(shape, true);
  const a = near.getAttribute('position'), b = far.getAttribute('position');
  // Six eight-vertex plates nearby, three identical representative plates afar.
  const nearStart = a.count - 48, farStart = b.count - 24;
  const point = (p: typeof a, i: number) => [p.getX(i), p.getY(i), p.getZ(i)];
  let mainPeak = 0, rubblePeak = 0;
  for (let n = 0; n < 6; n++) {
    const start = nearStart + n * 8;
    const center = (offset: number) => [0, 2].map(axis =>
      [0, 1, 2, 3].reduce((sum, i) => sum + point(a, start + offset + i)[axis]!, 0) / 4);
    const foot = center(0), crest = center(4);
    expect(Math.hypot(crest[0]! - foot[0]!, crest[1]! - foot[1]!)).toBeGreaterThan(0.02);
    const heights = [4, 5, 6, 7].map(i => a.getY(start + i));
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.01);
    if (n % 2 === 0) {
      mainPeak = Math.max(mainPeak, ...heights);
      for (let i = 0; i < 8; i++) expect(point(a, start + i)).toEqual(point(b, farStart + n / 2 * 8 + i));
    } else {
      rubblePeak = Math.max(rubblePeak, ...heights);
    }
  }
  expect(mainPeak).toBeGreaterThan(rubblePeak);
  near.dispose(); far.dispose();
});
