import type { Object3D } from 'three';
import { Fur as Coat, MOST, type FurQuality, type Hair } from '../../../../../arctic-engine/creatures/fur.ts';
import { registerBearFurMaterial } from '../assets/bear-provenance';

export { baseOf, layersAt, triangles, waterPlane, type Hair, type Picture } from '../../../../../arctic-engine/creatures/fur.ts';

/** Layers of hair asked for with `?fur=N` in the address, for measuring; null without a valid number. */
export function layersAsked(search: string): number | null {
  const asked = new URLSearchParams(search).get('fur');
  return asked && /^\d+$/.test(asked) ? Math.min(MOST, Number(asked)) : null;
}

/** The coat of the engine. */
export type Fur = Coat;
export const Fur = {
  grow: (model: Object3D, quality: FurQuality, asked: number | null, hair: () => Hair): Fur | null => Coat.grow(model, quality, asked, hair, registerBearFurMaterial),
};
