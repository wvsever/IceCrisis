// The four contract materials as TSL node materials. World-space projection keeps texel density constant
// on cliffs and across tiles, LODs and instances, so nothing here depends on UV layout.
import { formationTint } from './rock-domains.js';
import { snowStateFactors, slushSurfaceWeights, seaIceOpticalFactors } from './snow-optics.js';
import { SIMPLE_STRUCTURE, STRUCTURE_MATERIAL, createSimpleStructureMaterial, createStructureMaterial, imageBlob } from './structure.js';
import {
  DataTexture, DataUtils, DoubleSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshSSSNodeMaterial, MeshStandardNodeMaterial,
  NoColorSpace, RGBAFormat, RedFormat, RepeatWrapping, SRGBColorSpace, Texture, UnsignedByteType,
} from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, dot, exp, float, floor, fract, fwidth, instanceIndex, log2, max, min, mix,
  normalWorldGeometry, normalize, positionView, positionWorld, pow, property, saturate, screenSize, smoothstep, step, texture, texture3D, varying, vec2, vec3, vec4,
} from 'three/tsl';

export const MATERIAL_NAMES = ['af-rock', 'af-snow', 'af-sea-ice', 'af-glacial-ice'];
// The variant of af-rock for assets without a snow map, in scenes that have one. Never named by an asset.
export const PLACED_ROCK = 'af-rock/placed';
// Optional scalars in materials.json and the values used when they are absent. Meanings: scalarDocs there.
export const SCALAR_DEFAULTS = {
  normalStrength: 1, ior: 1.5, wetAlbedoScale: 0.6, wetRoughness: 0.25,
  absorptionPerMetre: [0.142, 0.052, 0.0026], subsurfaceStrength: 0, subsurfaceTint: [0, 0, 0], transmission: 0,
  sparkle: { cellsPerMetre: 220, density: 0.02, facetRoughness: 0.08, fadeStartMetres: 6, fadeEndMetres: 30, intensity: 0 },
};
const DETILE_DEFAULTS = { blendMetres: 9, blendWidth: 0.25, offset: [0.37, 0.61], rotationDegrees: 7, scale: 0.73 };
// Light meanders between bubbles, so its path is longer than the thickness. Path at mask A = 1; artistic estimate.
const ICE_PATH_METRES = 9, AXES = ['x', 'y', 'z'];
// Metres between samples and number of samples for finding the ground that a line of sight meets, see groundCover().
const SIGHT_STEP = 10, SIGHT_TAPS = 12;
// Mean linear albedo of the rock tile set, about which the larger octaves modulate. See `measured` in materials.json.
// The set's roughness hardly varies, so its mean stands in for it.
const ROCK_MEAN = [0.181, 0.175, 0.168], ROCK_BASE = [0.166, 0.168, 0.170], ROCK_ROUGHNESS = 0.80, SNOW_MEAN = [0.895, 0.906, 0.915];
/** Tile sets that are read from one packed map, see createDetailTexture(): mean luminance and which channel of the ORM map goes along. */
export const DETAIL = { 'af-rock': { mean: 0.1759, orm: 0 }, 'af-snow': { mean: 0.9044, orm: 1 } };

function readScalar(value, fallback, name) {
  if (value === undefined || value === null) return fallback;
  if (Array.isArray(fallback)) {
    if (Array.isArray(value) && value.length === fallback.length && value.every(Number.isFinite)) return value;
  } else if (typeof fallback === 'object') {
    if (typeof value === 'object') return Object.fromEntries(Object.entries(fallback).map(([k, f]) => [k, readScalar(value[k], f, `${name}.${k}`)]));
  } else if (Number.isFinite(value)) return value;
  throw new Error(`Invalid material value ${name}`);
}

/** Validates materials.json. Map entries may be a path or an object with a path. */
export function normalizeMaterials(json) {
  const list = Array.isArray(json) ? json : json.materials;
  if (!Array.isArray(list)) throw new Error('materials.json has no materials');
  const result = new Map();
  for (const m of list) {
    if (!MATERIAL_NAMES.includes(m.name)) throw new Error(`Unknown material ${m.name}`);
    if (result.has(m.name)) throw new Error(`Duplicate material ${m.name}`);
    if (!(m.tileMetres > 0)) throw new Error(`${m.name}: tileMetres`);
    const maps = {};
    for (const key of ['baseColor', 'normal', 'orm']) {
      const entry = m.maps?.[key], path = typeof entry === 'string' ? entry : entry?.path;
      if (!path) throw new Error(`${m.name}: missing ${key} map`);
      maps[key] = path;
    }
    const variation = json.macroVariation?.materials?.[m.name] ?? {};
    result.set(m.name, { name: m.name, tileMetres: m.tileMetres, maps,
      scalars: readScalar(m.scalars, SCALAR_DEFAULTS, m.name),
      detile: readScalar(variation.detile, DETILE_DEFAULTS, `${m.name}.detile`),
      macro: readScalar(variation, { albedoAmplitude: 0.15, roughnessAmplitude: 0.06, tint: [1, 0.9, 0.8], wavelengthsMetres: [37, 151] }, `${m.name}.macro`),
    });
  }
  for (const name of MATERIAL_NAMES) if (!result.has(name)) throw new Error(`Missing material ${name}`);
  return result;
}

