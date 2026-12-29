/** Kept apart from the colours, so that the title page does not have to load Three. */
export const LIGHT_NAMES = ['daylight', 'overcast', 'golden-hour', 'aurora'] as const;
export type LightName = (typeof LIGHT_NAMES)[number];
export const isLight = (value: unknown): value is LightName => (LIGHT_NAMES as readonly unknown[]).includes(value);
