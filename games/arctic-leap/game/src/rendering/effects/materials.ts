import type { IUniform, Texture, Vector2 } from 'three';

/** Shared by all effects, so one assignment moves them all. */
export interface EffectUniforms extends Record<string, IUniform> {
  uTime: IUniform<number>;
  uWaterOrigin: IUniform<Vector2>;
  /** Drawn pixels in the height of the view, which keeps distant specks from flickering. */
  uPixels: IUniform<number>;
  uSprites: IUniform<Texture>;
}

export const DROP = 0, SNOW = 1, POWDER = 2, SPRAY = 3, BREATH = 4;
