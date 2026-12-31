/** Comes from the folder of a development build. In every other build `openLand` is null. */
declare module 'virtual:development-content' {
  import type { Group } from 'three';
  export type Afloat = 'floe' | 'raft' | 'brash' | 'growler' | 'iceberg';
  export const openLand: null | ((base: string, options: {
    /** The place in the landscape, in metres, that becomes the origin of the game. */ at: readonly [number, number];
    /** Whether floating ice may stand there: never where a bear could take it for ice of the game. */ keep?: (kind: Afloat, x: number, z: number, radius: number) => boolean;
    /** Where players look from; decides how fine things are. */ eyes?: readonly (readonly [number, number, number])[]; scale?: number; anisotropy?: number;
  }) => Promise<{ root: Group; dispose(): void; receipt: { scene: { sceneId: string; revision: string }; lods: unknown; leftOut: number } }>);
}
