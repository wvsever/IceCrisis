import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three/webgpu';
import { createSun } from '../src/shadows.js';

test('close subject fitting improves first cascade texel size without moving distant split boundaries', () => {
  const sun = createSun({ mapSize: 2048 });
  const camera = new PerspectiveCamera(43, 16 / 9, 0.2, 14000);
  camera.position.set(46, 5, -3739);
  camera.lookAt(35, 7.3, -3716);
  camera.updateMatrixWorld();
  sun.position.set(0.56, 0.47, -0.68);
  sun.updateMatrixWorld();
  sun.shadow.updateMatrices(sun, camera);
  const old = [...sun.shadow.splitDistances], before = sun.shadow.texelMetres.value.x;
  sun.shadow.subjectDistance = Math.hypot(11, 2.3, 23);
  sun.shadow.updateMatrices(sun, camera);
  const next = sun.shadow.splitDistances;
  assert.ok(next[1] < old[1]);
  assert.deepEqual(next.slice(2), old.slice(2));
  assert.ok(sun.shadow.texelMetres.value.x < before * 0.75);
  assert.ok(sun.shadow.handover.value.x > sun.shadow.subjectDistance);
  sun.shadow.subjectDistance = 600;
  sun.shadow.updateMatrices(sun, camera);
  assert.deepEqual(sun.shadow.splitDistances, old);
});
