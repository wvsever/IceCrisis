import type { AnimationClip, Object3D } from 'three';
import type { HostAdapter } from '../host/host';
import { MODEL_IDS, type ModelId } from './ids';
import { unpackLevels } from './levels';
import { createPlaceholder } from './placeholders';

export interface AssetLibrary {
  /**
   * A new instance in metres, Y up, facing +Z, with the origin the factory uses for this model.
   * Factory models carry their clips in `animations`; temporary shapes have none.
   */
  create(id: ModelId): Object3D;
}

/** The only place that decides where a model comes from: a factory file where the host has one, otherwise a temporary shape. */
export async function loadAssets(host: HostAdapter): Promise<AssetLibrary> {
  const ids = MODEL_IDS.filter((id) => host.models?.includes(id));
  if (!ids.length) return { create: createPlaceholder };
  const [{ GLTFLoader }, { clone }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/utils/SkeletonUtils.js')]);
  const loader = new GLTFLoader(), originals = new Map<ModelId, { scene: Object3D; animations: AnimationClip[] }>();
  await Promise.all(ids.map(async (id) => {
    const levels = host.levels ? fetch(`${host.assetBaseUrl}${id}.levels`).then((answer) => {
      if (!answer.ok) throw new Error(`${id}.levels: ${answer.status}`);
      return answer.arrayBuffer();
    }) : null;
    const [{ scene, animations }, simpler] = await Promise.all([loader.loadAsync(`${host.assetBaseUrl}${id}.glb`), levels]);
    if (simpler) unpackLevels(scene, simpler);
    scene.traverse((o) => { o.receiveShadow = true; o.castShadow = id !== 'iceberg'; });
    originals.set(id, { scene, animations });
  }));
  // The drafts come without simpler versions for use at a distance. The simplifier is WebAssembly, which the content policy of a build refuses,
  // so the models of the game bring their own.
  if (import.meta.env.DEV && !host.levels) {
    const [{ addLevels }, { addFurBase }] = await Promise.all([import('./simplify'), import('../rendering/fur-base')]);
    for (const { scene } of originals.values()) { await addLevels(scene); await addFurBase(scene); }
  }
  return {
    create(id) {
      const original = originals.get(id);
      if (!original) return createPlaceholder(id);
      // Instances share geometry and textures but have their own skeleton.
      const model = clone(original.scene);
      model.animations = original.animations;
      return model;
    },
  };
}
