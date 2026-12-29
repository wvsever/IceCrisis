import { Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture } from 'three';
import { expect, test } from 'vitest';
import { Detail } from '../src/rendering/lod';
import { SceneResourceCleanup } from '../src/rendering/resource-cleanup';

test('shared scene and detached LOD resources are disposed once in one teardown', () => {
  const root = new Group(), geometry = new BoxGeometry(), lod = new BoxGeometry();
  const texture = new Texture(), material = new MeshStandardMaterial({ map: texture, normalMap: texture });
  const skeleton = new Skeleton([new Bone()]);
  geometry.userData.levels = [{ geometry, error: 0 }, { geometry: lod, error: 0.1 }];
  const counts = { geometry: 0, lod: 0, material: 0, texture: 0, skeleton: 0 };
  for (const [key, resource] of Object.entries({ geometry, lod, material, texture })) {
    resource.addEventListener('dispose', () => counts[key as keyof typeof counts]++);
  }
  const disposeSkeleton = skeleton.dispose.bind(skeleton);
  skeleton.dispose = () => { counts.skeleton++; disposeSkeleton(); };
  for (let i = 0; i < 2; i++) {
    const skin = new SkinnedMesh(geometry, material);
    skin.bind(skeleton);
    root.add(skin, new Mesh(geometry, [material, material]));
  }
  const detail = new Detail(null, [{ model: root, radius: 1, tolerance: 1 }]);
  const cleanup = new SceneResourceCleanup();
  detail.dispose(cleanup.release);
  cleanup.disposeGraph(root);
  cleanup.disposeGraph(root);
  cleanup.throwIfFailed();
  expect(counts).toEqual({ geometry: 1, lod: 1, material: 1, texture: 1, skeleton: 1 });
});

test('a failed disposal is not retried and does not prevent remaining cleanup', () => {
  const cleanup = new SceneResourceCleanup(), calls: string[] = [];
  const failure = new Error('resource failure'), domainFailure = new Error('domain failure');
  const failing = { dispose() { calls.push('resource'); throw failure; } };
  cleanup.release(failing);
  cleanup.release(failing);
  cleanup.run(() => { calls.push('domain'); throw domainFailure; });
  cleanup.release({ dispose() { calls.push('texture'); } });
  cleanup.run(() => { calls.push('renderer'); });
  expect(calls).toEqual(['resource', 'domain', 'texture', 'renderer']);
  try {
    cleanup.throwIfFailed();
    throw new Error('expected cleanup failure');
  } catch (error) {
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toEqual([failure, domainFailure]);
  }
});

test('independent scene sessions do not share disposal state', () => {
  let disposed = 0;
  const resource = { dispose() { disposed++; } };
  for (let i = 0; i < 2; i++) {
    const cleanup = new SceneResourceCleanup();
    cleanup.release(resource);
    cleanup.release(resource);
    cleanup.throwIfFailed();
  }
  expect(disposed).toBe(2);
});
