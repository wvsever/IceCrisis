import type { Object3D } from 'three';
import { Fur as Coat, type FurQuality, type Hair } from '../../../../../arctic-engine/creatures/fur.ts';
import { registerBearFurMaterial } from '../assets/bear-provenance';

export { baseOf, layersAt, triangles, waterPlane, type Hair, type Picture } from '../../../../../arctic-engine/creatures/fur.ts';

/** Layers of hair for the review views of the bear. In the game it wears `bear-coat.ts`. */
export type Fur = Coat;
export const Fur = {
  grow: (model: Object3D, quality: FurQuality, asked: number | null, hair: () => Hair): Fur | null => Coat.grow(model, quality, asked, hair, registerBearFurMaterial),
};
