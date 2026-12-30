import { expect, test, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { ownAssetLibrary } from '../src/assets/asset-library';
import { disposeSceneOwner, ownRecoverySceneSource } from '../src/rendering/recovery-scene-owner';
import type { SceneView } from '../src/rendering/scene';
import type { WebGPUGraphics } from '../src/rendering/webgpu-graphics';

test('private source and scene share one release ledger without double disposal', () => {
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const original = new Mesh(geometry, material);
  const disposeGeometry = vi.spyOn(geometry, 'dispose'), disposeMaterial = vi.spyOn(material, 'dispose');
  const assets = ownAssetLibrary([original], () => original.clone());
  const clone = assets.create('arctic-fish');
  disposeSceneOwner({ dispose(cleanup) { cleanup!.disposeGraph(clone); } }, assets);
  expect(disposeGeometry).toHaveBeenCalledTimes(1);
  expect(disposeMaterial).toHaveBeenCalledTimes(1);
  expect(assets.sourceResourceCount).toBe(0);
});

test('partial construction releases retained clones and unpublished source assets once', () => {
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
  const owner = ownRecoverySceneSource(assets, (_staging, library) => {
    library.create('arctic-fish');
    throw Error('constructor failed');
  });
  expect(() => owner.construct({} as HTMLElement, {} as WebGPUGraphics)).toThrow('constructor failed');
  owner.dispose();
  owner.dispose();
  expect(disposeSource).toHaveBeenCalledTimes(1);
  expect(disposeClone).toHaveBeenCalledTimes(1);
  expect(assets.sourceResourceCount).toBe(0);
});

test('source disposal still runs when scene cleanup reports a failure', () => {
  const geometry = new BoxGeometry(), material = new MeshBasicMaterial();
  const original = new Mesh(geometry, material), release = vi.spyOn(geometry, 'dispose');
  const assets = ownAssetLibrary([original], () => original.clone());
  const scene = { dispose() { throw Error('scene cleanup'); } } as Pick<SceneView, 'dispose'>;
  expect(() => disposeSceneOwner(scene, assets)).toThrow('Scene resource cleanup failed');
  expect(release).toHaveBeenCalledTimes(1);
  expect(assets.sourceResourceCount).toBe(0);
});
