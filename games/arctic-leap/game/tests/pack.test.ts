import { PerspectiveCamera, type InstancedMesh } from 'three';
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
  expect(triangles[1]).toBeLessThan(triangles[0]! * (shape < PACK_SHAPES - PACK_RIDGED ? 0.3 : 0.6));
});

test.each(Array.from({ length: PACK_SHAPES }, (_, i) => i))('the simple version of shape %i keeps the corners of the full one', (shape) => {
  const rim = (simple: boolean) => {
    const { position } = packGeometry(shape, simple).attributes, places: string[] = [];
    for (let i = 0; i < position!.count; i++) places.push([position!.getX(i), position!.getY(i), position!.getZ(i)].join(' '));
    return places;
  };
  const full = new Set(rim(false)), simple = rim(true);
  // All but the ring under water, whose depth no one sees.
  expect(simple.filter((p) => full.has(p)).length).toBeGreaterThan(simple.length / 2);
});

test('only floes in view are drawn, and distant ones simply', () => {
  const course = courses[0]!, pack = field(course), ice = new PackIce(pack), camera = new PerspectiveCamera(58, 16 / 9, 0.1, 600), { x, z } = course.floes[0]!.anchor;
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
