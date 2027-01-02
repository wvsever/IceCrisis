import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { applyStructureLighting, structureLighting } from '../src/land.js';
import { STRUCTURE_MATERIAL } from '../src/structure.js';

test('structure lighting rejects invalid values before package allocation', () => {
  for (const lampExposure of [-1, Infinity, NaN, '1']) assert.throws(() => structureLighting({ lampExposure }), RangeError);
  assert.throws(() => structureLighting({ castShadows: 1 }), TypeError);
  assert.deepEqual(structureLighting(), { lampExposure: 0, castShadows: false });
});

test('verified structure meshes and instances use host exposure and shadows only', () => {
  const root = new Group(), geometry = new BoxGeometry();
  const structure = new MeshStandardNodeMaterial(), other = new MeshStandardNodeMaterial();
  structure.userData.exposure = { value: 0 };
  const materials = new Map([[STRUCTURE_MATERIAL, structure]]);
  const plain = new Mesh(geometry, other), building = new Mesh(geometry, structure), repeated = new InstancedMesh(geometry, structure, 3);
  plain.receiveShadow = building.receiveShadow = repeated.receiveShadow = true;
  root.add(plain, building, repeated);
  try {
    assert.deepEqual(applyStructureLighting(root, materials, { lampExposure: 1 / 420, castShadows: true }),
      { meshes: 2, instances: 4, shadowCasters: 2, lampExposure: 1 / 420 });
    assert.equal(structure.userData.exposure.value, 1 / 420);
    assert.equal(plain.castShadow, false);
    assert.equal(plain.receiveShadow, true);
    assert.equal(building.castShadow, true);
    assert.equal(repeated.castShadow, true);
    assert.deepEqual(applyStructureLighting(root, materials),
      { meshes: 2, instances: 4, shadowCasters: 0, lampExposure: 0 });
    assert.equal(structure.userData.exposure.value, 0);
    assert.equal(building.castShadow, false);
    assert.equal(repeated.castShadow, false);
    building.castShadow = true;
    plain.castShadow = true;
    assert.deepEqual(applyStructureLighting(root, materials, { castShadows: true }, { boundedShadows: true }),
      { meshes: 2, instances: 4, shadowCasters: 1, lampExposure: 0 });
    assert.equal(repeated.castShadow, false);
    assert.deepEqual(applyStructureLighting(root, materials, undefined, { boundedShadows: true }),
      { meshes: 2, instances: 4, shadowCasters: 1, lampExposure: 0 });
    assert.deepEqual(applyStructureLighting(root, materials, { castShadows: false }, { boundedShadows: true }),
      { meshes: 2, instances: 4, shadowCasters: 0, lampExposure: 0 });
    assert.equal(plain.castShadow, true);
    assert.deepEqual(applyStructureLighting(root, new Map(), { castShadows: true }),
      { meshes: 0, instances: 0, shadowCasters: 0, lampExposure: 0 });
  } finally { repeated.dispose(); geometry.dispose(); structure.dispose(); other.dispose(); }
});

test('optional condensation is validated, applied and reset without changing legacy receipts', () => {
  for (const glazingCondensation of [-0.1, 1.1, Infinity, NaN, '0.5', null]) {
    assert.throws(() => structureLighting({ glazingCondensation }), RangeError);
  }
  const material = new MeshStandardNodeMaterial();
  material.userData.exposure = { value: 0 };
  material.userData.condensation = { value: 0 };
  const materials = new Map([[STRUCTURE_MATERIAL, material]]);
  try {
    assert.equal(applyStructureLighting(new Group(), materials, { glazingCondensation: 0.6 }).glazingCondensation, 0.6);
    assert.equal(material.userData.condensation.value, 0.6);
    const receipt = applyStructureLighting(new Group(), materials);
    assert.equal(material.userData.condensation.value, 0);
    assert.equal('glazingCondensation' in receipt, false);
  } finally { material.dispose(); }
});
