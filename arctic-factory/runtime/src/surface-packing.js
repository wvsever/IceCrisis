// Pure CPU packing shared by the runtime and synthetic tests. Keep channel bytes and layer order unchanged.
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const MAPS = ['baseColor', 'normal', 'orm', 'paint'];

export async function packSurfaceLayers(surfaces, decode, concurrency = 2) {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new RangeError('Invalid surface packing concurrency');
  if (!surfaces.length) throw new Error('Empty surface table');
  const size = surfaces[0].resolution, layer = size * size * 4;
  const colour = new Uint8Array(layer * surfaces.length), relief = new Uint8Array(layer * surfaces.length);
  const measured = new Array(surfaces.length);
  // Process bounded batches. Do not retain decoded pixels for the entire texture library.
  for (let first = 0; first < surfaces.length; first += concurrency) {
    await Promise.all(surfaces.slice(first, first + concurrency).map(async ({ name, maps }, offset) => {
      const i = first + offset;
      const [base, normal, orm, paint] = await Promise.all(MAPS.map(key => decode(maps[key], size, `${name}/${key}`)));
      if ([base, normal, orm, paint].some(pixels => pixels.length !== layer)) throw new Error(`${name}: incorrect RGBA byte count`);
      let luminance = 0, variance = 0, meanX = 0, meanY = 0, roughness = 0, roughnessFourth = 0;
      for (let p = 0, o = layer * i; p < layer; p += 4, o += 4) {
        colour[o] = base[p]; colour[o + 1] = base[p + 1]; colour[o + 2] = base[p + 2]; colour[o + 3] = paint[p];
        relief[o] = normal[p]; relief[o + 1] = normal[p + 1]; relief[o + 2] = orm[p + 1]; relief[o + 3] = orm[p];
        const x = normal[p] / 127.5 - 1, y = normal[p + 1] / 127.5 - 1;
        luminance += LINEAR[base[p]] * 0.2126 + LINEAR[base[p + 1]] * 0.7152 + LINEAR[base[p + 2]] * 0.0722; variance += x * x + y * y;
        meanX += x; meanY += y;
        const value = orm[p + 1] / 255;
        roughness += value; roughnessFourth += value ** 4;
      }
      const count = size * size;
      // Central variance: a constant tilted normal is not unresolved microgeometry.
      const central = Math.max(0, variance / count - (meanX / count) ** 2 - (meanY / count) ** 2) / 2;
      measured[i] = { name, luminance: luminance / count, variance: central, roughness: roughness / count, roughnessFourth: roughnessFourth / count };
    }));
  }
  return { colour, relief, measured };
}

/** Filtered roughness for a distant unpainted surface. Use the fourth moment of
 * perceptual roughness (GGX alpha squared), plus unresolved normal variance.
 * A mean-material approximation, not an exact integral of the BRDF. */
export function distantSurfaceRoughness(measured, fallback = 0.88) {
  const roughness = measured?.roughness ?? fallback, variance = measured?.variance ?? 0;
  return Math.min(1, (measured?.roughnessFourth ?? roughness ** 4) + 2 * variance) ** 0.25;
}

export function distantStainlessRoughness(measured) {
  return distantSurfaceRoughness(measured, 0.46);
}

// The longest screen-space gradient is a conservative footprint proxy.
// Shared scale with the TSL path; full compensation at a 64-texel footprint.
export const SPECULAR_FOOTPRINT_LOG2_SQUARED = 12;
export function specularFootprintWeight(dx, dy, size) {
  const squared = Math.max(1, (dx[0] ** 2 + dx[1] ** 2) * size ** 2, (dy[0] ** 2 + dy[1] ** 2) * size ** 2);
  return Math.min(1, Math.log2(squared) / SPECULAR_FOOTPRINT_LOG2_SQUARED);
}
