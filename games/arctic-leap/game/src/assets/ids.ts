/** Canonical IDs of the factory models used by the game. */
export const MODEL_IDS = ['polar-bear-cub', 'arctic-fish', 'ice-floe-a', 'ice-floe-b', 'iceberg'] as const;
export type ModelId = (typeof MODEL_IDS)[number];
