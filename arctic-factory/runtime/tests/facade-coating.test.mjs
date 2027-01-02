import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSurfaces, SURFACES } from '../src/structure.js';

const materials = SURFACES.flatMap(([name, textured], surfaceIndex) => textured ? [{
  name, surfaceIndex, resolution: 128,
  maps: Object.fromEntries(['baseColor', 'normal', 'orm', 'paint'].map(key => [key, { path: `${name}/${key}.png` }])),
}] : []);

test('new facade coating appends without reindexing old material tables', () => {
  assert.deepEqual(SURFACES[16], ['facade-coating', true]);
  assert.equal(normalizeSurfaces({ materials: materials.slice(0, -1) }).length, 13);
  assert.equal(normalizeSurfaces({ materials, surfaceLayout: 'facade-coating-v1' }).at(-1).name, 'facade-coating');
  assert.throws(() => normalizeSurfaces({ materials: materials.slice(0, -1), surfaceLayout: 'facade-coating-v1' }));
  assert.throws(() => normalizeSurfaces({ materials: materials.slice(1) }));
});
