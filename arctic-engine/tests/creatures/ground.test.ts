import { BoxGeometry, Group, Mesh, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { groundAt } from '../../creatures/ground.ts';

/** A hilly piece of land with a block on it, both turned, moved and scaled. */
function land() {
  const root = new Group(), g = new PlaneGeometry(10, 8, 40, 30).rotateX(-Math.PI / 2), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, 0.3 * Math.sin(p.getX(i) * 1.7) * Math.cos(p.getZ(i) * 2.3));
  const hills = new Mesh(g), block = new Mesh(new BoxGeometry(1, 1, 1));
  hills.position.set(3, 0.4, -2); hills.rotation.y = 0.7; hills.scale.set(1.2, 1, 1.2); block.position.set(4, 0.5, -2);
  for (const m of [hills, block]) m.receiveShadow = true;
  root.add(hills, block); root.updateMatrixWorld(true);
  return { root, hills, block };
}

test('it finds the height that a ray finds', () => {
  const { root } = land(), ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0)); let on = 0, beside = 0;
  for (let i = 0; i < 400; i++) {
    const x = -5 + ((i * 7.31) % 16), z = -10 + ((i * 3.77) % 16); ray.ray.origin.set(x, 5, z);
    const hit = ray.intersectObject(root)[0], y = groundAt(root, x, z);
    if (!hit) { expect(y).toBeNull(); beside++; } else { expect(y).toBeCloseTo(hit.object.worldToLocal(hit.point.clone()).y, 5); on++; }
  }
  expect(on).toBeGreaterThan(100); expect(beside).toBeGreaterThan(50);
});

test('what is hidden, tipped over or no ground is left out', () => {
  const { root, hills, block } = land();
  block.visible = false; expect(groundAt(root, 4, -2)).toBeLessThan(0.31);
  block.visible = true; expect(groundAt(root, 4, -2)).toBeCloseTo(0.5);
  block.receiveShadow = false; expect(groundAt(root, 4, -2)).toBeLessThan(0.31);
  hills.rotation.z = 0.2; root.updateMatrixWorld(true); expect(groundAt(root, 4, -2)).toBeNull();
});
