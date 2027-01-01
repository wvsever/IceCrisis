import type { Group } from 'three';
import { coatReady } from '../creatures/coat.ts';
import { modelReader, type Model } from '../assets/models.ts';

export interface Models { bear: Model; berg: Group; fish: Model; /** A cub, where a game has one. */ cub?: Model }
/** The file of each model, below `models/` of the build. */
export type ModelFiles = Readonly<Record<'bear' | 'berg' | 'fish', string>> & { readonly cub?: string };
export async function loadModels(files: ModelFiles): Promise<Models> {
  const read = modelReader();
  await coatReady; const [bear, berg, fish, cub] = await Promise.all([files.bear, files.berg, files.fish, ...(files.cub ? [files.cub] : [])].map((file) => read(`models/${file}`)));
  return { bear: bear!, berg: berg!.scene, fish: fish!, ...(cub ? { cub } : {}) };
}
