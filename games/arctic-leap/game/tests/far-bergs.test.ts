import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { farBergGeometry } from '../src/rendering/far-ice';
import { byLooks, SCENERY } from '../src/rendering/scenery';
import { decorate, type BergKind } from '../src/world/decoration';
import { generateCourse } from '../src/world/generate';

/** No more than the icebergs that were made in code before had. */
const MOST_TRIANGLES = 1710;

describe.each([1, 2, 3, 7])('distant icebergs of seed %i', (seed) => {
  const course = generateCourse(seed), original = JSON.stringify(course), { farBergs } = decorate(course);

  test('keep to their place and size, with whole surfaces', () => {
    for (const b of farBergs) {
      const geometry = farBergGeometry([b]), { position, normal, aLocal } = geometry.attributes, p = new Vector3();
      let top = -Infinity, foot = Infinity;
      for (let i = 0; i < position!.count; i++) {
        p.fromBufferAttribute(position!, i);
        expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeLessThan(b.width * 0.75);
        top = Math.max(top, p.y); foot = Math.min(foot, p.y);
        expect(aLocal!.getY(i)).toBeCloseTo(p.y, 4);
        expect(aLocal!.getX(i)).toBeGreaterThanOrEqual(0); expect(aLocal!.getX(i)).toBeLessThanOrEqual(1);
        expect(p.fromBufferAttribute(normal!, i).length()).toBeCloseTo(1, 3);
      }
      expect(top).toBeCloseTo(b.height, 1);
      expect(foot).toBeLessThan(-0.3); expect(foot).toBeGreaterThanOrEqual(-2);
      expect(aLocal!.itemSize).toBe(4); expect(aLocal!.count).toBe(position!.count);
      expect(geometry.index!.count / 3).toBeLessThanOrEqual(MOST_TRIANGLES);
    }
  });

  test('show their outside, also where they are mirrored', () => {
    for (const b of farBergs) {
      const geometry = farBergGeometry([b]), at = geometry.attributes.position!, index = geometry.index!, u = new Vector3(), v = new Vector3(), w = new Vector3();
      let room = 0;
      for (let i = 0; i < index.count; i += 3) {
        for (const [k, p] of [u, v, w].entries()) { p.fromBufferAttribute(at, index.getX(i + k)); p.x -= b.x; p.z -= b.z; }
        room += u.dot(v.cross(w)) / 6;
      }
      expect(room).toBeGreaterThan(0.1 * b.width * b.depth * b.height);
    }
  });

  test('are always the same, and change nothing of the course', () => {
    const all = farBergGeometry(farBergs), again = farBergGeometry(farBergs), first = farBergGeometry(farBergs.slice(0, 7));
    for (const name of ['position', 'normal', 'aLocal']) expect(again.getAttribute(name).array).toEqual(all.getAttribute(name).array);
    expect(first.attributes.position!.array).toEqual(all.attributes.position!.array.slice(0, first.attributes.position!.array.length));
    expect(JSON.stringify(course)).toBe(original);
  });

  test('lower graphics levels keep the ones that fill most of the view', () => {
    const sorted = byLooks(farBergs), size = (b: (typeof sorted)[number]) => (b.width * b.height) / (b.x ** 2 + b.z ** 2);
    expect(new Set(sorted)).toEqual(new Set(farBergs));
    const kept = sorted.slice(0, SCENERY.low.farBergs).map(size), lost = sorted.slice(SCENERY.low.farBergs).map(size);
    expect(Math.min(...kept)).toBeGreaterThanOrEqual(Math.max(...lost));
  });
});

test('each kind has icebergs of its own, four with the mirrored ones', () => {
  const shapes = (['table', 'dome', 'wedge', 'peaks'] as BergKind[]).flatMap((kind) => [0, 1, 2, 3].map((seed) => farBergGeometry([{ kind, x: 0, z: 0, yaw: 0, width: 40, depth: 24, height: 15, seed }]).attributes.position!.array.join()));
  expect(new Set(shapes).size).toBe(16);
});
