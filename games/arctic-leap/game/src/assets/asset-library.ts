import type { Object3D } from 'three';
import type { ModelId } from './ids';
import { collectAssetResources, type AssetResource } from './load-transaction';

export interface AssetLibrary {
  /** A new instance in metres, Y up, facing +Z, with the factory origin.
   * Factory models carry their clips in animations; temporary shapes have none. */
  create(id: ModelId): Object3D;
}

/** One source owner, potentially borrowed by multiple scene generations.
 * Instances borrow inventoried source resources; their own skeletons,
 * placeholders and presentation derivatives remain scene-owned.
 * Stop all borrowers before terminal disposal. No implicit cache/eviction. */
export interface OwnedAssetLibrary extends AssetLibrary {
  ownsResource(resource: AssetResource): boolean;
  /** Number of distinct owned source objects, not bytes or GPU allocations. */
  readonly sourceResourceCount: number;
  /** Optional shared release callback to coordinate with a terminal scene
   * cleanup ledger. If it aggregates failures, the caller must report them. */
  dispose(release?: (resource: AssetResource) => void): void;
}

/** Snapshot after successful preparation. Keep the factory (and its source
 * roots) only until terminal release; no global or cross-session state. */
export function ownAssetLibrary(roots: Iterable<Object3D>, create: AssetLibrary['create']): OwnedAssetLibrary {
  let resources = collectAssetResources(roots);
  let factory: AssetLibrary['create'] | undefined = create;
  return {
    create(id) {
      if (!factory) throw new Error('Asset library is disposed');
      return factory(id);
    },
    ownsResource(resource) { return resources.has(resource); },
    get sourceResourceCount() { return resources.size; },
    dispose(release = resource => resource.dispose()) {
      if (!factory) return;
      factory = undefined;
      const owned = resources;
      resources = new Set();
      const failures: unknown[] = [];
      for (const resource of owned) {
        try { release(resource); } catch (error) { failures.push(error); }
      }
      owned.clear();
      // ImageBitmap/source ownership is separate and not inferred.
      if (failures.length) throw new AggregateError(failures, 'Asset library disposal failed');
    },
  };
}
