import { describe, expect, it } from 'vitest';
import { bank, LENGTH, nearest } from '../src/sim/pack-ice.ts';
import { brokenGlacier, rubble, tunnel } from '../src/view/glacier.ts';
import { chunk, pancake, plate, remnant } from '../src/view/ice-shapes.ts';

const { stay, slabs } = brokenGlacier();
type Shape = typeof stay;
/** Edges that only one triangle has, as pairs of rounded corners. */
function rim(g: Shape) {
  const p = g.attributes.position!, at = (n: number) => [p.getX(n), p.getY(n), p.getZ(n)].map((v) => Math.round(v * 1000)).join(' '), edges = new Map<string, number>();
  for (let n = 0; n < p.count; n += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const k = [at(n + a), at(n + b)].sort().join('|'); edges.set(k, (edges.get(k) ?? 0) + 1); }
  return new Set([...edges].filter(([, n]) => n % 2).map(([k]) => k));
}

describe('ice', () => {
  it('leaves no gap in the glacier, before a part comes down and after it', () => {
    const open = rim(stay);
    for (const { front, scar } of slabs) for (const part of [front, scar]) {
      const edge = [...rim(part)], foot = (k: string) => k.split('|').every((c) => Number(c.split(' ')[1]) < -900);
      // All but the lower edge, which is under the snow, is shared with what stays.
      expect(edge.length).toBeGreaterThan(100);
      expect(edge.filter((k) => !open.has(k) && !foot(k))).toEqual([]);
    }
  });
  it('has separate triangles, sound numbers and a depth for every corner', () => {
    for (const g of [stay, tunnel(), ...slabs.flatMap((s) => [s.front, s.scar])]) {
      expect(g.index).toBeNull(); expect(g.attributes.deep!.count).toBe(g.attributes.position!.count);
      for (const a of Object.values(g.attributes)) expect((a.array as Float32Array).every(Number.isFinite)).toBe(true);
    }
  });
  it('keeps glacier, tunnel and rubble out of the channel', () => {
    for (const g of [stay, tunnel(), ...slabs.flatMap((s) => [s.front, s.scar])]) {
      const p = g.attributes.position!; let least = Infinity;
      for (let n = 0; n < p.count; n++) { if (p.getY(n) > 5 || p.getY(n) < -0.5) continue; const at = nearest(p.getX(n), p.getZ(n)); least = Math.min(least, at.far - bank(at.s, at.side).edge); }
      expect(least).toBeGreaterThan(-0.6);
    }
    for (const m of rubble(() => 0)) { const x = m.elements[12]!, z = m.elements[14]!, at = nearest(x, z); expect(at.far - bank(at.s, at.side).edge).toBeGreaterThan(0.8); }
    expect(LENGTH).toBeGreaterThan(0);
  });
  it('keeps broken ice within the room that its place was chosen for', () => {
    for (const g of [plate(3, 9, 0.2), plate(41, 9, 0.5), pancake(2), chunk(5, 0), chunk(14)]) { g.computeBoundingBox(); const b = g.boundingBox!; expect(Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z)).toBeLessThan(0.63); }
    for (const g of [remnant(3), remnant(19), remnant(52), remnant(31, true), remnant(44, true)]) { const p = g.attributes.position!; for (let n = 0; n < p.count; n++) expect(Math.hypot(p.getX(n), p.getZ(n))).toBeLessThan(0.75); }
  });
});
