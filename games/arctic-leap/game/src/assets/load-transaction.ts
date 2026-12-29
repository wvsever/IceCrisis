import { Material, Texture, type BufferGeometry, type Mesh, type Object3D, type Skeleton, type SkinnedMesh } from 'three';
import type { Level } from '../rendering/lod';

export type AssetResource = BufferGeometry | Material | Texture | Skeleton;

/** Inventory original GLTF resources, including alternate scenes and detached
 * LOD/fur derivatives. Identity counts are not GPU memory measurements. */
export function collectAssetResources(roots: Iterable<Object3D>): Set<AssetResource> {
  const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(),
    textures = new Set<Texture>(), skeletons = new Set<Skeleton>();
  const geometry = (g: BufferGeometry) => {
    if (geometries.has(g)) return;
    geometries.add(g);
    for (const level of (g.userData.levels as Level[] | undefined) ?? []) geometry(level.geometry);
    for (const fur of (g.userData.fur as BufferGeometry[] | undefined) ?? []) geometry(fur);
  };
  for (const root of roots) root.traverse(object => {
    const mesh = object as Partial<Mesh>;
    if (mesh.geometry) geometry(mesh.geometry);
    for (const material of mesh.material instanceof Material ? [mesh.material] : mesh.material ?? []) {
      if (materials.has(material)) continue;
      materials.add(material);
      // GLTFLoader uses standard/physical materials with direct texture slots.
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
    const skinned = object as Partial<SkinnedMesh>;
    if (skinned.isSkinnedMesh && skinned.skeleton) skeletons.add(skinned.skeleton);
  });
  return new Set<AssetResource>([...geometries, ...materials, ...textures, ...skeletons]);
}

/** Release a failed, unpublished batch. No clones or renderers may be using it. */
export function disposeUnpublishedAssets(roots: Iterable<Object3D>): void {
  const errors: unknown[] = [];
  for (const resource of collectAssetResources(roots)) {
    try { resource.dispose(); } catch (error) { errors.push(error); }
  }
  // Image sources may be shared outside a GLB's texture objects. Do not close
  // an ImageBitmap or mutate a source unless its separate ownership is known.
  if (errors.length) throw new AggregateError(errors, 'Failed to dispose unpublished asset resources');
}

type Retain = (root: Object3D) => void;

/** Wait for every concurrent task to settle before rollback: a late GLB must
 * not arrive after its transaction has already discarded the other roots.
 * Retain roots immediately on load, before decoding derivatives or preparing
 * meshes. Cancellation is cooperative: wait for all started tasks (including
 * uncancellable GLTF decoding) and preparation to settle before rollback.
 * A successful transaction transfers ownership to the normal caller. */
export async function loadAssetBatch(tasks: readonly ((retain: Retain) => Promise<void>)[], prepare: () => Promise<void>, signal?: AbortSignal): Promise<ReadonlySet<Object3D>> {
  const roots = new Set<Object3D>(), retain: Retain = root => { roots.add(root); };
  try {
    signal?.throwIfAborted();
    const settled = await Promise.allSettled(tasks.map(async task => {
      signal?.throwIfAborted();
      await task(retain);
    }));
    signal?.throwIfAborted();
    const failure = settled.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    await prepare();
    signal?.throwIfAborted();
    return roots;
  } catch (error) {
    try { disposeUnpublishedAssets(roots); }
    catch (cleanup) { throw new AggregateError([error, cleanup], 'Asset load and rollback failed'); }
    throw error;
  }
}
