import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BufferAttribute, BufferGeometry, DirectionalLight, Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { shadowReach, shadowShape } from '../src/shade.js';
import { SURFACES } from '../src/structure.js';

const surface = of => SURFACES.findIndex(([name]) => name === of);
/** `all`: triangles as [surface, corner, corner, corner], each a piece of its own. */
function shapeOf(all) {
  const at = [], mask = [], index = [];
  for (const [of, ...corners] of all) for (const c of corners) { index.push(at.length / 3); at.push(...c); mask.push(0, 0, 0, surface(of)); }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setAttribute('_afmask', new BufferAttribute(new Uint8Array(mask), 4, true)); g.setIndex(index); return g;
}
const leaf = (x, y, z) => { const p = [[x, y, z], [x + 0.1, y + 0.02, z + 0.3], [x + 0.2, y, z]], low = p.map(([a, b, c]) => [a, b - 0.001, c]); return [['foliage', ...p], ['foliage', low[2], low[1], low[0]]]; };
const wide = g => { const a = g.getAttribute('position'), v = n => new Vector3().fromBufferAttribute(a, g.index.getX(n)); let sum = 0; for (let n = 0; n < g.index.count; n += 3) { const p = v(n); sum += v(n + 1).sub(p).cross(v(n + 2).sub(p)).length() / 2; } return sum; };
const tree = Array.from({ length: 40 }, (_, n) => leaf(n % 5, 1 + Math.floor(n / 5), (n * 7) % 3)).flat(), twig = [['foliage', [0, 0, 0], [0, 0, 1], [1, 0, 0]], ['foliage', [0, -0.2, 0], [1, -0.2, 0], [0, -0.2, 1]]];

test('the shadow of a tree needs one side of each leaf, and keeps its twigs', () => {
  const shape = shadowShape(shapeOf([...tree, ...twig])); assert.equal(shape.index.count / 3, 42);
});
test('fewer and larger leaves cover as much', () => {
  const one = shadowShape(shapeOf(tree)), two = shadowShape(shapeOf(tree), 2); assert.equal(two.index.count / 3, 20); assert.ok(Math.abs(wide(two) / wide(one) - 1) < 1e-4);
});
test('what has no leaves with two sides keeps its own shape', () => {
  assert.equal(shadowShape(shapeOf([...twig, ...tree.slice(0, 2).filter((_, n) => !n)])), null);
  assert.equal(shadowShape(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3))), null);
});

test('nothing that throws a shadow into the picture is left out, and most of the rest is', () => {
  let seed = 1; const dice = (from, to) => { seed = (seed * 16807) % 2147483647; return from + (to - from) * seed / 2147483647; };
  const reach = shadowReach(), sun = new DirectionalLight(), camera = new PerspectiveCamera(50, 16 / 9, 0.2, 5000); Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 260 }); sun.shadow.camera.updateProjectionMatrix();
  const inside = (c, p) => { const v = p.clone().applyMatrix4(c); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= -1 && v.z <= 1; };
  let needed = 0, kept = 0, all = 0;
  for (let round = 0; round < 40; round++) {
    const way = new Vector3(dice(-1, 1), dice(-0.6, -0.1), dice(-1, 1)).normalize(), target = new Vector3(dice(-20, 20), 2, dice(-20, 20)); sun.target.position.copy(target); sun.position.copy(target).addScaledVector(way, -130);
    camera.position.set(dice(-20, 20), dice(3, 9), dice(-20, 20)); camera.lookAt(dice(-20, 20), 2, dice(-20, 20)); camera.updateMatrixWorld(); reach.aim(camera, sun, 0);
    const lit = sun.shadow.camera.clone(); lit.position.copy(sun.position); lit.lookAt(target); lit.updateMatrixWorld();
    const eye = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), map = new Matrix4().multiplyMatrices(lit.projectionMatrix, lit.matrixWorldInverse);
    for (let n = 0; n < 40; n++) {
      const low = new Vector3(dice(-90, 90), 0, dice(-90, 90)), box = new Box3(low, low.clone().add(new Vector3(5, dice(1, 14), 5))); let meets = false;
      for (let k = 0; k < 60 && !meets; k++) { const from = new Vector3(dice(box.min.x, box.max.x), dice(box.min.y, box.max.y), dice(box.min.z, box.max.z)), at = from.clone().addScaledVector(way, dice(0, from.y / -way.y)); meets = inside(map, from) && inside(eye, at); }
      const kept_ = reach.reaches(box); all++; needed += meets; kept += kept_; if (meets) assert.ok(kept_, `left out a box at ${low.x}, ${low.z}`);
    }
  }
  assert.ok(needed > 100 && kept < all * 0.6, `${needed} needed, ${kept} of ${all} kept`);
});
