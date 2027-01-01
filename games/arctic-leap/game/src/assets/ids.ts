import { MODELS } from '../../models.ts';

export type ModelId = keyof typeof MODELS;
/** Canonical IDs of the factory models used by the game. */
export const MODEL_IDS = Object.keys(MODELS) as readonly ModelId[];
/** File names of the factory recordings used by the game. */
export const SOUND_IDS = ['ambience', 'jump', 'land', 'splash', 'climb', 'catch'] as const;

/** The models that a course needs. The floes that do not occur in it are not loaded. */
export const modelsFor = (course: { readonly floes: readonly { readonly model: ModelId }[] }): ModelId[] =>
  MODEL_IDS.filter((id) => !id.startsWith('ice-floe-') || course.floes.some((f) => f.model === id));
