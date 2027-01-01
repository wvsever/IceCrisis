import type { BufferGeometry, Group, Mesh } from 'three';
import { coatReady } from '../../../../arctic-engine/creatures/coat.ts';
import { modelReader, type Model } from '../../../../arctic-engine/assets/models.ts';
import { lighter } from './lighter.ts';

/** How far the surface of the lighter forms is off, as a part of the size of the model. */
export const COARSE = [0.002, 0.004, 0.008] as const;
export type Forms = readonly [BufferGeometry, BufferGeometry, BufferGeometry, BufferGeometry];
const forms = async (o: Group): Promise<Forms> => { const g = (o.getObjectByProperty('isMesh', true) as Mesh).geometry; return [g, ...await Promise.all(COARSE.map((e) => lighter(g, e)))] as unknown as Forms; };

export interface Models { bear: Model; floe: Group; berg: Group; /** The same berg and floe with ever fewer triangles, the full one first. */ bergs: Forms; floes: Forms; fish: Model }
const FILES = ['polar-bear-cub.glb', 'ice-floe-a.glb', 'iceberg.glb', 'arctic-fish.glb'], BYTES = 12.11e6;

/** Loads the models that the owner approved for Arctic Leap. Reports progress from 0 to 1. */
export async function loadModels(progress: (part: number) => void): Promise<Models> {
  await coatReady; let received = 0; const read = modelReader((bytes) => { received += bytes; progress(Math.min(1, received / BYTES)); });
  const [bear, floe, berg, fish] = await Promise.all(FILES.map((file) => read(`models/${file}`)));
  return { bear: bear!, floe: floe!.scene, berg: berg!.scene, bergs: await forms(berg!.scene), floes: await forms(floe!.scene), fish: fish! };
}
