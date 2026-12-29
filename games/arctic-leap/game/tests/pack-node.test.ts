import { InstancedMesh, PerspectiveCamera, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { PackIce } from '../src/rendering/pack-ice';
import { SceneryCullCamera, usePackNodeMaterial } from '../src/rendering/pack-node';
import type { PackFloe } from '../src/world/pack';

const piece = (x: number, z: number, bare: number, shape = 0): PackFloe => ({
  x, z, bare, shape, radius: 2, height: 0.15, yaw: 0.2, stretch: 0.85, tilt: 0.01, tiltTowards: 1, tone: 0.5,
});
const meshes = (pack: PackIce) => pack.group.children as InstancedMesh[];
const snapshot = (pack: PackIce) => meshes(pack).map(m => ({
  count: m.count, visible: m.visible,
  matrices: Array.from(m.instanceMatrix.array.slice(0, m.count * 16)),
  looks: Array.from(m.geometry.getAttribute('aPack').array.slice(0, m.count * 2)),
}));
function dispose(pack: PackIce) {
  const materials = new Set(meshes(pack).flatMap(m => Array.isArray(m.material) ? m.material : [m.material]));
  for (const m of meshes(pack)) m.geometry.dispose();
  for (const m of materials) m.dispose();
  pack.dispose();
}

test('node pack preserves geometry and instance buffers and replaces the shared legacy material once', () => {
  const pack = new PackIce([piece(0, -20, 1), piece(0, -80, 0, 1)]);
  const before = meshes(pack).map(m => ({ geometry: m.geometry, matrix: m.instanceMatrix, look: m.geometry.getAttribute('aPack') }));
  const old = meshes(pack)[0]!.material as import('three').Material;
  let disposed = 0; old.addEventListener('dispose', () => disposed++);
  usePackNodeMaterial(pack);
  const material = meshes(pack)[0]!.material;
  expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
  expect(meshes(pack).every(m => m.material === material)).toBe(true);
  expect(meshes(pack).map(m => ({ geometry: m.geometry, matrix: m.instanceMatrix, look: m.geometry.getAttribute('aPack') }))).toEqual(before);
  usePackNodeMaterial(pack);
  expect(meshes(pack)[0]!.material).toBe(material);
  expect(disposed).toBe(1);
  dispose(pack);
});

test('WebGPU camera adapter preserves near/far compaction and appearance at each bearing', () => {
  const pack = new PackIce([piece(0, -20, 1), piece(0, -80, 0), piece(0, 20, 0), piece(70, 0, 0, 2)]);
  const camera = new PerspectiveCamera(58, 16 / 9, 0.15, 600), adapter = new SceneryCullCamera();
  camera.position.set(0, 4, 0);
  for (const yaw of [0, Math.PI / 2, Math.PI, 0]) {
    camera.rotation.set(0, yaw, 0);
    camera.coordinateSystem = WebGLCoordinateSystem; camera.updateProjectionMatrix();
    expect(adapter.view(camera)).toBe(camera);
    pack.look(camera);
    const expected = snapshot(pack);
    camera.coordinateSystem = WebGPUCoordinateSystem; camera.updateProjectionMatrix();
    const projection = camera.projectionMatrix.clone();
    const converted = adapter.view(camera);
    expect(converted.coordinateSystem).toBe(WebGLCoordinateSystem);
    expect(camera.coordinateSystem).toBe(WebGPUCoordinateSystem);
    expect(camera.projectionMatrix.equals(projection)).toBe(true);
    pack.look(converted);
    expect(snapshot(pack)).toEqual(expected);
  }
  dispose(pack);
});

test('empty pack requires no node material', () => {
  const pack = new PackIce([]);
  usePackNodeMaterial(pack);
  expect(pack.group.children).toHaveLength(0);
  pack.dispose();
});
