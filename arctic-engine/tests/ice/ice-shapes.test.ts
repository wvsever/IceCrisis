import { describe, expect, it } from 'vitest';
import { chunk, pancake, plate, remnant } from '../../ice/ice-shapes.ts';

describe('shapes of ice', () => {
  it('keeps broken ice within the room that its place was chosen for', () => {
    for (const g of [plate(3, 9, 0.2), plate(41, 9, 0.5), pancake(2), chunk(5, 0), chunk(14)]) { g.computeBoundingBox(); const b = g.boundingBox!; expect(Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z)).toBeLessThan(0.63); }
    for (const g of [remnant(3), remnant(19), remnant(52), remnant(31, true), remnant(44, true)]) { const p = g.attributes.position!; for (let n = 0; n < p.count; n++) expect(Math.hypot(p.getX(n), p.getZ(n))).toBeLessThan(0.75); }
  });
});
