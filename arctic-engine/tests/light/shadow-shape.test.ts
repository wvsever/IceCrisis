import { BoxGeometry, Raycaster, Mesh, MeshBasicMaterial, DoubleSide, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { joined, shadowShape } from '../../light/shadow-shape.ts';

const shapes = [new SphereGeometry(1, 96, 64).translate(0, 1, 0), new BoxGeometry(3, 0.2, 2, 20, 2, 20), new TorusGeometry(0.5, 0.03, 12, 48).translate(0, 2.5, 0)];
it('joins shapes to their corners only, and keeps all triangles', () => {
  const g = joined(shapes); expect(Object.keys(g.attributes)).toEqual(['position']);
  expect(g.index!.count).toBe(shapes.reduce((sum, s) => sum + s.index!.count, 0)); expect(g.attributes.position!.count).toBeLessThan(shapes.reduce((sum, s) => sum + s.attributes.position!.count, 0));
});
it('has far fewer triangles, and no surface has moved further than was allowed', async () => {
  const error = 0.006, light = await shadowShape(shapes, error), whole = joined(shapes), look = new Raycaster(), m = new MeshBasicMaterial({ side: DoubleSide }), a = new Mesh(whole, m), b = new Mesh(light, m);
  expect(light.index!.count).toBeLessThan(whole.index!.count / 4);
  let hits = 0; for (let x = -1.45; x < 1.5; x += 0.13) for (let z = -0.95; z < 1; z += 0.11) {
    look.set(new Vector3(x, 9, z), new Vector3(0, -1, 0)); const [p] = look.intersectObject(a), [q] = look.intersectObject(b); if (!p || !q || Math.hypot(x, z) > 0.85 && Math.hypot(x, z) < 1.05 || Math.abs(z) < 0.05) continue;
    hits++; expect(Math.abs(p.point.y - q.point.y), `${x} ${z}`).toBeLessThan(error * 2.5);
  }
  expect(hits).toBeGreaterThan(200);
});
