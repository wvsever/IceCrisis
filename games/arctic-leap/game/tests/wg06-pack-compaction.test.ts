import { MeshStandardMaterial, DynamicDrawUsage, InstancedMesh, PerspectiveCamera, type InstancedBufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { PackIce } from '../src/rendering/pack-ice';
import type { PackFloe } from '../src/world/pack';

const piece = (z: number, tone: number): PackFloe => ({
  x: 0, z, tone, bare: tone, shape: 0, radius: 2, height: 0.15,
  yaw: 0.2, stretch: 0.85, tilt: 0.01, tiltTowards: 1,
});
const appearance = (m: InstancedMesh) => m.geometry.getAttribute('aPack') as InstancedBufferAttribute;
const versions = (m: InstancedMesh) => [m.instanceMatrix.version, appearance(m).version];
const snapshot = (m: InstancedMesh) => ({
  count: m.count, visible: m.visible,
  matrices: Array.from(m.instanceMatrix.array.slice(0, m.count * 16)),
  looks: Array.from(appearance(m).array.slice(0, m.count * 2)),
});
const translations = (m: InstancedMesh) => Array.from({ length: m.count }, (_, i) => m.instanceMatrix.array[i * 16 + 14]);

test('static pack retains ordered near/far prefixes and skips redundant upload requests', () => {
  const pack = new PackIce([piece(-20, 0.25), piece(-80, 0.5), piece(-30, 0.75), piece(20, 1)], new MeshStandardMaterial());
  const [near, far] = pack.group.children as [InstancedMesh, InstancedMesh];
  const camera = new PerspectiveCamera(58, 16 / 9, 0.15, 600);
  camera.position.set(0, 4, 0);
  try {
    pack.look(camera);
    expect(translations(near)).toEqual([-20, -30]);
    expect(translations(far)).toEqual([-80]);
    expect(snapshot(near).looks).toEqual([0.25, 0.25, 0.75, 0.75]);
    expect(snapshot(far).looks).toEqual([0.5, 0.5]);
    const original = [snapshot(near), snapshot(far)];
    for (const mesh of [near, far]) {
      expect(mesh.instanceMatrix.usage).toBe(DynamicDrawUsage);
      expect(appearance(mesh).usage).toBe(DynamicDrawUsage);
      expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: mesh.count * 16 }]);
      expect(appearance(mesh).updateRanges).toEqual([{ start: 0, count: mesh.count * 2 }]);
    }
    const before = [versions(near), versions(far)];
    // No renderer has consumed the pending ranges. Repeated views must
    // neither enqueue uploads nor discard those outstanding requests.
    for (let i = 0; i < 10; i++) {
      camera.position.x = i * 0.01;
      pack.look(camera);
    }
    expect([versions(near), versions(far)]).toEqual(before);
    expect([snapshot(near), snapshot(far)]).toEqual(original);
    expect(near.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 32 }]);

    // Camera motion moves the far piece into near LOD and hides the others.
    camera.position.set(0, 4, -40);
    pack.look(camera);
    expect(translations(near)).toEqual([-80]);
    expect(snapshot(near).looks).toEqual([0.5, 0.5]);
    expect(far.count).toBe(0);
    expect(far.visible).toBe(false);
    expect(versions(far)).toEqual(before[1]);
    expect(near.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 }]);
    expect(appearance(near).updateRanges).toEqual([{ start: 0, count: 2 }]);

    camera.position.set(0, 4, 0);
    pack.look(camera);
    expect([snapshot(near), snapshot(far)]).toEqual(original);
    expect(near.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 32 }]);
    expect(far.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 }]);
    // Emulate renderer consumption, then verify no new range is requested.
    for (const mesh of [near, far]) {
      mesh.instanceMatrix.clearUpdateRanges();
      appearance(mesh).clearUpdateRanges();
    }
    const stable = [versions(near), versions(far)];
    pack.look(camera);
    expect([versions(near), versions(far)]).toEqual(stable);
    for (const mesh of [near, far]) {
      expect(mesh.instanceMatrix.updateRanges).toEqual([]);
      expect(appearance(mesh).updateRanges).toEqual([]);
    }
  } finally {
    near.geometry.dispose();
    far.geometry.dispose();
    if (!Array.isArray(near.material)) near.material.dispose();
    pack.dispose();
  }
});

test('pack LOD hysteresis retains near detail without repeated prefix uploads or slot-dependent history', () => {
  const pack = new PackIce([piece(-60, 0.25), piece(-62, 0.75)], new MeshStandardMaterial());
  const [near, far] = pack.group.children as [InstancedMesh, InstancedMesh];
  const camera = new PerspectiveCamera(58, 16 / 9, 0.15, 600);
  // Radius + 1 = 3 m. Set the first sphere's surface distance exactly.
  const look = (distance: number) => {
    camera.position.set(0, 0, -60 + 3 + distance);
    pack.look(camera);
  };
  const membership = () => [translations(near), translations(far)];
  try {
    look(44);
    expect(membership()).toEqual([[-60], [-62]]);
    const stable = [versions(near), versions(far)];
    for (const distance of [45.5, 44.5, 46.5, 44.5, 45.5]) {
      look(distance);
      expect(membership()).toEqual([[-60], [-62]]);
      expect([versions(near), versions(far)]).toEqual(stable);
    }

    // Frustum rejection must not exchange LOD history between source slots.
    camera.rotation.y = Math.PI;
    pack.look(camera);
    expect(membership()).toEqual([[], []]);
    camera.rotation.y = 0;
    look(46);
    expect(membership()).toEqual([[-60], [-62]]);
    expect(snapshot(near).looks).toEqual([0.25, 0.25]);

    look(47);
    expect(membership()).toEqual([[], [-60, -62]]);
    look(45);
    expect(membership()).toEqual([[], [-60, -62]]);
    look(44.5);
    expect(membership()).toEqual([[-60], [-62]]);
    look(42);
    expect(membership()).toEqual([[-60, -62], []]);
    look(45);
    expect(membership()).toEqual([[-60], [-62]]);
  } finally {
    near.geometry.dispose();
    far.geometry.dispose();
    if (!Array.isArray(near.material)) near.material.dispose();
    pack.dispose();
  }
});
