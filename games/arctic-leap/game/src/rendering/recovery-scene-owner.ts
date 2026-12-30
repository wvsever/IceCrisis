import type { Object3D } from 'three';
import type { AssetBorrower, AssetLibrary } from '../assets/asset-library';
import type { RecoverySceneSource } from './recovery-scene';
import type { SceneView } from './scene';
import type { WebGPUGraphics } from './webgpu-graphics';
import { SceneResourceCleanup } from './resource-cleanup';

/** Tear down one scene generation. Its own resources are released once, those
 * of the borrowed library stay. The lease ends last, also after a failure. */
export function disposeSceneOwner(scene: Pick<SceneView, 'dispose'> | undefined, assets: AssetBorrower,
  partialRoots: Iterable<Object3D> = []): void {
  const cleanup = new SceneResourceCleanup(assets.ownsResource);
  cleanup.run(() => scene?.dispose(cleanup));
  for (const root of partialRoots) cleanup.run(() => cleanup.disposeGraph(root));
  cleanup.run(() => assets.release());
  cleanup.throwIfFailed();
}

/** One lease for one scene generation. Acquire it before construction, create
 * every instance through `library` and dispose it with the scene, or without
 * one if the constructor threw: the instances made until then are kept here. */
export interface SceneLease {
  readonly library: AssetLibrary;
  dispose(scene?: Pick<SceneView, 'dispose'>): void;
}

export function leaseScene(assets: AssetBorrower): SceneLease {
  const roots = new Set<Object3D>();
  let disposed = false;
  return {
    library: { create(id) {
      const root = assets.create(id);
      roots.add(root);
      return root;
    } },
    dispose(scene) {
      if (disposed) return;
      disposed = true;
      try { disposeSceneOwner(scene, assets, scene ? [] : roots); }
      finally { roots.clear(); }
    },
  };
}

/** A lease per attempt. The caller still owns native renderer rollback if the
 * constructor throws. */
export function ownRecoverySceneSource(assets: AssetBorrower,
  construct: (staging: HTMLElement, library: AssetLibrary, graphics: WebGPUGraphics) => SceneView): RecoverySceneSource<SceneView> {
  const lease = leaseScene(assets);
  return {
    construct: (staging, graphics) => construct(staging, lease.library, graphics),
    dispose: scene => lease.dispose(scene),
  };
}
