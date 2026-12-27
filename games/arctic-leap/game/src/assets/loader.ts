import type { Object3D } from 'three';
import type { HostAdapter } from '../host/host';
import { createPlaceholder } from './placeholders';

/** Canonical IDs of the factory models used by the game. */
export type ModelId = 'polar-bear-cub' | 'arctic-fish' | 'ice-floe-a' | 'ice-floe-b' | 'iceberg';

export interface AssetLibrary {
  /** A new instance in metres, Y up, facing +Z, with the origin the factory uses for this model. */
  create(id: ModelId): Object3D;
}

/** The only place that decides where a model comes from. M1 has temporary shapes only. */
export async function loadAssets(_host: HostAdapter): Promise<AssetLibrary> {
  return { create: createPlaceholder };
}
