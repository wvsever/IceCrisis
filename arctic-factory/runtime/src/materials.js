// The four contract materials as TSL node materials. World-space projection keeps texel density constant
// on cliffs and across tiles, LODs and instances, so nothing here depends on UV layout.
import {
  DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshSSSNodeMaterial, MeshStandardNodeMaterial,
  NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture,
} from 'three/webgpu';
import {
  abs, attribute, cameraPosition, cameraViewMatrix, dot, exp, float, floor, fract, mix, normalWorldGeometry, normalize,
  positionWorld, pow, saturate, smoothstep, texture, vec2, vec3,
} from 'three/tsl';

export const MATERIAL_NAMES = ['af-rock', 'af-snow', 'af-sea-ice', 'af-glacial-ice'];
// Optional scalars in materials.json and the values used when they are absent. Meanings: scalarDocs there.
export const SCALAR_DEFAULTS = {
  normalStrength: 1, ior: 1.5, wetAlbedoScale: 0.6, wetRoughness: 0.25,
  absorptionPerMetre: [0.142, 0.052, 0.0026], subsurfaceStrength: 0, subsurfaceTint: [0, 0, 0], transmission: 0,
  sparkle: { cellsPerMetre: 220, density: 0.02, facetRoughness: 0.08, fadeStartMetres: 6, fadeEndMetres: 30, intensity: 0 },
};
const DETILE_DEFAULTS = { blendMetres: 9, blendWidth: 0.25, offset: [0.37, 0.61], rotationDegrees: 7, scale: 0.73 };
// Light meanders between bubbles, so its path is longer than the thickness. Path at mask A = 1; artistic estimate.
const ICE_PATH_METRES = 9;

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

/** Decodes verified PNG bytes. Row flipping happens at decode, so both backends sample the same way. */
export async function createTexture(bytes, srgb, name, anisotropy = 1) {
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }),
    { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new Texture(image);
  t.name = name; t.flipY = false;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return t;
}

const viewDistance = positionWorld.sub(cameraPosition).length();
// Larger with distance: matches the growing footprint of a shadow texel and removes acne on far slopes.
const shadowPosition = positionWorld.add(normalWorldGeometry.mul(viewDistance.mul(0.0022).add(0.03)));

const unpack = t => t.xy.mul(2).sub(1);
const luminance = c => dot(c, vec3(0.2126, 0.7152, 0.0722));
const toView = n => normalize(cameraViewMatrix.transformDirection(normalize(n)));

/**
 * Creates the material set.
 * specs: Map from normalizeMaterials; textures: Map name -> { baseColor, normal, orm }; noise: shared macro noise.
 * Geometry must carry `_afmask` (R snow, G ambient occlusion, B wetness, A ice thickness).
 */
