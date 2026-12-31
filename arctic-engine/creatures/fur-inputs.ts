import { Color, Vector3, type Data3DTexture, type IUniform } from 'three';

/** What the coat shader draws: a layer of hair, the skin under it, or a loose lock. */
export type FurPart = 'shell' | 'skin' | 'lock';

/** Artistic, dimensionless fiber-optics coefficients shared by the two live shaders.
 * These are not measured polar-bear absorption or scattering parameters. */
export const FUR_DIRECT_OPTICS = Object.freeze({ grazingNear: 0.75, grazingFar: 0.35, farDryPower: 12, farWetPower: 24 });

export interface FurUniforms { [name: string]: IUniform; uStrands: IUniform<Data3DTexture>; uLayers: IUniform<number>; uWet: IUniform<number>; uWetLine: IUniform<number>; uSnow: IUniform<number>; uCoatSnow: IUniform<number>; uBounce: IUniform<number>; uGround: IUniform<Color>; uSea: IUniform<Vector3>; uLap: IUniform<number> }

/** Light that comes up from snow, where nothing is known about the sun. */
export const SNOW_LIGHT = new Color(0.70, 0.73, 0.77);

export const furUniforms = (strands: Data3DTexture): FurUniforms => ({
  uStrands: { value: strands },
  uLayers: { value: 1 },
  /** Wetness 0 to 1, below this height of the resting bear. */
  uWet: { value: 0 },
  uWetLine: { value: 0 },
  /** Snow on the paws, 0 to 1. */
  uSnow: { value: 0 },
  uCoatSnow: { value: 0 },
  /** Light that comes up from the snow, 0 to 1. */
  uBounce: { value: 1 },
  /** Its colour and strength. */
  uGround: { value: SNOW_LIGHT.clone() },
  /** Height of the water around the bear: at x = z = 0, and its slope along x and z. */
  uSea: { value: new Vector3() },
  /** Game time in seconds, for the small waves that lap against the coat. */
  uLap: { value: 0 },
  uRootTint: { value: new Color(0.94, 0.905, 0.845) },
});
