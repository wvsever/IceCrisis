import { loadPhotos, type Maps, type Photo } from './photos';
import type { Group } from 'three';
import { modelReader, type Model } from '../../../../arctic-engine/assets/models.ts';

/** Photographed things, free of rights (CC0). See public/CREDITS.md. */
export const PROPS = ['barrel-steel', 'barrel-plastic', 'crate-metal', 'crate-wood', 'extinguisher', 'jerrycan', 'lifebuoy', 'propane', 'rack', 'utility-a', 'utility-b', 'tool-chest', 'vice', 'sack', 'binoculars', 'radio', 'notebook', 'life-jacket', 'wrench', 'desk-lamp', 'thermos', 'toolbox', 'oil-tin', 'carton', 'clipboard', 'fire-alarm', 'tool-cart'] as const;
export type PropName = (typeof PROPS)[number];
export interface Models { photos: Record<Photo, Maps>; props: Record<PropName, Group>; bear: Model; fish: Group; floe: Group; berg: Group; /** The broken front of the glacier. */ front: Group }

const FILES = { bear: 'polar-bear-cub.glb', fish: 'arctic-fish.glb', floe: 'ice-floe-a.glb', berg: 'iceberg.glb' };
const BYTES = 12.2e6 + 1.7e6 + 5.2e6 + 42 * 2.2e5;

/** Loads the models that the owner approved for Arctic Leap. Reports progress from 0 to 1. */
export async function loadModels(progress: (part: number) => void): Promise<Models> {
  let received = 0; const load = modelReader((bytes) => { received += bytes; progress(Math.min(1, received / BYTES)); });
  const [[bear, fish, floe, berg], front, props, photos] = await Promise.all([
    Promise.all(Object.values(FILES).map((f) => load(`models/${f}`))),
    load('ice/glacier-front.glb'),
    Promise.all(PROPS.map(async (p) => [p, (await load(`props/${p}.glb`)).scene] as const)),
    loadPhotos(() => { received += 2.2e5; progress(Math.min(1, received / BYTES)); }),
  ]);
  return { photos, props: Object.fromEntries(props) as Record<PropName, Group>, bear: bear!, fish: fish!.scene, floe: floe!.scene, berg: berg!.scene, front: front.scene };
}
