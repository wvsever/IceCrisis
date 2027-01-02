import { Texture, Mesh, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { floeGeometry } from '../../ice/floe-shape.ts';
import { IceView } from '../../ice/floes.ts';
import { hummockGeometry, lump } from '../../ice/hummock.ts';
import { depth, type Field, type Floe } from '../../sim/floes.ts';

const floe = (id: number, shape: number[], firm = false): Floe => ({ id, x: 3, z: -2, shape, r: 6, area: 60, firm, scale: 1, crack: 0, due: 0 });
const SHAPES = [[-4, -4, 4, -4, 4, 4, -4, 4], [-4, -3, 1, -5, 5, 1, 0, 4], [-3, -2, 4, -1, -2, 4]];
const each = (g: BufferGeometry, f: (x: number, y: number, z: number) => void) => { const p = g.attributes.position!, index = g.index!; for (let n = 0; n < index.count; n++) { const k = index.getX(n); f(p.getX(k), p.getY(k), p.getZ(k)); } };

describe('floes', () => {
  it('draws nothing outside the outline of the rules, and reaches every side of it', () => {
    for (const [n, shape] of SHAPES.entries()) { const f = floe(n + 1, shape); for (const g of floeGeometry(f)) {
      let least = Infinity; each(g, (x, _, z) => { const { d } = depth(f, x, z); least = Math.min(least, d); }); expect(least).toBeGreaterThan(-0.001); expect(least).toBeLessThan(0.1);
    } }
  });
  it('gives lighter forms further away', () => { const [near, mid, far] = floeGeometry(floe(1, SHAPES[0]!)).map((g) => g.index!.count); expect(mid).toBeLessThan(near! / 1.5); expect(far).toBeLessThan(mid! / 1.5); });
  it('lifts loose ice with the sea that it is given, leaves firm ice alone, and lets go of ice that has gone', () => {
    const view = new IceView(new Texture(), () => 0.5), field: Field = { floes: [floe(1, SHAPES[0]!), floe(2, SHAPES[1]!, true)], rev: 1, nextId: 3, sway: 0, spread: 0 };
    view.update(field, 0, 0, 0, true); expect(view.root.children.map((c) => c.position.y)).toEqual([0.35, 0]);
    view.update({ ...field, floes: [field.floes[1]!], rev: 2 }, 0, 0, 0, true); expect(view.root.children).toHaveLength(2);
    view.update({ ...field, floes: [field.floes[1]!], rev: 2 }, 0, 0, 4, true); expect(view.root.children).toHaveLength(1);
    view.clear(); expect(view.root.children).toHaveLength(0);
  });
  it('gives the same hummock for the same place, not much wider than the rules say', () => {
    const at = { x: 4, z: 9, r: 1.4 }, a = hummockGeometry(at), b = hummockGeometry(at); expect(a.attributes.position!.array).toEqual(b.attributes.position!.array);
    each(a, (x, y, z) => { if (y > 0.6) expect(Math.hypot(x, z)).toBeLessThan(at.r + 0.4); });
  });
  it('has a light form of a hummock for far away, as high and as wide, with a fifth of the triangles', () => {
    for (const at of [{ x: 4, z: 9, r: 1.4 }, { x: -31, z: 80, r: 1.9 }, { x: 12, z: 210, r: 1.2 }]) {
      const near = hummockGeometry(at), far = hummockGeometry(at, true); near.computeBoundingBox(); far.computeBoundingBox();
      expect(far.index!.count).toBeLessThan(near.index!.count / 5); expect(Math.abs(far.boundingBox!.max.y - near.boundingBox!.max.y)).toBeLessThan(0.3);
      each(far, (x, y, z) => { if (y > 0.6) expect(Math.hypot(x, z)).toBeLessThan(at.r + 0.4); });
    }
  });
  it('draws a hummock lighter from far away and in the mirror', () => {
    const view = new IceView(new Texture(), () => 0.5), field: Field = { floes: [floe(1, SHAPES[0]!)], rocks: [{ x: 0, z: 0, r: 1.4 }], rev: 1, nextId: 2, sway: 0, spread: 0 }; view.update(field, 0, 0, 0, true);
    const heap = view.root.children.find((o) => o instanceof Mesh && o.geometry.attributes.pile) as Mesh, count = () => heap.geometry.index!.count;
    view.grade(new Vector3(0, 2, 10)); const near = count(); view.grade(new Vector3(0, 2, 40)); const far = count(); expect(far).toBeLessThan(near / 5);
    view.grade(new Vector3(0, 2, 10), 1); expect(count()).toBe(far); view.grade(new Vector3(0, 2, 10)); expect(count()).toBe(near);
  });
  it('builds the heap from lumps that fill their cube and are always the same', () => {
    for (const tall of [false, true]) for (const seed of [1, 5, 31]) { const g = lump(seed, tall); g.computeBoundingBox(); const { min, max } = g.boundingBox!; for (const v of [...max.toArray(), ...min.toArray().map((c) => -c)]) expect(v).toBeCloseTo(0.5, 5); expect(lump(seed, tall).attributes.position!.array).toEqual(g.attributes.position!.array); }
  });
});
