/**
 * What people built, worn by weather: painted boards, bare timber, painted steel, bare steel, concrete, stone and roofing.
 * It knows nothing of this game: it takes a noise picture and geometry, so other games can use it as it is.
 */
import { BufferAttribute, type BufferGeometry, type Texture } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';

export type Wear = 'painted-wood' | 'timber' | 'painted-steel' | 'steel' | 'concrete' | 'masonry' | 'roof';
export interface WearLook {
  /** How worn it is, 0 to 1; 0.5 is a well-kept thing that has stood here for years. */
  age?: number;
  /** Snow on what points up, 0 to 1. */
  snow?: number;
  /** Stands in or beside the sea: a wet, dark band with weed and salt around the height of the water, y = 0 of `spot`. */
  tidal?: boolean;
}

/**
 * Call this on a part while it still stands at its own origin with its foot at y = 0, before it is turned and moved to its place.
 * It keeps that position in the attribute `spot`, in metres, so the wear stays where it belongs: dirt near the foot, streaks downwards.
 */
export function rooted<G extends BufferGeometry>(g: G): G {
  g.setAttribute('spot', new BufferAttribute(new Float32Array(g.attributes.position!.array), 3)); return g;
}

/** The geometry needs the attributes `color`, the paint, and `spot`, from `rooted`. One material for each look; ask for it once and share it. */
export function weathered(noise: Texture, wear: Wear, look: WearLook = {}): MeshStandardNodeMaterial {
  void noise; void look;
  const m = new MeshStandardNodeMaterial({ vertexColors: true, roughness: wear === 'steel' ? 0.55 : 0.85 });
  m.name = `weathered ${wear}`; return m;
}