/** Decodes the verified bytes of a PNG or WebP. Row flipping happens at decode, so both backends sample the same way. */
export async function createTexture(bytes, srgb, name, anisotropy = 1) {
  const image = await createImageBitmap(imageBlob(bytes),
    { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new Texture(image);
  t.name = name; t.flipY = false;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Raw RGBA bytes of a square PNG. */
async function readPixels(bytes, size, name) {
  const image = await createImageBitmap(imageBlob(bytes), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (image.width !== size || image.height !== size) throw new Error(`${name} is ${image.width}x${image.height}, not ${size}`);
  const context = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0); image.close();
  return context.getImageData(0, 0, size, size).data;
}

/**
 * What rock and snow need of a tile set, in one map, so that a single reading does: R and G slope, B half the luminance relative to
 * the set's mean, A occlusion of rock or roughness of snow. userData.mean holds the mean of A. Rows run upwards, as in createTexture().
 */
export async function createDetailTexture({ baseColor, normal, orm }, { mean, orm: channel }, name, anisotropy = 1) {
  const images = await Promise.all([baseColor, normal, orm].map(bytes => createImageBitmap(imageBlob(bytes), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
  const { width, height } = images[0];
  const [c, n, o] = images.map(image => {
    if (image.width !== width || image.height !== height) throw new Error(`${name}: maps of different sizes`);
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0); image.close();
    return context.getImageData(0, 0, width, height).data;
  });
  const linear = Float32Array.from({ length: 256 }, (_, i) => (i <= 10.31475 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
  const data = new Uint8Array(width * height * 4); let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = n[i]; data[i + 1] = n[i + 1]; data[i + 3] = o[i + channel]; sum += data[i + 3];
    data[i + 2] = Math.min(255, Math.round((0.2126 * linear[c[i]] + 0.7152 * linear[c[i + 1]] + 0.0722 * linear[c[i + 2]]) / mean * 127.5));
  }
  const t = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  t.name = name; t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
  t.userData.mean = sum / (width * height) / 255; t.needsUpdate = true;
  return t;
}

/**
 * Snow of a terrain, from `snowMap` in terrain.json: snow.png holds one grey value per spot of ground, 0.5 at the edge of the
 * cover; ground.png the height of that ground. One channel each, a quarter of the memory of RGBA. Row 0 is the smallest z.
 */
export async function createSnowField(map, snowBytes, groundBytes, anisotropy = 1) {
  const { size, origin, extentMetres, ground } = map;
  if (!(extentMetres > 0) || origin?.length !== 2 || !origin.every(Number.isFinite) || !(ground?.stepMetres > 0)) throw new Error('Snow map: origin, extent or ground');
  const make = (data, side, type, name) => {
    const t = new DataTexture(data, side, side, RedFormat, type);
    t.name = name; t.unpackAlignment = 1; t.colorSpace = NoColorSpace; t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true;
    return t;
  };
  const grey = await readPixels(snowBytes, size, 'Snow map'), snow = new Uint8Array(size * size);
  for (let i = 0; i < snow.length; i++) snow[i] = grey[i * 4];
  // Half floats resolve half a metre at 1000, so heights are kept relative to the middle of the relief.
  const high = await readPixels(groundBytes, ground.size, 'Ground map'), height = new Uint16Array(ground.size ** 2), datum = 800;
  for (let i = 0; i < height.length; i++) height[i] = DataUtils.toHalfFloat(ground.lowestMetres + ground.stepMetres * (256 * high[i * 4] + high[i * 4 + 1]) - datum);
  const field = make(snow, size, UnsignedByteType, 'snow-field');
  field.anisotropy = anisotropy; field.minFilter = LinearMipmapLinearFilter; field.generateMipmaps = true;
  return { snow: field, ground: make(height, ground.size, HalfFloatType, 'snow-ground'), datum, origin, extentMetres };
}

const viewDistance = positionWorld.sub(cameraPosition).length();

const unpack = t => t.xy.mul(2).sub(1);
const luminance = c => dot(c, vec3(0.2126, 0.7152, 0.0722));
/**
 * A value that is only worked out where `active` holds, and 0 elsewhere. Graphics cards really skip a branch, but work in squares of four
 * pixels: readings inside one therefore need their gradients given, and a branch may only begin where its weight is 0.
 * The function is given the steps of the surface from pixel to pixel, metres, taken beside the eye, where numbers are small and exact.
 */
const gated = (active, f) => Fn(() => {
  const dx = cameraWorldMatrix.mul(vec4(positionView.dFdx(), 0)).xyz.toVar(), dy = cameraWorldMatrix.mul(vec4(positionView.dFdy(), 0)).xyz.toVar(), value = vec4(0).toVar();
  If(active, () => { value.assign(f(dx, dy)); });
  return value;
})();
const toView = n => normalize(cameraViewMatrix.transformDirection(normalize(n)));

/**
 * Creates the material set.
 * specs: Map from normalizeMaterials; textures: Map name -> { baseColor, normal, orm }, with { baseColor, detail } for the sets in DETAIL; noise: shared macro noise;
 * stones and flakes: createCellTexture() maps of loose blocks and of broken ice; solids: createSolidTexture().
 * shadowPosition: world position used for shadow lookups, see shadowReceiver() in shadows.js.
 * structures: createSurfaceTextures() arrays, only for scenes with structures.
 * snowField: createSnowField() of the scene's terrain. Without one, rock takes its snow from the vertex mask.
 * Geometry must carry `_afmask` (R snow, G ambient occlusion, B wetness, A relative light path in ice).
 */
export function createMaterials(specs, textures, { noise, stones, flakes, solids, structures = null, snowField = null }, { shadowPosition = positionWorld } = {}) {
  const mask = attribute('_afmask', 'vec4');
  const N = normalWorldGeometry;
  /**
   * Normal of a fractured solid. Smooth vertex normals round off every break the mesh really has, so part of the true
   * face normal is mixed back in, unevenly, and less where triangles shrink towards a pixel.
   */
  const face = (() => { const n = positionWorld.dFdx().cross(positionWorld.dFdy()); return normalize(n.mul(n.dot(N).lessThan(0).select(-1, 1)).add(N.mul(1e-6))); })();
  const fractured = share => normalize(mix(N, face, share.mul(smoothstep(6000, 900, viewDistance).mul(0.65).add(0.35))));
  // A face that leans well away from the smooth normal is a real break; a small difference is only triangulation.
  const crease = smoothstep(0.97, 0.80, face.dot(N)).toVar();
  const crispWeights = (n, sharpness) => { const a = pow(abs(n), vec3(sharpness)); return a.div(a.x.add(a.y).add(a.z)).toVar(); };
  const weights = crispWeights(N, 5);
  // Macro noise at four shared wavelengths, triplanar so nothing streaks down a slope. One sample carries four
  // independent fields, and each wavelength is sampled once per material however often it is used.
  const FIELD_METRES = [36, 140, 560, 2800];
  const fields = new Map();
  const macro = (metres, channel) => {
    const size = FIELD_METRES.reduce((x, y) => Math.abs(Math.log(y / metres)) < Math.abs(Math.log(x / metres)) ? y : x);
    if (!fields.has(size)) {
      const p = positionWorld.div(size);
      fields.set(size, texture(noise, p.zy).mul(weights.x).add(texture(noise, p.xz.add(0.37)).mul(weights.y)).add(texture(noise, p.xy.add(0.71)).mul(weights.z)).toVar());
    }
    return fields.get(size)[channel];
  };
  const farBlend = smoothstep(60, 900, viewDistance).toVar();

  // Projections. u and v follow world axes on every plane, so tangent slopes add straight onto the world normal.
  // Vertical planes keep v along altitude, which is how the material table orients rock strata.
  const PLANES = [
    { uv: p => vec2(p.z, p.y), w: weights.x, bump: t => vec3(0, t.y, t.x) },
    { uv: p => vec2(p.x, p.z), w: weights.y, bump: t => vec3(t.x, 0, t.y) },
    { uv: p => vec2(p.x, p.y), w: weights.z, bump: t => vec3(t.x, t.y, 0) },
  ];
  /** Broken pieces from a cell texture, triplanar. `metres` is the size of one tile of the map. */
  const pieces = (map, metres, w, offset = 0, warp = vec3(0)) => {
    const p = positionWorld.add(warp).div(metres).add(offset);
    const taps = PLANES.map((plane, i) => { const t = texture(map, plane.uv(p)); return { t, plane, k: w[['x', 'y', 'z'][i]] }; });
    const sum = f => taps.map(f).reduce((x, y) => x.add(y));
    return {
      bump: sum(({ t, plane, k }) => plane.bump(unpack(t).mul(2)).mul(k)).toVar(),
      face: sum(({ t, k }) => t.b.mul(k)).toVar(), tone: sum(({ t, k }) => t.a.mul(k)).toVar(),
    };
  };
  const nearness = (from, to) => smoothstep(to, from, viewDistance);
  /**
   * Samples a tile set twice: once as authored, once rotated, rescaled and offset (the table's detile recipe),
   * mixed by noise. With distance the second sample moves to a coarser scale so tiling never lines up.
   */
  const surface = (name, planes) => {
    const spec = specs.get(name), maps = textures.get(name), { detile, macro: m, scalars } = spec;
    const angle = detile.rotationDegrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    const blend = smoothstep(0.5 - detile.blendWidth, 0.5 + detile.blendWidth, macro(detile.blendMetres * 4, 'b')).toVar();
    const share = mix(blend, float(0.5), farBlend).toVar();
    const taps = planes.map(plane => {
      const a = plane.uv(positionWorld).div(spec.tileMetres);
      const turned = vec2(a.x.mul(cos).sub(a.y.mul(sin)), a.x.mul(sin).add(a.y.mul(cos)));
      return { plane, a, near: turned.mul(detile.scale).add(vec2(...detile.offset)), far: turned.mul(detile.scale / 7.3).add(vec2(...detile.offset)) };
    });
    const total = planes.length === 1 ? () => float(1) : t => t.plane.w;
    const sum = f => taps.map(t => f(t).mul(total(t))).reduce((x, y) => x.add(y));
    const second = (map, t) => mix(texture(map, t.near), texture(map, t.far), farBlend);
    const both = map => sum(t => mix(texture(map, t.a), second(map, t), share));
    // Two wavelengths of tinted variation, signed.
    const swing = macro(m.wavelengthsMetres[0] * 4, 'r').mul(0.6).add(macro(m.wavelengthsMetres[1] * 4, 'g').mul(0.4)).sub(0.5).mul(2).toVar();
    const orm = both(maps.orm).toVar();
    return {
      spec, orm,
      color: both(maps.baseColor).rgb.mul(vec3(...m.tint).mul(swing.mul(m.albedoAmplitude)).add(1)).toVar(),
      roughness: orm.g.add(swing.mul(m.roughnessAmplitude)).toVar(),
      bump: sum(t => {
        const b = unpack(second(maps.normal, t)); // rotate the second sample's slopes back
        const back = vec2(b.x.mul(cos).add(b.y.mul(sin)), b.y.mul(cos).sub(b.x.mul(sin)));
        return t.plane.bump(mix(unpack(texture(maps.normal, t.a)), back, share));
      }).mul(scalars.normalStrength).toVar(),
    };
  };

  // Snow is laid from above, so it needs one projection only, and one packed map. Detiled like surface(), but only the readings that count are made.
  const snowSurface = (field = macro, compacted = float(0), wetness = float(0)) => {
    const state = snowStateFactors(compacted, wetness, mix);
    const spec = specs.get('af-snow'), map = textures.get('af-snow').detail, { detile, macro: m, scalars } = spec, k = scalars.sparkle;
    const angle = detile.rotationDegrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), P = positionWorld;
    const turn = v => vec2(v.x.mul(cos).sub(v.y.mul(sin)), v.x.mul(sin).add(v.y.mul(cos))), offset = vec2(...detile.offset), faded = smoothstep(60, 900, viewDistance).toVar();
    const share = mix(smoothstep(0.5 - detile.blendWidth, 0.5 + detile.blendWidth, field(detile.blendMetres * 4, 'b')), float(0.5), faded).toVar();
    const plain = gated(share.lessThan(1), (dx, dy) => texture(map, P.xz.div(spec.tileMetres)).grad(dx.xz.div(spec.tileMetres), dy.xz.div(spec.tileMetres))).toVar();
    const turned = (by, active) => gated(active, (dx, dy) => texture(map, turn(P.xz).mul(by / spec.tileMetres).add(offset)).grad(turn(dx.xz).mul(by / spec.tileMetres), turn(dy.xz).mul(by / spec.tileMetres)));
    const other = turned(detile.scale, share.greaterThan(0).and(faded.lessThan(1))).mul(faded.oneMinus()).add(turned(detile.scale / 7.3, share.greaterThan(0).and(faded.greaterThan(0))).mul(faded)).toVar();
    const a = unpack(plain).mul(share.oneMinus()), b = unpack(other).mul(share), lean = a.add(vec2(b.x.mul(cos).add(b.y.mul(sin)), b.y.mul(cos).sub(b.x.mul(sin)))).mul(scalars.normalStrength);
    const both = mix(plain.zw, other.zw, share).toVar(), swing = field(m.wavelengthsMetres[0] * 4, 'r').mul(0.6).add(field(m.wavelengthsMetres[1] * 4, 'g').mul(0.4)).sub(0.5).mul(2).toVar();
    // Sparse crystal facets: a few cells turn glossy and tilt, so the sun lobe and its shadow light them.
    const cell = floor(P.mul(k.cellsPerMetre));
    const p = fract(cell.mul(vec3(0.1031, 0.11369, 0.13787))).toVar();
    const q = p.add(dot(p, p.yzx.add(19.19))).toVar(), r = fract(vec3(q.x.add(q.y).mul(q.z), q.x.add(q.z).mul(q.y), q.y.add(q.z).mul(q.x))).toVar();
    const glint = r.x.lessThan(k.density * Math.min(1, k.intensity / 6)).select(1, 0).mul(smoothstep(k.fadeEndMetres, k.fadeStartMetres, viewDistance)).mul(state.glint).toVar();
    // Drift ridges half a metre to two metres apart, patchy, with crisp crests, as in the Cycles renderer. Hollows see less of
    // the sky, which is all that shows of them under an even one.
    const near = nearness(25, 110), step = 0.06, crest = t => abs(t.r.sub(0.5)).mul(4.5).oneMinus().saturate(), patchy = smoothstep(0.3, 0.55, field(37, 'g')).mul(near).toVar();
    const ridge = gated(patchy.greaterThan(0), (dx, dy) => {
      const size = vec2(17, 4.6), at = P.xz.div(size).toVar(), tap = uv => crest(texture(noise, uv).grad(dx.xz.div(size), dy.xz.div(size))), top = tap(at).toVar();
      const fall = (du, dv) => top.sub(tap(at.add(vec2(du, dv)))).mul(0.11 / step); // the lean of the normal is down the slope
      return vec4(fall(step / 17, 0), 0, fall(0, step / 4.6), top);
    }).toVar();
    const fine = nearness(6, 30).toVar(), pits = gated(fine.greaterThan(0), (dx, dy) => vec4(smoothstep(0.3, 0.6, texture(noise, P.xz.div(0.47)).grad(dx.xz.div(0.47), dy.xz.div(0.47)).b))).x;
    return {
      spec,
      color: vec3(...SNOW_MEAN).mul(both.x.mul(2)).mul(vec3(...m.tint).mul(swing.mul(m.albedoAmplitude)).add(1)).mul(mix(1, mix(0.82, 1.04, ridge.w), patchy)).mul(mix(1, mix(0.88, 1.02, pits), fine)).mul(state.albedo).toVar(),
      roughness: mix(both.y.add(swing.mul(m.roughnessAmplitude)).sub(state.roughnessReduction).max(0.45), float(0.2 + k.facetRoughness), glint.mul(0.85)).toVar(),
      bump: vec3(lean.x, 0, lean.y).add(ridge.xyz.mul(patchy)).mul(state.relief).add(vec3(r.y.sub(0.5), 0, r.z.sub(0.5)).mul(glint).mul(1.3)).toVar(),
    };
  };
  // Coverage from the producer's mask, broken up at the scale of ledges and held off steep faces.
  const snowCover = (breakup = 0.6, { edge = float(0), relief = float(0), normal = N, field = macro } = {}) => {
    const ragged = field(131, 'r').mul(0.4).add(field(37, 'b').mul(0.4)).add(field(520, 'a').mul(0.2)).sub(0.5).toVar();
    // Finer raggedness decides the edge itself, so it stays crisp however far apart the mask's vertices are. The
    // threshold widens only to the size of a pixel.
    const crumbs = field(37, 'g').sub(0.5).add(edge).toVar();
    const amount = mask.r.sub(0.5).add(ragged.mul(breakup)).add(crumbs.mul(0.4)).toVar();
    const soft = smoothstep(200, 6000, viewDistance).mul(0.12).add(0.025);
    const lie = normal.y.add(relief).sub(0.40).add(ragged.mul(0.4)).add(crumbs.mul(0.2));
    return smoothstep(soft.negate(), soft, amount).mul(smoothstep(soft.negate(), soft, lie)).mul(mask.b.mul(1.4).oneMinus().saturate()).toVar();
  };

  /**
   * Snow on terrain, from the snow field. Neither vertices nor their normals decide it, because both change with the level of
   * detail: only the place on the ground does. A coarse level lies metres beside the true surface, so follow the line of sight
   * to where it meets the ground map. Seen from above the noise is round; on a face it runs down in thin streaks.
   * Returns what the place alone says: above 0 lies snow. What the rock as drawn holds is to be added, as far as `near` says.
   */
  const groundCover = () => {
    // A turned copy of the land reads the map where the original stands. Its number is that of the instance, as ringOf() puts the copies in order.
    const { eye, copies } = snowField.ring ?? {}, turn = copies && varying(float(instanceIndex).mul(2 * Math.PI / copies)).toVar(), cos = turn?.cos().toVar(), sin = turn?.sin().toVar();
    const home = q => {
      if (!turn) return q.xz;
      const d = q.xz.sub(vec2(eye[0], eye[2])).toVar();
      return vec2(d.x.mul(cos).add(d.y.mul(sin)).add(eye[0]), d.y.mul(cos).sub(d.x.mul(sin)).add(eye[2]));
    };
    const at = q => home(q).sub(vec2(...snowField.origin)).div(snowField.extentMetres);
    // Samples along the line of sight lie at fixed distances from the eye, the same ones whatever surface was drawn, and the
    // first crossing counts: a rib that a coarse level has cut off still hides the gully behind it.
    const view = positionWorld.sub(cameraPosition).div(viewDistance).toVar(), p = positionWorld.toVar();
    // Close by, snow must sit on the stones that are really drawn.
    If(viewDistance.greaterThan(300), () => {
      // Along the line both the place on the map and the height change by the same amount from sample to sample.
      const start = floor(viewDistance.div(SIGHT_STEP)).sub(SIGHT_TAPS >> 1).toVar(), from = cameraPosition.add(view.mul(start.mul(SIGHT_STEP))).toVar(), step = view.mul(SIGHT_STEP).toVar();
      const spot = at(from).toVar(), along = at(from.add(step)).sub(spot).toVar(), high = from.y.sub(snowField.datum).toVar();
      const gap = i => high.add(step.y.mul(i)).sub(texture(snowField.ground, spot.add(along.mul(i))).level(0).r);
      const crossing = viewDistance.toVar(), before = gap(float(0)).toVar();
      Loop({ start: 1, end: SIGHT_TAPS + 1, type: 'int', condition: '<' }, ({ i }) => {
        const after = gap(float(i)).toVar();
        If(before.greaterThan(0).and(after.lessThanEqual(0)), () => { crossing.assign(start.add(float(i)).sub(1).add(before.div(before.sub(after).max(1e-3))).mul(SIGHT_STEP)); Break(); });
        before.assign(after);
      });
      p.assign(cameraPosition.add(view.mul(mix(viewDistance, crossing, smoothstep(300, 700, viewDistance)))));
    });
    // Size of a pixel out there, metres. It picks the mip levels, because p jumps from pixel to pixel at the edge of a rib.
    const pixel = viewDistance.mul(2).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y)).toVar();
    const tap = (map, uv, metres) => texture(map, uv).level(log2(pixel.mul(map.image.width / metres)).add(0.5).max(0));
    const field = tap(snowField.snow, at(p), snowField.extentMetres).r;
    const drift = tap(noise, p.xz.div(210), 210), grain = tap(noise, p.xz.div(47).add(0.4), 47);
    const level = p.y.add(p.x.mul(0.11)).sub(p.z.mul(0.05)).add(drift.b.mul(34)).toVar(), bed = tap(noise, vec2(p.x.add(p.z).div(260), level.div(61)), 61); // beds dip and swell
    const crumb = float(0).toVar();
    If(viewDistance.lessThan(2600), () => { crumb.assign(tap(noise, p.xz.div(11), 11).a.sub(0.5).mul(nearness(700, 2600))); });
    const ragged = drift.g.sub(0.5).mul(0.55).add(grain.r.sub(0.5).mul(0.95)).add(bed.b.sub(0.5).mul(1.1)).add(crumb);
    // Cracks and small ledges hold snow: close by those of the rock as drawn, before the first change of level those of the same
    // tile set laid along the ground map.
    const { tileMetres } = specs.get('af-rock'), near = nearness(400, 780).toVar(), ledges = float(0).toVar();
    If(near.lessThan(1), () => {
      const wall = vec2(p.x.add(p.z).mul(0.75), level).toVar();
      ledges.assign([5.3, 23].map(k => tap(textures.get('af-rock').detail, wall.div(tileMetres * k).add(1 / k), tileMetres * k).g.sub(0.5).mul(2)).reduce((x, y) => x.add(y)));
    });
    const place = field.sub(0.5).mul(1.5).add(ragged).add(ledges.mul(near.oneMinus()).mul(0.6)).toVar();
    return { place, near };
  };

  const wetten = (s, color = s.color) => {
    const wet = saturate(mask.b), k = s.spec.scalars;
    return { color: color.mul(mix(float(1), float(k.wetAlbedoScale), wet)), roughness: mix(s.roughness, float(k.wetRoughness), wet) };
  };
  const finish = (material, { color, roughness, bump, ao, normal = N }) => {
    material.colorNode = color;
    material.roughnessNode = roughness.clamp(0.06, 1);
    material.metalnessNode = float(0);
    material.normalNode = toView(normal.add(bump));
    material.aoNode = ao;
    material.receivedShadowPositionNode = shadowPosition;
    // three casts from back faces by default; terrain is an open sheet, so light would leak in at its foot.
    material.shadowSide = DoubleSide;
    return material;
  };
  /** Light that entered elsewhere and left here: three's thickness lobe, lit and shadowed with the sun. */
  const scatter = (material, spec, tint, weight) => {
    const k = spec.scalars;
    material.thicknessColorNode = tint.mul(vec3(...k.subsurfaceTint)).mul(weight);
    material.thicknessDistortionNode = float(0.35);
    material.thicknessAmbientNode = float(0.10 * k.subsurfaceStrength);
    material.thicknessAttenuationNode = float(1 / Math.PI);
    material.thicknessPowerNode = float(3);
    material.thicknessScaleNode = mask.a.mul(k.transmission + k.subsurfaceStrength * 0.5).add(k.transmission);
    return material;
  };

  /**
   * Rock from one tile set at 0.21, 1, 5.3 and 23 times its size. Slopes do not change with scale, so a cliff keeps
   * breaking up from arm's length to kilometres. Octaves add up instead of cross-fading: averaging unrelated samples
   * is what turns rock into clay. But each octave only counts at distances where its texels are smaller than a few
   * pixels: enlarged bands laid over near ground look like motion blur.
   *
   * Rock fills most of a picture, so every reading of a map is made only where it shows: behind a branch on its weight, and along
   * the one or two planes out of three that matter. All of it therefore is one function, which writes the material's inputs.
   * `placed`: rock that was set down on the terrain, such as fill under a house. It carries its own snow, in mask R.
   */
  const createRock = (name, placed = false) => {
    const roughness = property('float', 'afRoughness'), lean = property('vec3', 'afBump'), shape = property('vec3', 'afNormal'), shelter = property('float', 'afShelter');
    const color = Fn(() => {
      const spec = specs.get('af-rock'), maps = textures.get('af-rock'), P = positionWorld, away = viewDistance.toVar(), tile = spec.tileMetres;
      const dx = cameraWorldMatrix.mul(vec4(positionView.dFdx(), 0)).xyz.toVar(), dy = cameraWorldMatrix.mul(vec4(positionView.dFdy(), 0)).xyz.toVar();
      const near = (from, to) => smoothstep(to, from, away).toVar();
      /**
       * The two planes that matter most for triplanar weights. The third one's share is taken off all of them, so nothing jumps where
       * the choice changes; `least` is taken off too, so that a second plane is left out sooner. Shares add up to 1.
       */
      const planes = (w, least) => {
        const first = step(w.y, w.z).mul(step(w.z, w.y).oneMinus()).add(1).mul(step(max(w.y, w.z), w.x).oneMinus()).toVar(), last = step(w.z, w.y).add(1).mul(step(min(w.y, w.z), w.x)).toVar(); // 0, 1 or 2
        const off = max(min(w.x, min(w.y, w.z)), least).toVar(), big = max(w.x, max(w.y, w.z)).toVar(), middle = w.x.add(w.y).add(w.z).sub(big).sub(min(w.x, min(w.y, w.z)));
        const a = big.sub(off).toVar(), b = middle.sub(off).max(0).toVar(), sum = a.add(b).toVar();
        return [[first, a], [int3(first, last), b]].map(([axis, part]) => {
          // U and V are the world axes along which the map runs on this plane; `high` is 1 where it is seen from above.
          const side = step(axis, 0.5).toVar(), high = step(abs(axis.sub(1)), 0.5).toVar(), U = vec3(side.oneMinus(), 0, side).toVar(), V = vec3(0, high.oneMinus(), high).toVar(), uv = v => vec2(dot(v, U), dot(v, V));
          return { high, front: side.add(high).oneMinus(), share: part.div(sum).toVar(), at: uv(P).toVar(), dx: uv(dx).toVar(), dy: uv(dy).toVar(), uv, bump: t => U.mul(t.x).add(V.mul(t.y)) };
        });
      };
      const int3 = (first, last) => first.add(last).negate().add(3).toVar();
      /** Runs f(plane) for the first plane, and for the second one where it has a share. */
      const each = (pair, f) => { f(pair[0]); If(pair[1].share.greaterThan(0), () => { f(pair[1]); }); };

      // Seabed deeper than light shows it through the water is a plain dark film.
      const sunk = smoothstep(-4, -6, P.y).toVar(), awash = sunk.lessThan(1).toVar();
      // Macro noise, as in macro() above. Close by, one slanting projection that does not ask which way a face looks: patches of colour belong to
      // the rock and run on across its edges. On a mountain it would draw hairs down the slopes that lie along it, so the planes take over.
      const broad = planes(crispWeights(N, 5), 0.06), FIELDS = FIELD_METRES.map(size => [size, vec4(0).toVar()]), whole = near(130, 190), aslant = v => vec2(v.x.add(v.y.mul(0.62)), v.z.add(v.y.mul(0.41)));
      If(awash.and(whole.greaterThan(0)), () => { const at = aslant(P).toVar(), a = aslant(dx).toVar(), b = aslant(dy).toVar(); for (const [size, sum] of FIELDS) sum.addAssign(texture(noise, at.div(size)).grad(a.div(size), b.div(size)).mul(whole)); });
      If(awash.and(whole.lessThan(1)), () => each(broad, plane => { for (const [size, sum] of FIELDS) sum.addAssign(texture(noise, plane.at.div(size).add(plane.high.mul(0.37).add(plane.front.mul(0.71)))).grad(plane.dx.div(size), plane.dy.div(size)).mul(plane.share.mul(whole.oneMinus()))); }));
      const field = (metres, channel) => FIELDS.reduce((x, y) => (Math.abs(Math.log(y[0] / metres)) < Math.abs(Math.log(x[0] / metres)) ? y : x))[1][channel];

      // Near by the mesh normals alone carry the shape: a face normal would draw the triangles, and, as it also steers the
      // projections and the joints below, cut those off along straight edges. Far off, where one triangle spans a whole
      // block, it keeps breaks sharp; a small share, or a whole triangle turns from a low sun and shows as a dark patch.
      const normal = fractured(field(140, 'g').mul(0.3).add(0.12).max(crease.mul(0.4)).mul(smoothstep(70, 420, away))).toVar();
      // Where snow surely lies, the rock below need not be worked out. What the rock itself holds can take away `slip` at most.
      const mapped = !placed && snowField !== null, place = float(-1).toVar(), nigh = float(1).toVar(), slip = normal.y.sub(0.45).min(0).mul(near(250, 700)).mul(1.2).toVar();
      if (mapped) If(awash, () => { const ground = groundCover(); place.assign(ground.place); nigh.assign(ground.near); });
      const bare = place.add(slip.sub(0.3).mul(nigh)).lessThan(0.3).or(mask.b.greaterThan(0));

      const albedo = vec3(0).toVar(), rough = float(ROCK_ROUGHNESS).toVar(), bump = vec3(0).toVar(), ao = float(1).toVar(), held = slip.toVar();
      const rock = () => {
        // Few blended projections, so fractures stay legible. From afar the strata seen from above would run along +X
        // whatever the slope and turn into fur on a talus face, so there that projection only gets nearly level ground;
        // near by, a weaker bias shares the stretching between the projections.
        const pair = planes(crispWeights(normal.mul(vec3(1, mix(0.8, 0.5, smoothstep(40, 400, away)), 1)), 9), 0.07);
        const reach = (from, to, least = 0) => smoothstep(from, to, away).mul(1 - least).add(least).toVar();
        // Seen edge on, small bumps would hide each other; painted ones only crowd into hairs that run down every flank.
        const close = near(70, 320), facing = mix(1, smoothstep(0.03, 0.5, N.dot(cameraPosition.sub(P).normalize())).mul(0.65).add(0.35), close).toVar(), square = mix(facing.mul(facing), float(1), near(20, 60).mul(0.75)).toVar(); // the tile also stretches there; beside the eye its grain is wide enough to stand
        // Once a few pixels hold a whole tile, only its mean is left, and that is 1.
        const pixel = max(dx.length(), dy.length()).toVar(), left = smoothstep(tile / 4, tile / 10, pixel).toVar();
        // [scale, turn in degrees, offset, bump, colour contrast, share of the bump and of the colour in use]
        const OCTAVES = [
          [4.7, 33, [0.19, 0.43], 0.6, 0.8, near(14, 55).mul(square).toVar(), near(14, 55).mul(square).toVar()],
          [1, 0, [0, 0], 0.9, 0.7, reach(10, 90, 0.9).mul(square).mul(left).toVar(), reach(10, 90, 0.6).mul(square).mul(left).toVar()],
          [1 / 5.3, -8, [0.37, 0.61], 1.15, 0.85, reach(15, 110, 0.12), reach(25, 140)],
          [1 / 23, 5, [0.71, 0.13], 1.15, 0.9, reach(80, 500), reach(100, 600)],
        ];
        // Loose debris lies at or below its angle of repose; anything steeper is bedrock.
        const slack = smoothstep(0.64, 0.80, N.y.add(field(140, 'a').sub(0.5).mul(0.16))).mul(crease.mul(near(200, 900)).oneMinus()).toVar(); // nor are the tops of single blocks
        // Close by, ground is bedrock swept clean by ice; gravel collects where the producer darkened a hollow.
        const loose = slack.mul(mix(1, smoothstep(0, 0.3, field(37, 'a').sub(0.62).add(mask.g.oneMinus().mul(1.1))), close)).toVar(), firm = loose.lessThan(1).toVar();

        // Talus: angular stones of 0.1, 0.45 and 2 m instead of strata, paler and dustier, in patches of coarse and fine.
        const patch = gated(loose.greaterThan(0), (a, b) => texture(noise, P.xz.div(38).add(0.1)).grad(a.xz.div(38), b.xz.div(38))).toVar();
        const rubble = smoothstep(0.32, 0.6, patch.r.mul(0.6).add(field(140, 'b').mul(0.4))).mul(smoothstep(0, 0.02, loose)).toVar(), warp = vec3(patch.g, patch.b, patch.a).mul(0.7).toVar();
        const g1 = near(12, 45).mul(rubble.mul(0.7).add(0.3)).toVar(), g2 = near(90, 420).mul(rubble).mul(mix(1, 0.45, close)).toVar(), g3 = near(500, 2600).mul(rubble).mul(0.55).toVar();
        // Bedrock close by: chipped faces of 0.25 and 0.9 m, in zones, between smoother ground polished by the ice.
        const broken = smoothstep(0.38, 0.62, field(37, 'r').mul(0.7).add(field(140, 'g').mul(0.3))).mul(close).mul(slack.mul(0.4).oneMinus()).toVar();
        const skew = vec3(field(37, 'g'), field(37, 'b'), field(37, 'a')).mul(1.6).toVar();
        const c1 = near(14, 60).mul(broken).mul(facing).toVar(), c2 = broken.mul(0.65).add(close.mul(0.35)).toVar();
        // [map, metres of one tile, offset, warp, where it counts]; each gives lean, face and tone of the pieces.
        const PIECES = [
          [stones, 2.3, 0.3, null, loose.greaterThan(0).and(g1.greaterThan(0))], [stones, 9.1, 0.7, warp, loose.greaterThan(0).and(g2.greaterThan(0))], [stones, 43, 0.1, warp.mul(3), loose.greaterThan(0).and(g3.greaterThan(0))],
          [flakes, 2.3, 0.2, skew, firm.and(c1.greaterThan(0))], [flakes, 8.3, 0.6, skew, firm.and(c2.greaterThan(0))],
        ].map(([map, metres, offset, warped, active]) => ({ map, metres, offset, warped, active: active.toVar(), bump: vec3(0).toVar(), face: float(0).toVar(), tone: float(0).toVar() }));
        const taps = OCTAVES.map(([, , , , , bumpShare, toneShare]) => ({ active: max(bumpShare, toneShare).greaterThan(0).toVar(), bump: vec3(0).toVar(), tone: float(0).toVar(), ao: float(0).toVar() }));
        const hue = vec3(0).toVar(), hued = near(60, 180), toned = close.greaterThan(0).toVar();
        each(pair, plane => {
          // Seen from above the bands would run down every slope that faces east or west, like fur. Squeezed along their
          // length they come out as blotches.
          const squeeze = vec2(plane.high.mul(0.4).add(1), 1).div(tile).toVar();
          const place = [plane.at, plane.dx, plane.dy].map(v => v.mul(squeeze).toVar());
          OCTAVES.forEach(([scale, degrees, offset, strength], i) => {
            const cos = Math.cos(degrees * Math.PI / 180), sin = Math.sin(degrees * Math.PI / 180), to = taps[i], turn = v => vec2(v.x.mul(scale * cos).sub(v.y.mul(scale * sin)), v.x.mul(scale * sin).add(v.y.mul(scale * cos)));
            If(to.active, () => {
              const t = texture(maps.detail, turn(place[0]).add(vec2(...offset))).grad(turn(place[1]), turn(place[2])).toVar(), b = unpack(t);
              to.bump.addAssign(plane.bump(vec2(b.x.mul(cos).add(b.y.mul(sin)), b.y.mul(cos).sub(b.x.mul(sin)))).mul(plane.share.mul(strength)));
              to.tone.addAssign(t.z.mul(2).mul(plane.share)); to.ao.addAssign(t.w.mul(plane.share));
            });
          });
          // Hue comes from the tile at its own size only, and close by. The other sizes darken and lighten; four hues multiplied turn rock brown.
          If(hued.greaterThan(0), () => { hue.addAssign(texture(maps.baseColor, place[0]).grad(place[1], place[2]).rgb.mul(plane.share)); });
          for (const to of PIECES) If(to.active, () => {
            const t = texture(to.map, (to.warped ? plane.uv(P.add(to.warped)) : plane.at).div(to.metres).add(to.offset)).grad(plane.dx.div(to.metres), plane.dy.div(to.metres)).toVar();
            to.bump.addAssign(plane.bump(unpack(t).mul(2)).mul(plane.share)); to.face.addAssign(t.b.mul(plane.share)); to.tone.addAssign(t.a.mul(plane.share));
          });
        });
        const [gravel, cobbles, boulders, chips, slabs] = PIECES;
        const [grain, fine, block, crag] = OCTAVES.map(([, , , , contrast, bumpShare, toneShare], i) => ({
          bump: taps[i].bump.mul(bumpShare), tone: mix(float(1), taps[i].tone.sub(1).mul(contrast).add(1), toneShare).toVar(), ao: mix(1, taps[i].ao, bumpShare).toVar(),
        }));
        const tint = mix(vec3(1), hue.div(luminance(hue).max(1e-4)).div(vec3(...ROCK_MEAN).div(ROCK_MEAN[0] * 0.2126 + ROCK_MEAN[1] * 0.7152 + ROCK_MEAN[2] * 0.0722)), hued.mul(OCTAVES[1][6]).mul(OCTAVES[1][4])).toVar();
        // Pits and knobs of 45, 14 and 4 cm from noise in the solid, which no slope can stretch. They stand in for part of the
        // tile close by, where a steep flank would draw it out into streaks.
        const solid = vec3(0).toVar(), SOLID = 16; // units after which the map repeats
        for (const [scale, amount, from, to] of [[2.2, 0.30, 45, 160], [7.1, 0.26, 18, 70], [23, 0.34, 12, 45]]) If(away.lessThan(to), () => { solid.addAssign(texture3D(solids, P.mul(scale / SOLID)).level(0).rgb.mul(2).sub(1).mul(smoothstep(1.2 / scale, 0.4 / scale, pixel)).mul(smoothstep(to, from, away).mul(facing).mul(amount))); });
        // Patches of decimetres to metres, also from the solid, so that they run across edges. Means as of the noise map, which the steps below are set for.
        const spot = vec4(0.5).toVar();
        If(toned, () => {
          const patchy = texture3D(solids, P.div(1.5 * SOLID)).level(0).rgb.sub(0.5).toVar();
          spot.assign(mix(spot, vec4(patchy, patchy.x.sub(patchy.y).add(patchy.z).mul(0.6)).mul(1.15).add(vec4(solid, solid.y).mul(0.4)).add(vec4(0.451, 0.442, 0.547, 0.339)), close.mul(4).min(1)));
        });
        const speckle = solid.x.add(solid.y).mul(0.5).add(1).toVar();
        const cavity = grain.ao.pow(0.4).mul(fine.ao.pow(mix(1, 0.6, close))).mul(block.ao).mul(crag.ao).pow(smoothstep(40, 400, away).mul(0.45).add(1.15)).toVar(); // near by, small cracks and foreshortened ones would merge into dark hairs
        const shade = (piece, weight, contrast) => mix(float(1), piece.face.mul(0.55).add(0.45).mul(piece.tone.sub(0.5).mul(contrast).add(1)), weight);

        // Joints as planes cut through the solid: open, wavering cracks with worn edges that turn round every corner of the
        // rock, where a texture would stretch. [direction, metres apart, crack width, noise channels]
        const JOINTS = [[[0.86, 0.22, 0.46], 2.6, 0.03, 'r', 'g'], [[-0.45, 0.3, 0.84], 3.4, 0.03, 'g', 'b'], [[0.16, 0.96, -0.22], 1.5, 0.022, 'b', 'r']];
        const bedrock = close.mul(loose.oneMinus()).toVar(), cracks = float(1).toVar(), worn = vec3(0).toVar(), dealt = float(1).toVar();
        // Rock breaks along its joints, so its faces lie along them too. The mesh is too coarse for that and round, like something melted. In
        // zones the normal snaps to the nearest joint, a little differently on each block of some 4 m.
        If(broken.add(bedrock).greaterThan(0).and(loose.lessThan(1)), () => {
          const ways = JOINTS.map(([along]) => vec3(...along.map(v => v / Math.hypot(...along)))), sides = vec3(...ways.map(d => dot(normal, d))).toVar(), even = sides.mul(sides), sharp = even.mul(even).mul(even).mul(sides).toVar(); // a high power: one joint wins, and the next one starts at an edge
          const k = floor(vec3(...ways.map((d, i) => dot(P, d).add(field(37, 'rgb'[i]).sub(0.5).mul(4)).add(field(9, 'gbr'[i]).sub(0.5).mul(1.3)).div([3.6, 4.7, 2.3][i])))).toVar();
          const chance = fract(vec3(dot(k, vec3(0.1031, 0.3571, 0.7377)), dot(k, vec3(0.6173, 0.1327, 0.4519)), dot(k, vec3(0.2741, 0.8123, 0.1931))).add(0.5).mul(vec3(13.37, 17.91, 11.73))).toVar();
          const zone = smoothstep(0.30, 0.55, field(37, 'a').mul(0.6).add(field(140, 'g').mul(0.4))).mul(0.5).add(0.5).mul(bedrock).toVar();
          const face = normalize(ways.map((d, i) => d.mul(sharp[AXES[i]])).reduce((x, y) => x.add(y)).div(dot(abs(sharp), vec3(1)).max(1e-5)).add(chance.sub(0.5).mul(smoothstep(0.8, 0.15, pixel).mul(0.8))));
          worn.addAssign(face.sub(normal).mul(zone).mul(0.8)); dealt.assign(chance.x.sub(0.5).mul(0.36).mul(zone).add(1));
        });
        If(bedrock.greaterThan(0).and(pixel.lessThan(0.3)), () => { // none is drawn where pixels are larger
          for (const [along, metres, width, a, b] of JOINTS) {
            const size = Math.hypot(...along), d = vec3(...along.map(v => v / size)), c = dot(P, d).add(field(37, a).sub(0.5).mul(1.9)).add(spot[b].sub(0.5).mul(0.35)).div(metres).add(0.4).toVar(), k = floor(c.add(0.5)).toVar();
            const steep = dot(normal, d), flat = steep.mul(steep).oneMinus().sqrt().max(0.4).toVar(), off = c.sub(k).mul(metres).div(flat).toVar(), dist = abs(off).toVar(); // metres along the surface to the nearest plane
            const wide1 = abs(dot(dx, d)).add(abs(dot(dy, d))).mul(0.8).div(flat).clamp(0, 0.5).toVar(), drawn = smoothstep(0.12, 0.03, wide1).mul(smoothstep(0.6, 0.9, flat)).mul(smoothstep(0.45, 0.85, facing)); // edge on, thin cracks would flicker as dots; on a face along the joint they would draw islands
            // A joint gapes here, closes to a hair there and is healed a few steps on. One of even width looks drawn.
            const gape = smoothstep(0.40, 0.68, field(9, a).mul(0.55).add(spot[b].mul(0.45))).toVar(), wide = gape.mul(1.25).add(0.1).mul(width).toVar();
            const open = smoothstep(0.42, 0.56, fract(k.mul(0.7549).add(metres)).mul(0.5).add(field(140, b).mul(0.5))).mul(bedrock).mul(drawn).mul(smoothstep(0, 0.35, gape)).toVar();
            cracks.mulAssign(smoothstep(wide1.add(wide), wide1.mul(0.5).add(wide.mul(0.2)), dist).mul(open).mul(smoothstep(0, 0.02, wide1).mul(-0.3).add(0.78)).mul(gape.mul(0.5).add(0.5)).oneMinus());
            worn.addAssign(d.mul(off.sign().negate()).mul(smoothstep(0.16, 0.02, dist).mul(open).mul(gape.mul(0.5).add(0.2))));
          }
        });
        const fineTone = tint.mul(fine.tone).toVar(), debris = shade(gravel, g1.mul(0.8), 0.6).mul(shade(cobbles, g2, 0.9)).mul(shade(boulders, g3, 0.7));
        const base = vec3(...ROCK_BASE).mul(speckle).mul(dealt).mul(mix(grain.tone.mul(fineTone).mul(block.tone).mul(crag.tone).mul(shade(chips, c1.mul(0.5), 0.5)).mul(shade(slabs, c2.mul(0.6), 0.5)),
          grain.tone.mul(0.6).add(0.4).mul(fineTone.mul(0.7).add(0.3)).mul(block.tone.mul(0.4).add(0.6)).mul(debris).mul(mix(1.05, 1.45, rubble)).mul(vec3(1.02, 1, 0.97)), loose)).toVar();
        ao.assign(mix(cavity.mul(cracks), grain.ao.pow(0.4).mul(fine.ao).mul(mix(1, cobbles.face, g2.mul(0.5))), loose));
        bump.assign(mix(solid.add(grain.bump.mul(0.5)).add(fine.bump.mul(mix(1, 0.4, close))).add(block.bump).add(crag.bump).add(chips.bump.mul(c1.mul(0.55))).add(slabs.bump.mul(c2.mul(0.8))).add(worn),
          solid.mul(0.7).add(grain.bump.mul(0.5)).add(fine.bump.mul(mix(0.9, 0.5, rubble))).add(block.bump.mul(mix(0.8, 0.4, rubble))).add(gravel.bump.mul(g1.mul(0.55))).add(cobbles.bump.mul(g2.mul(0.8))).add(boulders.bump.mul(g3)), loose));

        // Bedding on the scale of cliffs: broad, tilted, warped layers with uneven thickness.
        const tap = (uv, a, b) => texture(noise, uv).grad(a, b), LAY = vec3(0.11 / 900, 1 / 900, 0);
        const bed = P.y.add(P.x.mul(0.11)).add(field(2500, 'a').mul(190)).div(900).toVar(), bedX = dot(dx, LAY).toVar(), bedY = dot(dy, LAY).toVar();
        const strata = tap(vec2(bed, P.z.div(21000)), vec2(bedX, 0), vec2(bedY, 0)).b.mul(0.6).add(tap(vec2(bed.mul(3.7), 0.31), vec2(bedX.mul(3.7), 0), vec2(bedY.mul(3.7), 0)).r.mul(0.4)).sub(0.5);
        // Seepage: dark and pale streaks that follow the wall down, stretched some twelve to one.
        const run = v => vec2(v.x.add(v.z), v.y.div(12)).div(70), steep = smoothstep(0.62, 0.3, N.y).toVar(), streak = vec4(0).toVar();
        If(steep.greaterThan(0), () => { streak.assign(tap(run(P), run(dx), run(dy))); });
        const stain = smoothstep(0.52, 0.72, streak.r).mul(-0.42).add(smoothstep(0.62, 0.8, streak.g).mul(0.22)).mul(steep).mul(near(15, 70).mul(-0.75).add(1)); // on a block beside the eye it would be a smear
        // Keep the original subtle colour variation for fill and placed rocks. On mountain bedrock, use the existing
        // kilometre-scale and formation-scale fields to distinguish coherent lithological bodies, not speckled colour.
        // The bedding term gently bends contacts; talus mixes material from above and should show less contrast.
        const localZone = mix(vec3(0.915, 0.98, 1.06), vec3(0.985, 1.0, 1.0), smoothstep(0.38, 0.72, field(560, 'g').mul(0.85).add(field(140, 'r').mul(0.15))));
        const zone = placed ? localZone : formationTint(field(2800, 'r'), field(560, 'g'), strata, loose, localZone,
          { mix, smoothstep, vec3 });
        const grown = base.mul(strata.mul(1.3).add(1)).mul(stain.add(1)).mul(zone).mul(mix(0.42, 1.04, ao)).toVar();
        If(toned, () => {
          // Gneiss: folded pale and dark layers of decimetres to metres and a few thin pegmatite veins, cut through the solid
          // so that they run on across every face.
          const LAYERS = vec3(0.52, 0.66, -0.44), lay = dot(P, LAYERS).add(field(37, 'a').mul(5)).add(field(140, 'r').mul(14)).add(spot.r.mul(0.5)).toVar(), solidly = close.mul(loose.oneMinus()).toVar();
          const gneiss = tap(vec2(field(140, 'b').add(spot.a.mul(0.03)), lay.div(13)), vec2(0, dot(dx, LAYERS).div(13)), vec2(0, dot(dy, LAYERS).div(13))).toVar();
          const vein = smoothstep(0.022, 0.008, abs(gneiss.b.sub(0.47))).mul(smoothstep(0.45, 0.6, field(37, 'g'))).mul(solidly);
          const banded = mix(grown.mul(gneiss.r.sub(0.5).mul(1.5).mul(close).mul(loose.mul(0.7).oneMinus()).add(1)), vec3(0.34, 0.32, 0.29).mul(ao), vein.mul(0.6));
          // Growth and stains in patches of decimetres to metres.
          const crust = smoothstep(0.5, 0.62, spot.r.mul(0.65).add(field(37, 'b').mul(0.35))).mul(solidly); // black lichen
          const iron = smoothstep(0.52, 0.72, spot.g.mul(0.5).add(field(37, 'g').mul(0.5))).mul(close);
          grown.assign(banded.mul(mix(vec3(1), vec3(0.56, 0.57, 0.56), crust.mul(0.75)).mul(mix(vec3(1), vec3(1.16, 0.97, 0.76), iron.mul(0.7))).mul(mix(1, smoothstep(0.25, 0.75, mask.g).mul(0.4).add(0.6), close))));
        });
        // Tide marks: weed, a black film of algae, then a pale line of salt and barnacles. Swell blurs their height.
        const tide = P.y.sub(field(37, 'r').sub(0.5).mul(1.6)).sub(spot.b.sub(0.5).mul(0.9)).toVar(), below = smoothstep(1.25, 0.75, tide).toVar();
        const pale = smoothstep(0.9, 1.4, tide).mul(smoothstep(2.3, 1.5, tide)).mul(smoothstep(0.35, 0.6, spot.a));
        const marked = mix(mix(grown, vec3(0.30, 0.295, 0.27).mul(ao), pale.mul(0.5)), mix(vec3(0.046, 0.044, 0.026), vec3(0.036, 0.038, 0.036), smoothstep(0.1, 0.5, tide)).mul(base.x.mul(3).add(0.5)), below.mul(0.85)).toVar();
        // Above the tide waves splash: dark wet rock, then specks of yellow lichen that live on salt, up to where the spray reaches.
        const splash = smoothstep(3.6, 1.4, tide).mul(close).mul(field(37, 'b').add(0.45).min(1)).toVar(), salted = smoothstep(2.2, 4, tide).mul(smoothstep(11, 5, tide)).mul(close).mul(smoothstep(0.55, 0.66, spot.a.mul(0.78).add(field(9, 'g').mul(0.22)))).toVar();
        marked.assign(mix(marked, vec3(0.235, 0.19, 0.095).mul(ao), salted.mul(0.5)).mul(splash.mul(-0.38).add(1)));
        const damp = wetten({ spec, color: marked, roughness: mix(float(ROCK_ROUGHNESS), float(0.72), splash) });
        albedo.assign(damp.color);
        // Many wet facets in one pixel glint together as a dull sheen; drawn as smooth as one facet, the band along the water sparkles in a low sun.
        // Water stands in hollows and runs off the rest, so no whole face shines.
        const film = smoothstep(0.45, 0.7, spot.g.mul(0.6).add(grain.ao.oneMinus().mul(0.4)).add(0.1)).toVar();
        rough.assign(mix(mix(damp.roughness, float(0.66), below.mul(0.8)).max(film.mul(-0.22).add(0.74)), float(0.92), smoothstep(0.05, 0.22, pixel)));
        held.addAssign(ao.sub(0.85).mul(-0.4).add(normalize(normal.add(bump)).y.sub(normal.y).mul(0.33)));
      };
      If(mapped ? bare.and(awash) : awash, rock);
      If(sunk.greaterThan(0), () => {
        albedo.assign(mix(albedo, vec3(0.059, 0.057, 0.042).mul(mix(1, spec.scalars.wetAlbedoScale, saturate(mask.b))), sunk)); rough.assign(mix(rough, float(0.9), sunk));
        bump.assign(bump.mul(sunk.oneMinus())); ao.assign(mix(ao, float(0.9), sunk));
      });

      const amount = place.add(held.mul(nigh)).toVar(), soft = fwidth(amount).mul(0.7).clamp(0.03, 0.3).toVar();
      const cover = mapped ? smoothstep(soft.negate(), soft, amount).mul(mask.b.mul(1.4).oneMinus().saturate()).toVar() : snowCover(0.6, { edge: ao.sub(0.85).mul(-0.5), relief: normalize(normal.add(bump)).y.sub(normal.y).mul(0.55), normal: mix(N, normal, 0.6), field });
      shape.assign(normal); lean.assign(bump); shelter.assign(ao); roughness.assign(rough);
      If(cover.greaterThan(0).and(awash), () => {
        const snow = snowSurface(field);
        albedo.assign(mix(albedo, snow.color, cover)); roughness.assign(mix(rough, snow.roughness, cover));
        shape.assign(normalize(mix(normal, N, cover.mul(0.8)))); lean.assign(mix(bump, snow.bump, cover)); shelter.assign(mix(ao, float(1), cover));
      });
      return albedo;
    })();
    return finish(new MeshStandardNodeMaterial({ name }), { color, roughness, normal: shape, bump: lean, ao: mask.g.mul(shelter) });
  };

  const snow = (() => {
    const wet = saturate(mask.b), s = snowSurface(macro, float(0), wet);
    return scatter(finish(new MeshSSSNodeMaterial({ name: 'af-snow', ior: 1.31 }), { ...wetten(s), bump: s.bump, ao: mask.g }),
      s.spec, s.color, mix(float(0.6), float(0.30), wet));
  })();

  /**
   * Broken glacier ice: conchoidal flakes at three sizes, short melt runnels, soft layers and thin clear blue veins.
   * Only runnels have a direction in the relief: drawn-out noise in the normals looks like pencil hatching.
   * Returns extra lean of the normal, tone and additional metres of clear ice in the light path.
   */
  const fractureIce = () => {
    const steep = smoothstep(0.75, 0.35, abs(N.y)).toVar(), p = positionWorld;
    const patch = macro(37, 'a').toVar(), warp = vec3(macro(140, 'r'), macro(140, 'g'), macro(140, 'a')).mul(9).add(vec3(patch, macro(37, 'b'), macro(37, 'g')).mul(2.2));
    const large = pieces(flakes, 71, weights, 0.2, warp), middle = pieces(flakes, 19, weights, 0.5, warp), small = pieces(flakes, 5.3, weights, 0.8, warp);
    const k1 = nearness(1200, 4000), k2 = nearness(300, 1500).mul(smoothstep(0.3, 0.6, patch).mul(0.8).add(0.2)), k3 = nearness(60, 260).mul(smoothstep(0.62, 0.35, patch).mul(0.7).add(0.3));
    // Runnels wander down the face, three times as long as wide; the producer models the large flutes.
    const rib = across => texture(noise, vec2(across.add(warp.x.mul(0.6)).div(31), p.y.add(warp.y).div(95))).r.sub(0.5);
    const ribs = vec3(rib(p.x).mul(weights.z), 0, rib(p.z).mul(weights.x)).mul(steep).mul(macro(140, 'b').mul(1.6).add(0.4)).mul(nearness(1500, 5000));
    // Melt scallops and spalls of the tile set at 2.7 times their size, turned so the two never line up.
    const melt = PLANES.map((plane, i) => { const a = plane.uv(p).div(32.4).add(0.23), b = unpack(texture(textures.get('af-glacial-ice').normal, vec2(a.y.negate(), a.x))); return plane.bump(vec2(b.y, b.x.negate())).mul(weights[['x', 'y', 'z'][i]]); }).reduce((x, y) => x.add(y)).mul(1.1);
    // Annual layers, tilted and folded; between them single clear layers a few centimetres to decimetres thick.
    const level = p.y.add(p.x.mul(0.09)).sub(p.z.mul(0.05)).add(macro(140, 'r').mul(16)).add(macro(37, 'r').mul(2.4)).toVar();
    const along = p.x.add(p.z).div(1300), bands = texture(noise, vec2(along, level.div(47))).toVar(), laminae = texture(noise, vec2(along.mul(3).add(0.4), level.div(11))).toVar();
    const thin = (value, width) => smoothstep(width, 0, abs(value.sub(0.5)));
    // Veins crossing the layers: healed crevasses that dip steeply.
    const cross = texture(noise, vec2(p.x.add(p.z.mul(0.6)).add(p.y.mul(0.35)).add(macro(37, 'g').mul(5)).div(83), p.y.div(400))).b;
    const vein = thin(bands.g, 0.026).mul(0.8).add(thin(laminae.b, 0.035).mul(nearness(200, 900)).mul(0.5)).add(thin(cross, 0.02).mul(0.8)).mul(smoothstep(0.35, 0.6, macro(140, 'g').mul(0.6).add(patch.mul(0.4)))).saturate().toVar();
    // Joints between the flakes, open in shattered patches only: narrow, dark and blue inside.
    const joint = (piece, k) => smoothstep(0.55, 0.05, piece.face).mul(k), broken = smoothstep(0.42, 0.62, macro(140, 'a').mul(0.5).add(patch.mul(0.5)));
    const crack = joint(middle, k2).mul(0.8).max(joint(small, k3).mul(0.5)).mul(broken).toVar();
    return {
      bump: large.bump.mul(k1.mul(0.8)).add(middle.bump.mul(k2.mul(0.75))).add(small.bump.mul(k3.mul(0.35))).add(melt.mul(nearness(500, 2500))).add(ribs.mul(0.9)).toVar(),
      tone: bands.r.sub(0.5).mul(0.46).add(laminae.a.sub(0.5).mul(0.22)).add(middle.tone.sub(0.5).mul(k2).mul(0.16)).add(small.tone.sub(0.5).mul(k3).mul(0.12)).add(0.96)
        .mul(mix(1, middle.face.mul(0.28).add(0.72), k2)).mul(mix(1, small.face.mul(0.12).add(0.88), k3)).mul(crack.mul(0.35).oneMinus()).toVar(),
      vein: vein.add(crack.mul(0.35)).toVar(), grime: smoothstep(0.60, 0.74, bands.a).mul(steep).mul(smoothstep(0.3, 0.6, laminae.g)).toVar(), fresh: smoothstep(0.80, 0.95, large.tone).mul(steep).mul(k1).toVar(),
    };
  };

  /**
   * Sea ice: wind-packed snow over bubbly ice that shows at chipped lips and layered walls, soaked dark at the water.
   * Mask A is the light path: low under a crust, high in the foot and in slush hollows, which mask B marks as wet.
   */
  const ice = name => {
    const s = surface(name, PLANES), p = positionWorld, snow = snowSurface();
    const patch = texture(noise, p.xz.div(6.1).add(0.3)).toVar(), wall = smoothstep(0.85, 0.4, abs(N.y)).toVar();
    // Breaks: conchoidal flakes at two sizes, and the layers in which the ice grew, a few centimetres to decimetres thick.
    const large = pieces(flakes, 4.7, weights, 0.2, vec3(patch.g, patch.b, patch.a).mul(0.8)), small = pieces(flakes, 1.3, weights, 0.6);
    const k1 = nearness(120, 600).toVar(), k2 = nearness(25, 110).toVar();
    const layers = texture(noise, vec2(p.x.add(p.z).div(23), p.y.add(patch.r.mul(0.12)).div(2.1))).toVar();
    const slush = smoothstep(0.25, 0.7, mask.b).mul(smoothstep(0.80, 0.95, N.y)).mul(smoothstep(0.03, 0.10, p.y)).toVar();
    // Soaked grains stand out of a film of melt water.
    const lumps = texture(noise, p.xz.div(3.1).add(0.6)).r, grains = texture(noise, p.xz.div(0.9).add(0.2)).g, crumbs = texture(noise, p.xz.div(0.21).add(0.9)).b;
    const grainCoverage = smoothstep(0.44, 0.56, lumps.mul(0.4).add(grains.mul(0.35)).add(crumbs.mul(0.25)));
    // Wet bare ice is not a source of snow grains. Partition the existing slush field between surviving snow and liquid film.
    const wetSurface = slushSurfaceWeights(smoothstep(0.08, 0.65, mask.r), slush, grainCoverage, mix);
    const clods = wetSurface.clods.toVar(), liquid = wetSurface.liquid.toVar();
    // The sea keeps a hand's breadth of the wall wet whatever the vertices say; above it spray and melt leave a damp band.
    const reach = p.y.add(layers.a.sub(0.5).mul(0.16)).add(patch.b.sub(0.5).mul(0.12)).toVar();
    const soaked = smoothstep(0.20, 0.11, reach).mul(slush.oneMinus()).toVar(), damp = smoothstep(0.38, 0.14, reach).mul(wall).toVar();
    // A wall is a break and shows the crystals of glacier ice, not the scoured top of the floe.
    const glassy = textures.get('af-glacial-ice'), sides = [PLANES[0], PLANES[2]], lean = weights.x.add(weights.z).add(1e-4);
    const onWall = f => sides.map((plane, i) => f(plane, plane.uv(p).div(4.8).add(0.3)).mul([weights.x, weights.z][i].div(lean))).reduce((x, y) => x.add(y));
    const crystal = onWall((plane, uv) => texture(glassy.baseColor, uv).rgb).toVar(), facets = onWall((plane, uv) => plane.bump(unpack(texture(glassy.normal, uv)))).toVar();
    // Clear layers and the thin ice at the water pass light on, so it gathers colour there.
    // Low roughness in the existing sea-ice recipe identifies clearer windows; frost and bubbles shorten the effective path.
    // Keep the new contrast off snow, wet surfaces and broken walls, which have separate optical treatments.
    const clarity = smoothstep(0.55, 0.22, s.roughness);
    const exposed = wall.oneMinus().mul(smoothstep(0.15, 0.65, mask.r).oneMinus()).mul(mask.b.oneMinus().saturate());
    const optics = seaIceOpticalFactors(clarity, exposed, mix);
    const path = pow(mask.a, 1.5).mul(ICE_PATH_METRES).mul(patch.g.add(0.5)).mul(optics.pathScale).add(soaked.mul(3.5)).add(smoothstep(0.52, 0.62, layers.b).mul(wall).mul(k1).mul(2.2)).add(slush.mul(2.5)).toVar();
    const absorbed = exp(vec3(...s.spec.scalars.absorptionPerMetre).add(vec3(0.02, 0.004, 0.012)).mul(path).negate()).toVar(); // brine and algae turn the blue greenish
    const tone = layers.r.sub(0.5).mul(wall).mul(0.5).add(large.tone.sub(0.5).mul(k1).mul(mix(0.22, 0.34, wall))).add(small.tone.sub(0.5).mul(k2).mul(0.16)).add(1).mul(mix(1, large.face.mul(0.25).add(0.75), k1)).toVar();
    const bare = mix(s.color, crystal, wall).mul(tone).mul(absorbed).mul(mix(1, 0.34, soaked)).mul(mix(1, 0.74, damp)).mul(mix(1, 0.62, liquid));
    const mush = mix(bare, snow.color.mul(vec3(0.72, 0.80, 0.84)), clods);
    // Crust: grey-blue where the wind has thinned or the sea has soaked it, clean and faintly warm in the drifts.
    const thin = smoothstep(0.70, 0.30, mask.r.mul(0.5).add(patch.r.mul(0.35)).add(macro(37, 'b').mul(0.25))).toVar();
    const drifted = PLANES[1].bump(unpack(texture(textures.get('af-snow').detail, p.xz.div(27).add(0.4)))).mul(nearness(150, 700)); // long sastrugi between the mesh and the snow tile
    const crust = snow.color.mul(mix(vec3(1.0, 0.985, 0.96), vec3(0.70, 0.79, 0.86), thin)).mul(patch.a.sub(0.5).mul(0.16).add(1));
    // It feathers out over the lip in grains and small clods; the terrain's crisp snow edge looks cut out at this size.
    const cover = smoothstep(-0.13, 0.13, mask.r.sub(0.40).add(patch.r.sub(0.5).mul(0.45)).add(small.tone.sub(0.5).mul(k2.mul(0.3))).add(s.orm.g.sub(0.6).mul(0.5)).sub(smoothstep(0.85, 0.35, N.y).mul(0.55)))
      .mul(slush.oneMinus()).mul(soaked.oneMinus()).toVar();
    const sharp = normalize(mix(N, face, crease.mul(0.85).add(0.06)));
    const material = finish(new MeshSSSNodeMaterial({ name, ior: s.spec.scalars.ior }), {
      color: mix(mush, crust, cover), roughness: mix(mix(mix(s.roughness, float(s.spec.scalars.wetRoughness), soaked.max(liquid.mul(0.9)).max(damp.mul(0.5))), float(0.5), clods), snow.roughness, cover),
      normal: normalize(mix(sharp, N, cover.mul(0.5))),
      bump: mix(mix(s.bump, facets, wall).add(large.bump.mul(k1).mul(mix(0.55, 1.9, wall))).add(small.bump.mul(k2).mul(mix(0.4, 1.3, wall))).add(vec3(0, layers.r.sub(0.5).mul(wall).mul(k1).mul(0.8), 0)).mul(slush.mul(0.85).oneMinus()).add(snow.bump.mul(clods.mul(0.65))), snow.bump.add(drifted.mul(0.9)), cover),
      ao: mask.g.mul(mix(s.orm.r, float(1), cover)),
    });
    return scatter(material, s.spec, absorbed.mul(luminance(s.color)), cover.mul(0.8).oneMinus().mul(mix(1, 0.45, soaked)).mul(optics.scatterScale));
  };

  const glacier = (() => {
    const s = surface('af-glacial-ice', PLANES), f = fractureIce(), k = s.spec.scalars;
    const cleft = mask.g.oneMinus().saturate().toVar(), snow = snowSurface();
    // Moraine. Mask A below the crust's 0.4 marks debris (see glacier.json). The mask only sets how likely it is: streaks
    // along the flow, patches and single stones decide where, so its edge frays instead of following the vertices.
    const p = positionWorld, likely = smoothstep(0.33, 0.09, mask.a).mul(smoothstep(0.75, 0.35, N.y).mul(0.42).oneMinus()).toVar(); // little stays on a wall
    const rocks = pieces(stones, 13, weights, 0.4), heaps = pieces(stones, 67, weights, 0.6), grit = pieces(stones, 3.1, weights, 0.9);
    const streak = texture(noise, vec2(p.x.add(macro(140, 'g').mul(20)).div(62), p.z.div(900))).toVar();
    const broken = streak.r.sub(0.5).mul(1.1).add(macro(37, 'r').sub(0.5).mul(0.7)).add(rocks.tone.sub(0.5).mul(0.45)).add(grit.tone.sub(0.5).mul(nearness(60, 300)).mul(0.3));
    const debris = smoothstep(-0.03, 0.09, likely.sub(0.52).add(broken)).mul(smoothstep(0.02, 0.2, likely)).toVar();
    const film = likely.mul(macro(37, 'b').mul(0.5).add(streak.b.mul(0.5))).mul(0.9).toVar(); // dust and grit between the stones
    const far = nearness(250, 1400).toVar();
    const stone = vec3(...ROCK_BASE).mul(mix(vec3(0.95, 0.98, 1.03), vec3(1.18, 1, 0.80), streak.g)).mul(mix(0.5, 1.35, heaps.tone.mul(0.5).add(streak.a.mul(0.6))).mul(heaps.face.mul(0.45).add(0.55)).mul(mix(float(0.9), rocks.tone.mul(1.25).add(0.4).mul(rocks.face.mul(0.6).add(0.4)), far))).mul(mix(1, grit.tone.mul(0.7).add(0.65), nearness(60, 300)));

    // The crust of a weathered face is bubbly and nearly grey; only thick, fresh ice keeps the tile's blue.
    const weather = smoothstep(0.35, 0.75, macro(170, 'b').add(N.y.mul(0.25))).mul(0.7).mul(cleft.mul(1.5).oneMinus().saturate()).toVar();
    const crust = mask.a.mul(1.45).oneMinus().saturate().max(weather.mul(0.7)).mul(cleft.mul(1.3).oneMinus().saturate());
    const pale = mix(s.color, vec3(1.02, 1.0, 0.975).mul(luminance(s.color)).mul(1.03), crust).mul(f.tone).toVar();
    // Metres of clear ice the light has crossed. Light in a cleft bounces from wall to wall, so it adds up there.
    const path = pow(mask.a, 2).mul(ICE_PATH_METRES).mul(macro(120, 'g').add(0.5)).mul(weather.oneMinus()).add(cleft.mul(5.5)).add(f.vein.mul(8)).add(f.fresh.mul(3.5)).mul(debris.oneMinus()).toVar();
    const absorbed = exp(vec3(...k.absorptionPerMetre).mul(path).negate()).toVar();
    const dusty = mix(pale.mul(absorbed), vec3(0.23, 0.215, 0.19), film.max(f.grime.mul(0.34))); // ash and dust of single years band the walls
    const iced = { spec: s.spec, color: mix(dusty, stone, debris), roughness: mix(s.roughness.sub(f.fresh.add(f.vein).mul(0.08)), float(0.88), debris.max(film)) };
    const wet = wetten(iced), cover = snowCover(0.4, { edge: texture(noise, p.xz.div(23)).b.sub(0.5).mul(1.6).add(s.orm.r.sub(0.9).mul(0.5)) }).mul(debris.oneMinus()).toVar();
    const normal = normalize(mix(N, face, crease.mul(0.8).add(0.04).mul(nearness(900, 6000).mul(0.65).add(0.35))));
    const bump = mix(s.bump.mul(mix(1.1, 0.4, smoothstep(0.5, 0.75, mask.a))).add(f.bump) /* a fresh break is smooth, old crust is not */, heaps.bump.mul(0.5).add(rocks.bump.mul(far.mul(0.8))).add(grit.bump.mul(nearness(60, 300)).mul(0.6)), debris);
    const material = finish(new MeshSSSNodeMaterial({ name: 'af-glacial-ice', ior: k.ior }), {
      color: mix(wet.color, snow.color, cover), roughness: mix(wet.roughness, snow.roughness, cover),
      normal: mix(normal, N, cover), bump: mix(bump, snow.bump, cover), ao: pow(mask.g, 0.8).mul(mix(s.orm.r, float(1), cover)),
    });
    return scatter(material, s.spec, absorbed.mul(luminance(pale)), cover.max(debris).oneMinus());
  })();

  return new Map([
    ['af-rock', createRock('af-rock')], ...(snowField ? [[PLACED_ROCK, createRock(PLACED_ROCK, true)]] : []), ['af-snow', snow],
    ['af-sea-ice', ice('af-sea-ice')], ['af-glacial-ice', glacier],
    ...(structures ? [[STRUCTURE_MATERIAL, createStructureMaterial(structures, { mask, noise, weights, fieldMetres: FIELD_METRES.slice(0, 3), snowSurface, snowCover, finish })], [SIMPLE_STRUCTURE, createSimpleStructureMaterial(structures, { shadowPosition })]] : []),
  ]);
}
