import { Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { landIn, NearLand, squares } from '../../land/passing-land.ts';

const rock = () => Object.assign(new MeshBasicMaterial(), { name: 'af-rock' }), flat = (size: number, parts: number) => new PlaneGeometry(size, size, parts, parts).rotateX(-Math.PI / 2);
const corners = (g: PlaneGeometry) => { const all: string[] = [], { index } = g; for (let n = 0; n < index!.count; n += 3) all.push([0, 1, 2].map((k) => index!.getX(n + k)).join()); return all.sort(); };

describe('land close by', () => {
  it('is cut in squares without losing or turning a triangle', () => {
    const g = flat(400, 20), before = corners(g), lots = squares(g, new Matrix4().makeTranslation(1000, 0, 0), 100);
    expect(corners(g)).toEqual(before); expect(lots).toHaveLength(16); expect(lots.reduce((n, l) => n + l.count, 0)).toBe(g.index!.count);
    for (const { box } of lots) { expect(box.min.x).toBeGreaterThanOrEqual(800); expect(box.max.x).toBeLessThanOrEqual(1200); expect(box.max.x - box.min.x).toBeCloseTo(100, 3); }
  });
  it('keeps the squares of a block together, and its index when that is in order', () => {
    const g = flat(400, 20), before = corners(g), lots = squares(g, new Matrix4(), 50, 4), { index } = g; expect(corners(g)).toEqual(before);
    expect(lots.map((l) => l.block)).toEqual([...lots.map((l) => l.block)].sort((a, b) => a - b)); expect(new Set(lots.map((l) => l.block)).size).toBe(4);
    const again = squares(g, new Matrix4(), 50); expect(g.index).toBe(index); expect(again.map((l) => l.start)).toEqual(lots.map((l) => l.start));
  });
  it('takes what was set down on the land as it is, whole and in its own turn', () => {
    const root = new Group(), fill = new Mesh(flat(60, 6), Object.assign(new MeshBasicMaterial(), { name: 'af-rock/placed' })), own = fill.material, worn = new MeshBasicMaterial(); fill.renderOrder = 6.1; fill.castShadow = true; root.add(fill);
    const near = new NearLand(landIn(root), worn, { reach: 60, square: 20, layer: 1 }); expect(fill.material).toBe(worn); expect(fill.renderOrder).toBe(6); expect(fill.castShadow).toBe(true); expect(near.look(new Vector3(0, 2, 0))).toBe(1);
    const shown: Mesh[] = []; root.traverse((o) => { if (o instanceof Mesh && o.material === own) shown.push(o); }); expect(shown.map((m) => [m.renderOrder, m.geometry.drawRange.count, m.layers.mask])).toEqual([[6.1, fill.geometry.index!.count, 2]]);
  });
  it('has one square of each kind in the first picture, however far, and not in the next', () => {
    const root = new Group(), wide = new Mesh(flat(400, 20), rock()), own = wide.material; root.add(wide); const near = new NearLand(landIn(root), new MeshBasicMaterial(), { reach: 60, square: 100 }), far = new Vector3(5000, 2, 0);
    const shown = () => { let n = 0; root.traverse((o) => { if (o instanceof Mesh && o.material === own && o.visible) n++; }); return n; };
    expect(near.look(far)).toBe(0); expect(shown()).toBe(1); near.look(far); expect(shown()).toBe(0);
  });
  it('is drawn in full around the eye, and wears the picture everywhere', () => {
    const root = new Group(), wide = new Mesh(flat(400, 20), rock()), small = new Mesh(flat(20, 1), rock()), house = new Mesh(flat(400, 2), Object.assign(new MeshBasicMaterial(), { name: 'af-structure' })), stones = new InstancedMesh(flat(2, 1), rock(), 3), own = wide.material, worn = new MeshBasicMaterial();
    [0, 50, 180].forEach((x, n) => stones.setMatrixAt(n, new Matrix4().makeTranslation(x, 0, 0))); root.add(wide, small, house, stones);
    const pieces = landIn(root); expect(pieces).toEqual([wide, stones]);
    const near = new NearLand(pieces, worn, { reach: 60, square: 100 }); expect(wide.material).toBe(worn); expect(small.material).not.toBe(worn);
    expect(near.look(new Vector3(0, 2, 0))).toBe(4); expect(stones.count).toBe(2); expect(near.look(new Vector3(-150, 2, -150))).toBe(3); expect(stones.visible).toBe(false); expect(near.look(new Vector3(0, 500, 0))).toBe(0);
    // Only what is near is in the scene at all: three.js works through everything that hangs in it, seen or not.
    const held = () => { const all: Mesh[] = []; root.traverse((o) => { if (o instanceof Mesh && o.material === own && !(o instanceof InstancedMesh)) all.push(o); }); return all; };
    near.look(new Vector3(5000, 2, 0)); expect(held()).toHaveLength(0); expect(near.look(new Vector3(0, 2, 0))).toBe(4); const shown = held().filter((m) => m.visible); expect(shown).toHaveLength(4); expect(held().length).toBeLessThan(16);
    near.look(new Vector3(5000, 2, 0)); near.look(new Vector3(0, 2, 0)); expect(held().filter((m) => m.visible).every((m) => shown.includes(m))).toBe(true); expect(shown.every((m) => m.geometry.attributes.position === wide.geometry.attributes.position)).toBe(true);
  });
});
