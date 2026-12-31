import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import type { LightProfile } from './light';
import { isLight } from './light-names';
import { landOnCylinder, rangeOf, risesFromMist } from './panorama';
import { horizonRadiance } from './sky';

/** The pictures cover a slope of 0 to REACH above the horizon. White is a radiance of RANGE, and a distance of 255 is FARTHEST km. */
const REACH = 0.3, RANGE = 1.4, FARTHEST = 18;
/** Heading of the left edge of the pictures. They run clockwise, and were lit for a sun where the game has it when their edge points here. */
export const EDGE = -1.85 + 117 * Math.PI / 180;
/** The night was photographed as moonlight is: like a low sun of this colour, exposed for the moon. */
const DAY_SUN = [1, 0.94, 0.86] as const;

/** Kilometres of air that take away most of the light of the land, for red, green and blue. Air scatters blue the most, so
 * distant rock turns blue and distant snow keeps a warm white, instead of both going grey. */
const AIR = [25, 20, 15] as const, GREY_AIR = [19, 19, 18.5] as const;
export const throughAir = (km: number, channel: 0 | 1 | 2, grey = false) => Math.exp(-((km / (grey ? GREY_AIR : AIR)[channel]) ** 1.15));

/** RGBA in rows from the top down. */
export interface Pixels { readonly width: number; readonly height: number; readonly data: ArrayLike<number> }
/** The land with the air of one light in it, ready for the graphics card. It is only data: every scene makes its own texture from it. */
export interface Backdrop { readonly columns: number; readonly rows: number; readonly data: Uint8Array<ArrayBuffer> }

/** Adds the game's own haze to a picture without any. `land` holds the distance in red and the share of land in green. */
export function composeBackdrop(colour: Pixels, land: Pixels, light: LightProfile): Backdrop {
  const { width: columns, height: rows } = colour, data = new Uint8Array(columns * rows * 4), range = rangeOf(light);
  if (land.width !== columns || land.height !== rows) throw new Error('The pictures of the backdrop differ in size');
  const { r, g, b } = light.sun.color, tint = light.night ? [r / DAY_SUN[0], g / DAY_SUN[1], b / DAY_SUN[2]] : [1, 1, 1];
  const srgb = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const seen = tint.map((t) => Float32Array.from({ length: 256 }, (_, i) => srgb(i / 255) * RANGE * t / range * 4096));
  const encode = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
  const through = ([0, 1, 2] as const).map((n) => Float32Array.from({ length: 256 }, (_, i) => throughAir(i / 255 * FARTHEST, n, light.greyAir)));
  // Only what a low sun reaches is redder than blue in the picture.
  const { sunlitLand = 0 } = light;
  // Headings grow the other way than the pictures run, so the columns change order.
  const haze = new Float32Array(columns * 3);
  for (let c = 0; c < columns; c++) horizonRadiance(EDGE + 2 * Math.PI * (c + 0.5) / columns, light).forEach((v, n) => { haze[c * 3 + n] = v / range * 4096; });
  for (let y = 0; y < rows; y++) {
    const rise = risesFromMist((y + 0.5) / rows * REACH), row = (rows - 1 - y) * columns;
    for (let c = 0; c < columns; c++) {
      const from = (row + columns - 1 - c) * 4, to = (y * columns + c) * 4, far = land.data[from]!;
      const red = seen[0]![colour.data[from]!]!, blue = seen[2]![colour.data[from + 2]!]!;
      const gain = sunlitLand ? 1 + sunlitLand * Math.min(1, Math.max(0, (red / (blue + 4) - 1) / 0.45)) : 1;
      for (let n = 0; n < 3; n++) {
        const air = haze[c * 3 + n]!;
        data[to + n] = encode[Math.max(0, Math.min(4096, Math.round(air + (seen[n]![colour.data[from + n]!]! * gain - air) * through[n]![far]! * rise)))]!;
      }
      data[to + 3] = land.data[from + 1]!;
    }
  }
  return { columns, rows, data };
}

async function read(url: string): Promise<Pixels> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  // As plain bytes: no conversion of colours, and nothing multiplied by alpha.
  const image = await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  try {
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No canvas to read a picture with');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  } finally { image.close(); }
}

/** The prerendered fjord under this light, or null: then the game paints its land itself. A missing backdrop never stops the game. */
export async function loadBackdrop(folder: string | undefined, light: LightProfile): Promise<Backdrop | null> {
  if (!folder || !isLight(light.name)) return null;
  try {
    const [colour, land] = await Promise.all([read(`${folder}fjord-${light.name}.webp`), read(`${folder}fjord-land.png`)]);
    // Some browsers hand out noise instead of pixels, against tracking. Blue is empty in this picture.
    for (let i = 2; i < land.data.length; i += 4) if (land.data[i]) throw new Error('This browser does not let pages read pictures');
    return composeBackdrop(colour, land, light);
  } catch (error) {
    console.warn('The land is painted instead:', error);
    return null;
  }
}

/** The backdrop on the same cylinder as the painted land, and drawn in the same way. */
export function createBackdrop({ columns, rows, data }: Backdrop, light: LightProfile) {
  const texture = new DataTexture(data, columns, rows);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  const mesh = landOnCylinder(texture, REACH, light);
  mesh.name = 'fjord-backdrop';
  mesh.rotation.y = EDGE;
  return mesh;
}
