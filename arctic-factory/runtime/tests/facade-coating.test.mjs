import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSurfaces, SURFACES } from '../src/structure.js';

const materials = SURFACES.flatMap(([name, textured], surfaceIndex) => textured ? [{
  name, surfaceIndex, resolution: 128,
  maps: Object.fromEntries(['baseColor', 'normal', 'orm', 'paint'].map(key => [key, { path: `${name}/${key}.png` }])),
}] : []);

test('new facade coating appends without reindexing old material tables', () => {
  assert.deepEqual(SURFACES[16], ['facade-coating', true]);
  assert.deepEqual(SURFACES.slice(17, 19), [['coated-aluminium', true], ['brushed-stainless', true]]);
  assert.equal(normalizeSurfaces({ materials: materials.slice(0, 13) }).length, 13);
  assert.equal(normalizeSurfaces({ materials: materials.slice(0, 14), surfaceLayout: 'facade-coating-v1' }).at(-1).name, 'facade-coating');
  assert.equal(normalizeSurfaces({ materials: materials.slice(0, 16), surfaceLayout: 'architectural-metals-v1' }).at(-1).name, 'brushed-stainless');
  assert.deepEqual(SURFACES[19], ['concrete-paving', true]);
  assert.equal(normalizeSurfaces({ materials: materials.slice(0, 17), surfaceLayout: 'architectural-paving-v1' }).at(-1).name, 'concrete-paving');
  assert.throws(() => normalizeSurfaces({ materials, surfaceLayout: 'architectural-metals-v1' }));
  assert.throws(() => normalizeSurfaces({ materials: materials.slice(0, 16), surfaceLayout: 'architectural-paving-v1' }));
  assert.throws(() => normalizeSurfaces({ materials, surfaceLayout: 'facade-coating-v1' }));
  assert.throws(() => normalizeSurfaces({ materials: materials.slice(1) }));
});

test('road paint appends at index 20; old material tables remain exact prefixes', () => {
  assert.deepEqual(SURFACES[20], ['road-paint', true]);
  assert.equal(normalizeSurfaces({ materials, surfaceLayout: 'road-paint-v1' }).at(-1).name, 'road-paint');
  assert.equal(normalizeSurfaces({ materials: materials.slice(0, 17), surfaceLayout: 'architectural-paving-v1' }).at(-1).name, 'concrete-paving');
  assert.throws(() => normalizeSurfaces({ materials, surfaceLayout: 'architectural-paving-v1' }));
  assert.throws(() => normalizeSurfaces({ materials: materials.slice(0, 17), surfaceLayout: 'road-paint-v1' }));
});
