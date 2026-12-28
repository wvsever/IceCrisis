import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { byLooks, farBergGeometry, SCENERY } from '../src/rendering/scenery';
import { decorate } from '../src/world/decoration';
import { generateCourse } from '../src/world/generate';

describe.each([1, 2, 7])('distant icebergs of seed %i', (seed) => {
  const { farBergs } = decorate(generateCourse(seed));

  test('keep to their place and size, with whole surfaces', () => {
    for (const b of farBergs) {
      const { position, normal } = farBergGeometry([b]).attributes, p = new Vector3();
      let top = 0;
      for (let i = 0; i < position!.count; i++) {
        p.fromBufferAttribute(position!, i);
        expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeLessThan(b.width * 0.75);
        top = Math.max(top, p.y);
        expect(p.fromBufferAttribute(normal!, i).length()).toBeCloseTo(1, 3);
      }
      expect(top).toBeGreaterThan(b.height * 0.55);
      expect(top).toBeLessThan(b.height * 1.35);
    }
  });

  test('close around without a seam in the light', () => {
    for (const b of farBergs) {
      const { position, normal } = farBergGeometry([b]).attributes, spokes = 60;
      for (let first = 0; first + spokes < normal!.count - 1; first += spokes + 1) for (const attribute of [position!, normal!])
        expect(new Vector3().fromBufferAttribute(attribute, first).distanceTo(new Vector3().fromBufferAttribute(attribute, first + spokes))).toBeLessThan(1e-4);
    }
  });

  test('lower graphics levels keep the ones that fill most of the view', () => {
    const sorted = byLooks(farBergs), size = (b: (typeof sorted)[number]) => (b.width * b.height) / (b.x ** 2 + b.z ** 2);
    expect(new Set(sorted)).toEqual(new Set(farBergs));
    const kept = sorted.slice(0, SCENERY.low.farBergs).map(size), lost = sorted.slice(SCENERY.low.farBergs).map(size);
    expect(Math.min(...kept)).toBeGreaterThanOrEqual(Math.max(...lost));
  });
});
