import type { Quality } from './quality';

/** The hidden standalone host has no layout dimensions. Use viewport bounds
 * until activation; the same captured dimensions size the native first frame. */
export function startupDimensions(container: { clientWidth: number; clientHeight: number },
  viewport: { width: number; height: number; density: number }, quality: Pick<Quality, 'density' | 'shadowSize'>) {
  const width = Math.max(1, container.clientWidth || viewport.width);
  const height = Math.max(1, container.clientHeight || viewport.height);
  const density = Math.min(viewport.density, quality.density);
  // Three floors canvas dimensions; round upwards conservatively for admission.
  const textureDimension = Math.max(quality.shadowSize, Math.ceil(width * density), Math.ceil(height * density));
  return { width, height, density: viewport.density, textureDimension };
}

/** Request only the limit the game requires; do not request the adapter's
 * maximum or optional features unrelated to the startup contract. */
export function nativeTextureLimit(adapter: { limits: { maxTextureDimension2D: number } },
  required: number): { maxTextureDimension2D: number } | undefined {
  if (!Number.isSafeInteger(required) || required < 1 || adapter.limits.maxTextureDimension2D < required) return undefined;
  return { maxTextureDimension2D: required };
}
