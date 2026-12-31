import { describe, expect, it } from 'vitest';
import { Box3, Vector3, type BufferGeometry } from 'three';
import { hide, SEALS, seal, WALRUSES, walrus } from '../src/view/animals.ts';
import { gull } from '../src/view/air.ts';

const size = (g: BufferGeometry) => new Box3().setFromBufferAttribute(g.attributes.position as never).getSize(new Vector3());
/** Six times the volume inside the skin. It is below zero when the triangles are inside out. */
const volume = (g: BufferGeometry) => { const p = g.attributes.position!, i = g.index!, [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]; let sum = 0; for (let n = 0; n < i.count; n += 3) sum += a.fromBufferAttribute(p, i.getX(n)).dot(b.fromBufferAttribute(p, i.getX(n + 1)).cross(c.fromBufferAttribute(p, i.getX(n + 2)))); return sum; };
const sound = (g: BufferGeometry) => { for (const name of ['position', 'normal', 'color']) expect(g.attributes[name]!.array.every(Number.isFinite), name).toBe(true); expect(volume(g)).toBeGreaterThan(0); };

describe('animals', () => {
  it('has walruses of the right size that lie on the ice', () => {
    WALRUSES.forEach((w) => { const g = walrus(w), s = size(g), long = Math.max(s.z, s.x); sound(g); expect(long).toBeGreaterThan(w.tusk ? 2.4 : 1.3); expect(long).toBeLessThan(3.9); g.computeBoundingBox(); expect(Math.abs(g.boundingBox!.min.y)).toBeLessThan(0.08); expect(g.index!.count / 3).toBeLessThan(6500); });
  });
  it('has ringed seals of the right size', () => {
    SEALS.forEach((w) => { const g = seal(w), s = size(g); sound(g); expect(s.z).toBeGreaterThan(1.1); expect(s.z).toBeLessThan(1.7); expect(g.index!.count / 3).toBeLessThan(2600); });
  });
  it('has gulls with a span of 1.4 metres', () => { const g = gull(), s = size(g); sound(g); expect(s.x).toBeGreaterThan(1.3); expect(s.x).toBeLessThan(1.5); expect(s.z).toBeLessThan(0.75); expect(g.index!.count / 3).toBeLessThan(1300); });
  it('draws the hide the same way every time', () => { expect(hide(64).image.data).toEqual(hide(64).image.data); });
});
