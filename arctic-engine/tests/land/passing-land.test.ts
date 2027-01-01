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
  it('is drawn in full around the eye, and wears the picture everywhere', () => {
    const root = new Group(), wide = new Mesh(flat(400, 20), rock()), small = new Mesh(flat(20, 1), rock()), house = new Mesh(flat(400, 2), Object.assign(new MeshBasicMaterial(), { name: 'af-structure' })), stones = new InstancedMesh(flat(2, 1), rock(), 3), own = wide.material, worn = new MeshBasicMaterial();
    [0, 50, 180].forEach((x, n) => stones.setMatrixAt(n, new Matrix4().makeTranslation(x, 0, 0))); root.add(wide, small, house, stones);
    const pieces = landIn(root); expect(pieces).toEqual([wide, stones]);
    const near = new NearLand(pieces, worn, { reach: 60, square: 100 }); expect(wide.material).toBe(worn); expect(small.material).not.toBe(worn);
    expect(near.look(new Vector3(0, 2, 0))).toBe(4); expect(stones.count).toBe(2); expect(near.look(new Vector3(-150, 2, -150))).toBe(3); expect(stones.visible).toBe(false); expect(near.look(new Vector3(0, 500, 0))).toBe(0);
    const shown = root.children.filter((o): o is Mesh => o instanceof Mesh && o.material === own && !(o instanceof InstancedMesh)); expect(shown).toHaveLength(16); expect(shown.every((m) => m.geometry.attributes.position === wide.geometry.attributes.position)).toBe(true);
  });
});
