// The `af-structure` material: one material for everything built, so a house or a ship is a single draw.
// Vertex attributes choose the surface and its paint. `_afmask`: R settled snow, G ambient occlusion, B wetness,
// A index of the surface. `_aftint`: RGB paint colour (sRGB), A wear, or for glass the light from inside.
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';
import { attribute, cross, float, mix, normalWorldGeometry, normalize, positionWorld, sRGBTransferEOTF, step, texture, uniform, uv, varying, vec3 } from 'three/tsl';

export const STRUCTURE_MATERIAL = 'af-structure';
/** Same order as producer/af_producer/structures/surfaces.py. Append only. `false`: drawn without a texture set. */
export const SURFACES = [['painted-boards', true], ['timber', true], ['painted-steel', true], ['corrugated', true], ['concrete', true],
  ['roofing', true], ['masonry', true], ['metal', true], ['moulded', true], ['glass', false], ['snow', false]];
const INDEX = Object.fromEntries(SURFACES.map(([name], i) => [name, i]));
const MAPS = ['baseColor', 'normal', 'orm', 'paint'];

/** Validates the surface table: every textured surface once, at its index, all of one resolution. */
export function normalizeSurfaces(json) {
  const list = json.materials, wanted = SURFACES.filter(([, textured]) => textured);
  if (!Array.isArray(list) || list.length !== wanted.length) throw new Error(`Surface table needs ${wanted.length} surfaces`);
  const sorted = [...list].sort((a, b) => a.surfaceIndex - b.surfaceIndex);
  sorted.forEach((s, i) => {
    if (s.name !== wanted[i][0] || s.surfaceIndex !== INDEX[s.name]) throw new Error(`Surface ${s.name} is not at index ${s.surfaceIndex}`);
    if (!(s.resolution > 0) || s.resolution !== sorted[0].resolution) throw new Error(`${s.name}: resolution`);
    for (const key of MAPS) if (!s.maps?.[key]?.path) throw new Error(`${s.name}: missing ${key} map`);
  });
  return sorted.map(s => ({ name: s.name, resolution: s.resolution, maps: Object.fromEntries(MAPS.map(k => [k, s.maps[k].path])) }));
}

async function pixels(bytes, size, name) {
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (image.width !== size || image.height !== size) throw new Error(`${name} is ${image.width}x${image.height}, not ${size}`);
  const context = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0); image.close();
  return context.getImageData(0, 0, size, size).data;
}

/** Packs four maps per surface into two texture arrays: colour + paint cover, and slopes + roughness + occlusion. */
export async function createSurfaceTextures(surfaces, read, anisotropy = 1) {
  const size = surfaces[0].resolution, layer = size * size * 4;
  const colour = new Uint8Array(layer * surfaces.length), relief = new Uint8Array(layer * surfaces.length);
  await Promise.all(surfaces.map(async ({ name, maps }, i) => {
    const [base, normal, orm, paint] = await Promise.all(MAPS.map(key => pixels(read(maps[key]), size, `${name}/${key}`)));
    for (let p = 0, o = layer * i; p < layer; p += 4, o += 4) {
      colour[o] = base[p]; colour[o + 1] = base[p + 1]; colour[o + 2] = base[p + 2]; colour[o + 3] = paint[p];
      relief[o] = normal[p]; relief[o + 1] = normal[p + 1]; relief[o + 2] = orm[p + 1]; relief[o + 3] = orm[p];
    }
  }));
  return Object.fromEntries([['colour', colour, SRGBColorSpace], ['relief', relief, NoColorSpace]].map(([name, data, space]) => {
    const t = new DataArrayTexture(data, size, size, surfaces.length);
    t.name = `structures/${name}`; t.colorSpace = space; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = anisotropy;
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return [name, t];
  }));
}

/** `shared` comes from createMaterials(): its masks, macro noise, snow and finishing, so structures match the landscape. */
export function createStructureMaterial({ colour, relief }, { mask, snowSurface, snowCover, finish }) {
  const tint = attribute('_aftint', 'vec4'), exposure = uniform(0);
  const surface = varying(mask.a.mul(255)).round().toVar();
  const is = name => step(surface.sub(INDEX[name]).abs(), 0.5);
  const layer = surface.min(SURFACES.filter(([, t]) => t).length - 1).toInt();
  const at = uv(), c = texture(colour, at).depth(layer).toVar(), r = texture(relief, at).depth(layer).toVar();
  const paint = sRGBTransferEOTF(tint.rgb), wear = tint.a;
  const covered = c.a.sub(wear.mul(0.9)).mul(6).add(0.5).saturate();
  const glass = is('glass').toVar(), snowy = is('snow').toVar();
  const solid = c.rgb.mul(mix(vec3(1), paint, covered));
  // Tangent frame from the UV derivatives; V points down.
  const N = normalWorldGeometry, dp1 = positionWorld.dFdx(), dp2 = positionWorld.dFdy(), d1 = at.dFdx(), d2 = at.dFdy();
  const p1 = cross(dp2, N), p2 = cross(N, dp1);
  const T = p1.mul(d1.x).add(p2.mul(d2.x)), B = p1.mul(d1.y).add(p2.mul(d2.y));
  const scale = T.dot(T).max(B.dot(B)).max(1e-20).inverseSqrt();
  const slope = r.xy.mul(2).sub(1).mul(glass.add(snowy).oneMinus().saturate());
  const bump = T.mul(slope.x).sub(B.mul(slope.y)).mul(scale);
  const snow = snowSurface(), cover = snowCover(0.5).max(snowy).toVar();
  const wet = mask.b.mul(glass.oneMinus());
  const base = mix(mix(solid, paint, glass), snow.color, cover);
  const rough = mix(mix(r.z, float(0.08), glass), snow.roughness, cover);
  const material = finish(new MeshStandardNodeMaterial({ name: STRUCTURE_MATERIAL }), {
    color: base.mul(mix(float(1), float(0.6), wet)), roughness: mix(rough, float(0.25), wet), bump: mix(bump, snow.bump, cover),
    ao: mask.g.mul(mix(r.w, float(1), cover)), normal: normalize(N),
  });
  material.metalnessNode = is('metal').mul(cover.oneMinus()).mul(0.85);
  // Lamp light behind a window, in cd/m2 before exposure.
  material.emissiveNode = paint.mul(tint.a).mul(glass).mul(cover.oneMinus()).mul(400).mul(exposure);
  material.userData.exposure = exposure;
  return material;
}
