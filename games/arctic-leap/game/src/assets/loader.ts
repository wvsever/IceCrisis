import type { AnimationClip, Object3D } from 'three';
import type { HostAdapter } from '../host/host';
import { MODEL_IDS, type ModelId } from './ids';
import { unpackLevels } from './levels';
import { AssetLoadError } from './load-error';
import { loadAssetBatch } from './load-transaction';
import { ownAssetLibrary, type OwnedAssetLibrary } from './asset-library';
export type { AssetLibrary, OwnedAssetLibrary } from './asset-library';
import { createPlaceholder } from './placeholders';
import { tuneFishSurface } from '../rendering/fish-surface';
import { shareSkeletons } from '../../../../../arctic-engine/creatures/skeletons.ts';
import { refineBearAnatomyMaterials } from '../rendering/bear-anatomy-materials';
import { decodedBytesSha256, prepareDecodedBearTextures, registerDecodedBear, type DecodedBearSource } from './bear-provenance';
import { registerSceneAsset } from './scene-asset-provenance';

/** The only place that decides where a model comes from: a factory file where the host has one, otherwise a temporary shape. */
export async function loadAssets(host: HostAdapter, signal?: AbortSignal, observeBear = false): Promise<OwnedAssetLibrary> {
  signal?.throwIfAborted();
  const ids = MODEL_IDS.filter((id) => host.models?.includes(id));
  const stagedBear = import.meta.env.ARCTIC_LEAP_STAGED_BEAR as string | undefined;
  const staticStage = import.meta.env.ARCTIC_LEAP_STATIC_STAGE as string | undefined;
  if (staticStage && (!host.levels || !ids.includes('polar-bear-cub'))) {
    throw new Error('Staged static build requires its packaged bear and geometry derivatives');
  }
  if (stagedBear && (!import.meta.env.DEV || !host.levels || !ids.includes('polar-bear-cub'))) {
    throw new Error('Staged bear preview requires the normal model host, not drafts or shapes');
  }
  if (!ids.length) return ownAssetLibrary([], createPlaceholder);
  const [{ GLTFLoader }, { clone }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/utils/SkeletonUtils.js')]);
  signal?.throwIfAborted();
  const loader = new GLTFLoader(), originals = new Map<ModelId, { scene: Object3D; animations: AnimationClip[] }>();
  const decodedSources = new Map<ModelId, DecodedBearSource>();
  const roots = await loadAssetBatch(ids.map(id => async retain => {
    const staged = id === 'polar-bear-cub' && !!stagedBear;
    const levels = host.levels && !staged ? fetch(`${host.assetBaseUrl}${id}.levels`, signal ? { signal } : undefined).then((answer) => {
      if (!answer.ok) throw new Error(`${id}.levels: ${answer.status}`);
      return answer.arrayBuffer();
    }) : Promise.resolve(null);
    const path = `${host.assetBaseUrl}${staged ? stagedBear : `${id}.glb`}`;
    // For local debug capture only, hash the exact ArrayBuffer handed to GLTFLoader.
    // The usual non-diagnostic load path and resource ownership are unchanged.
    const witness = observeBear && !!host.levels && !staged;
    let glbSha256: string | undefined;
    const decoded = witness ? (async () => {
      const url = new URL(path, document.baseURI);
      const response = await fetch(url, signal ? { signal } : undefined);
      if (!response.ok) throw Error(id + ' GLB: ' + response.status);
      const bytes = await response.arrayBuffer();
      glbSha256 = await decodedBytesSha256(bytes);
      signal?.throwIfAborted();
      return loader.parseAsync(bytes, new URL('.', url).href);
    })() : loader.loadAsync(path);
    const model = decoded.then(gltf => {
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
    if (simpler.value) {
      const levelsSha256 = witness ? await decodedBytesSha256(simpler.value) : undefined;
      unpackLevels(scene, simpler.value);
      if (glbSha256 && levelsSha256) decodedSources.set(id, { glbSha256, levelsSha256 });
    }
    if (id === 'arctic-fish') tuneFishSurface(scene);
    if (id === 'polar-bear-cub') {
      refineBearAnatomyMaterials(new Set([...loaded.value.scenes, scene]));
      if (witness) await prepareDecodedBearTextures(scene);
    }
    scene.traverse((o) => { o.receiveShadow = true; o.castShadow = id !== 'iceberg'; });
    originals.set(id, { scene, animations });
  }), async () => {
    // The drafts come without simpler versions for use at a distance. The simplifier is WebAssembly, which the content policy of a build refuses,
    // so the models of the game bring their own.
    if (import.meta.env.DEV && (!host.levels || stagedBear)) {
      const [{ addLevels }, { addFurBase }] = await Promise.all([import('./simplify'), import('../../../../../arctic-engine/creatures/fur-base.ts')]);
      for (const [id, { scene }] of originals) {
        if (host.levels && id !== 'polar-bear-cub') continue;
        signal?.throwIfAborted();
        await addLevels(scene);
        signal?.throwIfAborted();
        await addFurBase(scene);
      }
    }
  }, signal).catch((error: unknown) => { throw signal?.aborted ? error : new AssetLoadError(error); });
  return ownAssetLibrary(roots, id => {
    const original = originals.get(id);
    if (!original) return createPlaceholder(id);
    // Instances borrow source geometry/materials/textures and own their skeletons.
    const model = clone(original.scene);
    shareSkeletons(model);
    model.animations = original.animations;
    const source = decodedSources.get(id);
    if (source) {
      registerSceneAsset(model, id, source);
      if (id === 'polar-bear-cub') registerDecodedBear(model, source);
    }
    return model;
  });
}
