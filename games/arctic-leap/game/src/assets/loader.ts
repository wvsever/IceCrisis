import type { AnimationClip, Object3D } from 'three';
import type { HostAdapter } from '../host/host';
import { MODEL_IDS, type ModelId } from './ids';
import { unpackLevels } from './levels';
import { loadAssetBatch } from './load-transaction';
import { createPlaceholder } from './placeholders';
import { tuneFishSurface } from '../rendering/fish-surface';
import { shareSkeletons } from './skeletons';
import { refineBearAnatomyMaterials } from '../rendering/bear-anatomy-materials';

export interface AssetLibrary {
  /**
   * A new instance in metres, Y up, facing +Z, with the origin the factory uses for this model.
   * Factory models carry their clips in `animations`; temporary shapes have none.
   */
  create(id: ModelId): Object3D;
}

/** The only place that decides where a model comes from: a factory file where the host has one, otherwise a temporary shape. */
export async function loadAssets(host: HostAdapter, signal?: AbortSignal): Promise<AssetLibrary> {
  signal?.throwIfAborted();
  const ids = MODEL_IDS.filter((id) => host.models?.includes(id));
  if (!ids.length) return { create: createPlaceholder };
  const [{ GLTFLoader }, { clone }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/utils/SkeletonUtils.js')]);
  signal?.throwIfAborted();
  const loader = new GLTFLoader(), originals = new Map<ModelId, { scene: Object3D; animations: AnimationClip[] }>();
  await loadAssetBatch(ids.map(id => async retain => {
    const levels = host.levels ? fetch(`${host.assetBaseUrl}${id}.levels`, signal ? { signal } : undefined).then((answer) => {
      if (!answer.ok) throw new Error(`${id}.levels: ${answer.status}`);
      return answer.arrayBuffer();
    }) : Promise.resolve(null);
    const model = loader.loadAsync(`${host.assetBaseUrl}${id}.glb`).then(gltf => {
      // Retain every loaded scene even if the sibling derivative request fails.
      for (const scene of gltf.scenes) retain(scene);
      retain(gltf.scene);
      return gltf;
    });
    const [loaded, simpler] = await Promise.allSettled([model, levels] as const);
    signal?.throwIfAborted();
    if (loaded.status === 'rejected') throw loaded.reason;
    if (simpler.status === 'rejected') throw simpler.reason;
    const { scene, animations } = loaded.value;
    if (simpler.value) unpackLevels(scene, simpler.value);
    if (id === 'arctic-fish') tuneFishSurface(scene);
    if (id === 'polar-bear-cub') refineBearAnatomyMaterials(new Set([...loaded.value.scenes, scene]));
    scene.traverse((o) => { o.receiveShadow = true; o.castShadow = id !== 'iceberg'; });
    originals.set(id, { scene, animations });
  }), async () => {
    // The drafts come without simpler versions for use at a distance. The simplifier is WebAssembly, which the content policy of a build refuses,
    // so the models of the game bring their own.
    if (import.meta.env.DEV && !host.levels) {
      const [{ addLevels }, { addFurBase }] = await Promise.all([import('./simplify'), import('../rendering/fur-base')]);
      for (const { scene } of originals.values()) {
        signal?.throwIfAborted();
        await addLevels(scene);
        signal?.throwIfAborted();
        await addFurBase(scene);
      }
    }
  }, signal);
  return {
    create(id) {
      const original = originals.get(id);
      if (!original) return createPlaceholder(id);
      // Instances share geometry and textures but have their own skeleton.
      const model = clone(original.scene);
      shareSkeletons(model);
      model.animations = original.animations;
      return model;
    },
  };
}
