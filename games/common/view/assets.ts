import type { Group } from 'three';
import { modelReader, type Model } from '../../../arctic-engine/assets/models.ts';

/** The models that the owner approved for Arctic Leap, read from there unchanged. */
export const FILES = ['polar-bear-cub.glb', 'iceberg.glb', 'arctic-fish.glb'] as const;
export interface Models { bear: Model; berg: Group; fish: Model }
export async function loadModels(): Promise<Models> {
  const read = modelReader();
  const [bear, berg, fish] = await Promise.all(FILES.map((file) => read(`models/${file}`)));
  return { bear: bear!, berg: berg!.scene, fish: fish! };
}