export function createMaterials(specs, textures, noise) {
  const mask = attribute('_afmask', 'vec4');
  const N = normalWorldGeometry;
  const weights = (() => { const a = pow(abs(N), vec3(5)); return a.div(a.x.add(a.y).add(a.z)).toVar(); })();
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

  // Snow is laid from above, so it needs one projection only.
  const snowSurface = () => {
    const s = surface('af-snow', [PLANES[1]]), k = s.spec.scalars.sparkle;
    // Sparse crystal facets: a few cells turn glossy and tilt, so the sun lobe and its shadow light them.
    const cell = floor(positionWorld.mul(k.cellsPerMetre));
    const p = fract(cell.mul(vec3(0.1031, 0.11369, 0.13787))).toVar();
    const q = p.add(dot(p, p.yzx.add(19.19))).toVar(), r = fract(vec3(q.x.add(q.y).mul(q.z), q.x.add(q.z).mul(q.y), q.y.add(q.z).mul(q.x))).toVar();
    const glint = r.x.lessThan(k.density * Math.min(1, k.intensity / 6)).select(1, 0).mul(smoothstep(k.fadeEndMetres, k.fadeStartMetres, viewDistance)).toVar();
    return {
      color: s.color, orm: s.orm, spec: s.spec,
      roughness: mix(s.roughness.max(0.45), float(0.2 + k.facetRoughness), glint.mul(0.85)),
      bump: s.bump.add(vec3(r.y.sub(0.5), 0, r.z.sub(0.5)).mul(glint).mul(1.3)),
    };
  };
  // Coverage from the producer's mask, broken up at the scale of ledges and held off steep faces.
  const snowCover = (breakup = 0.95) => {
    const ragged = macro(131, 'r').mul(0.4).add(macro(37, 'b').mul(0.4)).add(macro(520, 'a').mul(0.2)).sub(0.5).toVar();
    const amount = mask.r.add(ragged.mul(breakup));
    return smoothstep(0.42, 0.58, amount).mul(smoothstep(0.26, 0.46, N.y.add(ragged.mul(0.5)))).mul(mask.b.mul(1.4).oneMinus().saturate()).toVar();
  };

  const wetten = (s, color = s.color) => {
    const wet = saturate(mask.b), k = s.spec.scalars;
    return { color: color.mul(mix(float(1), float(k.wetAlbedoScale), wet)), roughness: mix(s.roughness, float(k.wetRoughness), wet) };
  };
  const finish = (material, { color, roughness, bump, ao }) => {
    material.colorNode = color;
    material.roughnessNode = roughness.clamp(0.06, 1);
    material.metalnessNode = float(0);
    material.normalNode = toView(N.add(bump));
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

  const rock = (() => {
    const s = surface('af-rock', PLANES);
    // Bedding on the scale of cliffs: broad, tilted, warped layers with uneven thickness.
    const bed = positionWorld.y.add(positionWorld.x.mul(0.11)).add(macro(2500, 'a').mul(190)).div(900).toVar();
    const strata = texture(noise, vec2(bed, positionWorld.z.div(21000))).b.mul(0.6).add(texture(noise, vec2(bed.mul(3.7), 0.31)).r.mul(0.4)).sub(0.5);
    const layered = s.color.mul(strata.mul(0.7).add(1)).mul(mix(vec3(1.05, 0.99, 0.93), vec3(0.95, 1.0, 1.06), smoothstep(0.35, 0.65, macro(3300, 'g'))));
    const wet = wetten(s, layered), snow = snowSurface(), cover = snowCover();
    return finish(new MeshStandardNodeMaterial({ name: 'af-rock' }), {
      color: mix(wet.color, snow.color, cover), roughness: mix(wet.roughness, snow.roughness, cover),
      bump: mix(s.bump, snow.bump, cover), ao: mask.g.mul(mix(s.orm.r, float(1), cover)),
    });
  })();

  const snow = (() => {
    const s = snowSurface();
    return scatter(finish(new MeshSSSNodeMaterial({ name: 'af-snow', ior: 1.31 }), { ...wetten(s), bump: s.bump, ao: mask.g.mul(s.orm.r) }),
      s.spec, s.color, float(0.6));
  })();

  /** Beer-Lambert tint along a thickness-dependent path, plus transmission through thin or back-lit parts. */
  const ice = (name, breakup, whiten) => {
    const s = surface(name, PLANES);
    const path = mask.a.mul(ICE_PATH_METRES).mul(macro(120, 'g').add(0.5));
    // Weathered faces scatter at the surface and stay whiter; fresh fractures and undersides show colour.
    const weather = smoothstep(0.35, 0.7, macro(170, 'b').add(N.y.mul(0.25))).mul(whiten);
    const absorbed = exp(vec3(...s.spec.scalars.absorptionPerMetre).mul(path).mul(weather.oneMinus()).negate()).toVar();
    const wet = wetten(s, s.color.mul(absorbed)), snow = snowSurface(), cover = snowCover(breakup);
    const material = finish(new MeshSSSNodeMaterial({ name, ior: s.spec.scalars.ior }), {
      color: mix(wet.color, snow.color, cover), roughness: mix(wet.roughness, snow.roughness, cover),
      bump: mix(s.bump, snow.bump, cover), ao: mask.g.mul(mix(s.orm.r, float(1), cover)),
    });
    return scatter(material, s.spec, absorbed.mul(luminance(s.color)), cover.oneMinus());
  };

  return new Map([
    ['af-rock', rock], ['af-snow', snow],
    ['af-sea-ice', ice('af-sea-ice', 0.35, 0.35)], ['af-glacial-ice', ice('af-glacial-ice', 0.4, 0.6)],
  ]);
}
