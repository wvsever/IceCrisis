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
      let luminance = 0, variance = 0, roughness = 0;
      for (let p = 0, o = layer * i; p < layer; p += 4, o += 4) {
        colour[o] = base[p]; colour[o + 1] = base[p + 1]; colour[o + 2] = base[p + 2]; colour[o + 3] = paint[p];
        relief[o] = normal[p]; relief[o + 1] = normal[p + 1]; relief[o + 2] = orm[p + 1]; relief[o + 3] = orm[p];
        const x = normal[p] / 127.5 - 1, y = normal[p + 1] / 127.5 - 1;
        luminance += LINEAR[base[p]] * 0.2126 + LINEAR[base[p + 1]] * 0.7152 + LINEAR[base[p + 2]] * 0.0722; variance += x * x + y * y;
        roughness += orm[p + 1] / 255;
      }
      measured[i] = { name, luminance: luminance / (size * size), variance: variance / (2 * size * size), roughness: roughness / (size * size) };
    }));
  }
  return { colour, relief, measured };
}

/** Distant stainless uses the same fully unresolved normal-variance term as the detailed shader.
 * This is a conservative mean-material approximation, not an exact integral of the BRDF. */
export function distantStainlessRoughness(measured) {
  const roughness = measured?.roughness ?? 0.46, variance = measured?.variance ?? 0;
  return Math.min(1, roughness ** 4 + 2 * variance) ** 0.25;
}
