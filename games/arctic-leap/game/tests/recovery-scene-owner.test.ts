import { expect, test, vi } from 'vitest';
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshBasicMaterial } from 'three';
import { ownAssetLibrary, ownSessionAssets } from '../src/assets/asset-library';
import { leaseScene, ownRecoverySceneSource } from '../src/rendering/recovery-scene-owner';
import type { SceneResourceCleanup } from '../src/rendering/resource-cleanup';
import type { SceneView } from '../src/rendering/scene';
import type { WebGPUGraphics } from '../src/rendering/webgpu-graphics';

test('a scene teardown keeps borrowed sources and ends its lease', () => {
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial(), ownGeometry = new BoxGeometry();
  const original = new Mesh(geometry, material);
  const disposeGeometry = vi.spyOn(geometry, 'dispose'), disposeMaterial = vi.spyOn(material, 'dispose'), disposeOwn = vi.spyOn(ownGeometry, 'dispose');
  const assets = ownAssetLibrary([original], () => original.clone());
  const lease = leaseScene(assets.acquire()), root = new Group();
  root.add(lease.library.create('arctic-fish'), new Mesh(ownGeometry, material));
  const scene = { dispose: vi.fn((cleanup?: SceneResourceCleanup) => {
    // Everything that the scene does itself still happens under the lease.
    expect(assets.activeBorrowers).toBe(1);
    cleanup!.disposeGraph(root);
  }) };
  lease.dispose(scene);
  lease.dispose(scene);
  expect(scene.dispose).toHaveBeenCalledTimes(1);
  expect(disposeOwn).toHaveBeenCalledTimes(1);
  expect(disposeGeometry).not.toHaveBeenCalled();
  expect(disposeMaterial).not.toHaveBeenCalled();
  expect(assets.activeBorrowers).toBe(0);
  expect(() => lease.library.create('arctic-fish')).toThrow('borrower is released');
  assets.dispose();
  expect(disposeGeometry).toHaveBeenCalledTimes(1);
  expect(disposeMaterial).toHaveBeenCalledTimes(1);
});

test('partial construction releases its own clone resources and the lease, not the sources', () => {
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const root = new Group();
  root.add(new Mesh(geometry, material));
  const placeholderGeometry = new BoxGeometry();
  const disposeSource = vi.spyOn(geometry, 'dispose'), disposeClone = vi.spyOn(placeholderGeometry, 'dispose');
  const assets = ownAssetLibrary([root], () => {
    const clone = root.clone();
    clone.add(new Mesh(placeholderGeometry, material));
    return clone;
  });
  const owner = ownRecoverySceneSource(assets.acquire(), (_staging, library) => {
    library.create('arctic-fish');
    throw Error('constructor failed');
  });
  expect(() => owner.construct({} as HTMLElement, {} as WebGPUGraphics)).toThrow('constructor failed');
  owner.dispose();
  owner.dispose();
  expect(disposeClone).toHaveBeenCalledTimes(1);
  expect(disposeSource).not.toHaveBeenCalled();
  expect(assets.activeBorrowers).toBe(0);
  assets.dispose();
  expect(disposeSource).toHaveBeenCalledTimes(1);
  expect(assets.sourceResourceCount).toBe(0);
});

test('the lease still ends when scene cleanup reports a failure', () => {
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const original = new Mesh(geometry, material), release = vi.spyOn(geometry, 'dispose');
  const assets = ownAssetLibrary([original], () => original.clone());
  const scene = { dispose() { throw Error('scene cleanup'); } } as Pick<SceneView, 'dispose'>;
  expect(() => leaseScene(assets.acquire()).dispose(scene)).toThrow('Scene resource cleanup failed');
  expect(assets.activeBorrowers).toBe(0);
  assets.dispose();
  expect(release).toHaveBeenCalledTimes(1);
  expect(assets.sourceResourceCount).toBe(0);
});

test('a closed session disposes its library with the last lease, not before', () => {
  const geometry = new BoxGeometry(), original = new Mesh(geometry, new MeshBasicMaterial());
  const release = vi.spyOn(geometry, 'dispose');
  const session = ownSessionAssets(ownAssetLibrary([original], () => original.clone()));
  const active = leaseScene(session.acquire()), abandoned = leaseScene(session.acquire());
  active.dispose();
  session.close();
  expect(release).not.toHaveBeenCalled();
  expect(() => session.acquire()).toThrow('session is closed');
  // An attempt that was cancelled by the exit settles later.
  expect(() => abandoned.library.create('arctic-fish')).not.toThrow();
  abandoned.dispose();
  session.close();
  expect(release).toHaveBeenCalledTimes(1);
});

test('a library that WebGPU has used goes to WebGL with the arrays that were loaded', () => {
  const geometry = new BoxGeometry(), joints = new Uint8Array(geometry.attributes.position!.count * 4);
  geometry.setAttribute('skinIndex', new BufferAttribute(joints, 4));
  const index = geometry.index!.array;
  const assets = ownAssetLibrary([new Mesh(geometry, new MeshBasicMaterial())], () => new Group());
  const native = assets.acquire();
  // What WebGPUAttributeUtils.createAttribute of three does to the source.
  const wide = new Uint32Array(joints);
  (geometry.attributes.skinIndex as BufferAttribute).array = wide;
  const replacement = assets.acquire();
  // The pipelines of the running scene were made for the wide array.
  expect(geometry.attributes.skinIndex!.array).toBe(wide);
  native.release();
  replacement.release();
  assets.acquire();
  expect(geometry.attributes.skinIndex!.array).toBe(joints);
  expect(geometry.index!.array).toBe(index);
});
