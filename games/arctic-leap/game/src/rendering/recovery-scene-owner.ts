import type { Object3D } from 'three';
import type { AssetLibrary, OwnedAssetLibrary } from '../assets/asset-library';
import type { RecoverySceneSource } from './recovery-scene';
import type { SceneView } from './scene';
import type { WebGPUGraphics } from './webgpu-graphics';
import { SceneResourceCleanup } from './resource-cleanup';

/** Use one ledger for scene and source teardown. The scene may release objects
 * from this private source library, so release remaining source objects only
 * once. This is not a shared-library borrower contract. */
export function disposeSceneOwner(scene: Pick<SceneView, 'dispose'> | undefined, assets: OwnedAssetLibrary | undefined,
  partialRoots: Iterable<Object3D> = []): void {
  const cleanup = new SceneResourceCleanup();
  cleanup.run(() => scene?.dispose(cleanup));
  for (const root of partialRoots) cleanup.run(() => cleanup.disposeGraph(root));
  cleanup.run(() => assets?.dispose(resource => cleanup.release(resource)));
  cleanup.throwIfFailed();
}

/** Private source library per attempt. Retain clone roots even if the
 * constructor throws before returning a SceneView. The caller still owns
 * native renderer rollback in that case. */
export function ownRecoverySceneSource(assets: OwnedAssetLibrary,
  construct: (staging: HTMLElement, library: AssetLibrary, graphics: WebGPUGraphics) => SceneView): RecoverySceneSource<SceneView> {
  const roots = new Set<Object3D>();
  let disposed = false;
  const library: AssetLibrary = { create(id) {
    if (disposed) throw Error('recovery scene source is disposed');
    const root = assets.create(id);
    roots.add(root);
    return root;
  } };
  return {
    construct(staging, graphics) {
      if (disposed) throw Error('recovery scene source is disposed');
      return construct(staging, library, graphics);
    },
    dispose(scene) {
      if (disposed) return;
      disposed = true;
      try { disposeSceneOwner(scene, assets, scene ? [] : roots); }
      finally { roots.clear(); }
    },
  };
}
