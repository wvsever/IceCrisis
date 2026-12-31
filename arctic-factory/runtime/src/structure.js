// The `af-structure` material: one material for everything built, so a house or a ship is a single draw.
// Vertex attributes choose the surface and its paint. `_afmask`: R settled snow, G ambient occlusion, B wetness,
// A index of the surface. `_aftint`: RGB paint colour (sRGB), A wear, or for glass the light from inside.
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Vector4 } from 'three/webgpu';
import { attribute, cameraPosition, cross, float, floor, fract, log2, mix, normalWorldGeometry, normalize, pow, positionWorld, sRGBTransferEOTF, select, sin, smoothstep, specularColorBlended, step, texture, uniform, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl';
import { createNoiseTexture } from './noise.js';

export const STRUCTURE_MATERIAL = 'af-structure';
/** Same order as producer/af_producer/structures/surfaces.py. Append only. `false`: drawn without a texture set. */
export const SURFACES = [['painted-boards', true], ['timber', true], ['painted-steel', true], ['corrugated', true], ['concrete', true],
  ['roofing', true], ['masonry', true], ['metal', true], ['moulded', true], ['glass', false], ['snow', false], ['ice', false]];
const INDEX = Object.fromEntries(SURFACES.map(([name], i) => [name, i]));
const MAPS = ['baseColor', 'normal', 'orm', 'paint'];
/**
 * How each surface looks when painted and how its pieces differ.
 * pieces: boards, plates or sheets per tile along U and V, as piecesPerTile in the surface table; jitter: brightness spread between them.
 * paint: roughness of fresh paint, 0 for surfaces whose tint multiplies the material itself; show: how much of the grain below shows in the paint.
 */
const LOOK = {
  'painted-boards': { pieces: [0, 28], jitter: 0.16, paint: 0.58, show: 0.55 }, timber: { pieces: [0, 26], jitter: 0.22 },
  'painted-steel': { pieces: [2, 3], jitter: 0.07, paint: 0.42, show: 0.06 }, corrugated: { pieces: [4, 2], jitter: 0.10, paint: 0.46, show: 0.15 },
  concrete: { pieces: [2, 3], jitter: 0.10 }, roofing: { pieces: [0, 4], jitter: 0.14 }, masonry: {}, metal: {}, moulded: {}, glass: {}, snow: {}, ice: {},
};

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

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/**
 * Packs four maps per surface into two texture arrays: colour + paint cover, and slopes + roughness + occlusion.
 * `grime` is one small noise map for streaks. relief.userData.surfaces holds each surface's mean luminance and variance of slope.
 */
export async function createSurfaceTextures(surfaces, read, anisotropy = 1) {
  const size = surfaces[0].resolution, layer = size * size * 4;
  const colour = new Uint8Array(layer * surfaces.length), relief = new Uint8Array(layer * surfaces.length);
  const measured = await Promise.all(surfaces.map(async ({ name, maps }, i) => {
    const [base, normal, orm, paint] = await Promise.all(MAPS.map(key => pixels(read(maps[key]), size, `${name}/${key}`)));
    let luminance = 0, variance = 0;
    for (let p = 0, o = layer * i; p < layer; p += 4, o += 4) {
      colour[o] = base[p]; colour[o + 1] = base[p + 1]; colour[o + 2] = base[p + 2]; colour[o + 3] = paint[p];
      relief[o] = normal[p]; relief[o + 1] = normal[p + 1]; relief[o + 2] = orm[p + 1]; relief[o + 3] = orm[p];
      const x = normal[p] / 127.5 - 1, y = normal[p + 1] / 127.5 - 1;
      luminance += LINEAR[base[p]] * 0.2126 + LINEAR[base[p + 1]] * 0.7152 + LINEAR[base[p + 2]] * 0.0722; variance += x * x + y * y;
    }
    return { name, luminance: luminance / (size * size), variance: variance / (2 * size * size) };
  }));
  const arrays = Object.fromEntries([['colour', colour, SRGBColorSpace], ['relief', relief, NoColorSpace]].map(([name, data, space]) => {
    const t = new DataArrayTexture(data, size, size, surfaces.length);
    t.name = `structures/${name}`; t.colorSpace = space; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = anisotropy;
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return [name, t];
  }));
  arrays.relief.userData.surfaces = measured;
  const grime = createNoiseTexture(256, 29); grime.name = 'structures/grime';
  return { ...arrays, grime };
}

/** Double glazing mirrors at four faces, so its share of reflected sky is three times that of one dielectric surface. */
class StructureMaterial extends MeshStandardNodeMaterial {
  setupSpecular(...given) { super.setupSpecular(...given); specularColorBlended.assign(mix(specularColorBlended, vec3(0.15), this.glazed)); }
}

/** `shared` comes from createMaterials(): its masks, macro noise, snow and finishing, so structures match the landscape. */
export function createStructureMaterial({ colour, relief, grime }, { mask, macro, snowSurface, snowCover, finish }) {
  const exposure = uniform(0), size = colour.image.width, measured = new Map(relief.userData.surfaces.map(s => [s.name, s]));
  const rows = f => uniformArray(SURFACES.map(([name]) => new Vector4(...f(LOOK[name], measured.get(name) ?? { luminance: 1, variance: 0 }))));
  // Whatever is constant over a triangle is worked out per vertex: the surface's row of the table, and the paint in linear light.
  const id = mask.a.mul(255).round(), look = (f => varying(rows(f).element(id.toInt())));
  const piece = look(l => [...(l.pieces ?? [0, 0]), l.jitter ?? 0, l.show ?? 0]).toVar(), stats = look((l, m) => [m.luminance, m.variance, l.paint ?? 0, l.paint ? 1 : 0]).toVar();
  const surface = varying(id).round().toVar(), is = name => step(surface.sub(INDEX[name]).abs(), 0.5);
  const tint = attribute('_aftint', 'vec4'), paint = varying(sRGBTransferEOTF(tint.rgb)).toVar(), wear = varying(tint.a);
  const layer = surface.min(SURFACES.filter(([, t]) => t).length - 1).toInt();
  const at = uv(), N = normalWorldGeometry, P = positionWorld;
  const c = texture(colour, at).depth(layer).toVar(), r = texture(relief, at).depth(layer).toVar();
  const painted = stats.w, glass = is('glass').toVar(), snowy = is('snow').toVar(), icy = is('ice').toVar(), solid = glass.add(snowy).add(icy).oneMinus().saturate().toVar();

  // Tangent frame from screen derivatives, so mirrored and rotated instances need no tangents. T and B point along +U and +V.
  const dp1 = P.dFdx().toVar(), dp2 = P.dFdy().toVar(), d1 = at.dFdx().toVar(), d2 = at.dFdy().toVar();
  const p1 = cross(dp2, N).toVar(), p2 = cross(N, dp1).toVar(), det = dp1.dot(p1).toVar();
  const T0 = p1.mul(d1.x).add(p2.mul(d2.x)), B0 = p1.mul(d1.y).add(p2.mul(d2.y));
  const scale = T0.dot(T0).max(B0.dot(B0)).max(1e-20).inverseSqrt().mul(select(det.lessThan(0), -1, 1)).toVar();
  const T = T0.mul(scale).toVar(), B = B0.mul(scale).toVar();
  // 0 where texels are as large as pixels, 1 where a pixel covers 64 by 64 of them.
  const spread = log2(d1.dot(d1).mul(d2.dot(d2)).mul(size ** 4).max(1)).div(24).saturate().toVar();

  // One noise lookup serves both: streaks down a wall, or the dim room behind a window, which shifts as the viewer moves.
  const view = P.sub(cameraPosition).normalize().toVar(), depth = float(0.5).div(view.dot(N).abs().max(0.25));
  const room = at.add(vec2(view.dot(T), view.dot(B)).mul(depth)).div(7);
  const grimeAt = texture(grime, select(glass.greaterThan(0.5), room, vec2(P.x.add(P.z.mul(0.62)).div(9), P.y.div(70)))).toVar();
  const wall = N.y.abs().oneMinus().mul(3).saturate().toVar(), streak = smoothstep(0.42, 0.75, grimeAt.r).mul(wall).toVar();
  const patchy = macro(36, 'a').toVar(), large = macro(140, 'g').toVar();

  // Each board, plate or sheet has faded in its own way.
  const cell = floor(at.mul(piece.xy).add(1e-3)), chance = fract(sin(cell.dot(vec2(12.9898, 78.233))).mul(43758.5453)).toVar();
  const vary = chance.sub(0.5).mul(piece.z).mul(smoothstep(1, 0.75, spread)).add(patchy.sub(0.5).mul(0.20)).add(large.sub(0.5).mul(0.16)).toVar();

  // Paint. The cover map is ranked: a threshold t bares the share t of the area. The edge is a few texels wide near by; far
  // away every pixel shows that share, so a wall neither changes colour nor turns blotchy with distance.
  const bared = varying(tint.a.mul(tint.a)).mul(patchy.mul(1.5).add(0.25)).saturate().toVar();
  const crisp = mix(45, 1, pow(spread.mul(1.7).saturate(), 0.6)).toVar();
  const over = c.a.sub(bared), covered = mix(bared.oneMinus(), over.mul(45).add(0.5).saturate(), crisp.sub(1).div(44)).toVar();
  const shade = c.rgb.dot(vec3(0.2126, 0.7152, 0.0722)).div(stats.x).toVar();
  const chalk = smoothstep(0.35, 0.8, patchy.mul(0.5).add(large.mul(0.5))).mul(0.16);
  const coat = mix(paint, paint.dot(vec3(0.3, 0.6, 0.1)).mul(0.8).add(0.12).mul(vec3(1, 0.99, 0.96)), chalk).mul(mix(float(1), shade, piece.w)).toVar();
  // Rust or damp creeps under the coat next to a bare spot, and the broken edge itself is dark.
  const creep = over.mul(8).oneMinus().saturate().mul(covered).mul(smoothstep(0, 0.03, bared)).toVar();
  const rim = covered.mul(covered.oneMinus()).mul(crisp.sub(1).div(44)).toVar();
  const layered = mix(c.rgb, mix(coat, c.rgb, creep.mul(0.5)), covered).mul(rim.mul(0.9).oneMinus());
  const built = mix(c.rgb.mul(paint), layered, painted).mul(vec3(1.06, 1, 0.9).mul(vary).add(1)).toVar();

  // Dirt keeps to sheltered corners and joints, and runs down walls.
  const sheltered = mask.g.oneMinus().mul(0.75).add(r.w.oneMinus().mul(0.35)).mul(grimeAt.g.mul(0.9).add(0.45)).toVar();
  const dirt = sheltered.add(streak.mul(0.24)).saturate().toVar();
  const dirty = built.mul(mix(vec3(1), vec3(0.42, 0.385, 0.34), dirt));
  // Waterline: mask B falls from 1 in the water to 0 a metre above it. Growth and slime below, rust and dried salt above.
  const tide = mask.b.add(grimeAt.b.sub(0.5).mul(0.5).mul(smoothstep(0, 0.1, mask.b))).toVar(), steel = is('painted-steel');
  const rusty = smoothstep(0.02, 0.35, tide).mul(smoothstep(0.95, 0.5, tide)).mul(smoothstep(0.35, 0.75, grimeAt.r.mul(0.6).add(c.a.oneMinus().mul(0.5)))).mul(steel);
  const salt = smoothstep(0.02, 0.16, tide).mul(smoothstep(0.5, 0.2, tide)).mul(smoothstep(0.35, 0.75, c.a.mul(0.6).add(grimeAt.r.mul(0.4)))).mul(0.22);
  const slime = smoothstep(0.7, 1, tide).mul(0.65);
  const weathered = mix(mix(mix(dirty, vec3(0.17, 0.075, 0.035), rusty.mul(0.75)), vec3(0.62, 0.63, 0.62), salt), vec3(0.035, 0.042, 0.028), slime);

  // Windows: a dark room behind panes that are never quite flat. The panes lean a little, because the environment map has only dark
  // ground just below the horizon, where a real window mirrors far snow, sea and sky. Lamps are warm unless the tint is a signal colour.
  const lit = varying(select(tint.r.max(tint.g).max(tint.b).sub(tint.r.min(tint.g).min(tint.b)).greaterThan(0.45), sRGBTransferEOTF(tint.rgb), vec3(1, 0.62, 0.30)));
  const inside = grimeAt.r.mul(1.1).add(0.35).toVar(), pane = vec3(macro(36, 'r'), macro(36, 'b'), macro(140, 'r')).sub(0.5).mul(0.05).add(vec3(0, 0.07, 0));

  // Relief. What the mipmaps average away comes back as roughness.
  const s = r.xy.mul(2).sub(1).toVar(), slope = s.mul(s.dot(s).oneMinus().max(0.2).inverseSqrt()).mul(solid);
  const lift = covered.mul(painted).mul(0.0006).toVar();
  const flake = p1.mul(lift.dFdx()).add(p2.mul(lift.dFdy())).div(det.abs().max(1e-12).mul(select(det.lessThan(0), -1, 1))).negate().mul(spread.mul(4).oneMinus().saturate());
  const bump = T.mul(slope.x).sub(B.mul(slope.y)).add(flake.clamp(-0.5, 0.5)).add(pane.mul(glass)).toVar();
  const gloss = mix(r.z, stats.z.add(r.z.sub(0.8).mul(0.5)).add(chalk), painted.mul(covered)).add(dirt.mul(0.2)).toVar();
  const filtered = pow(pow(gloss, 4).add(stats.y.mul(2).mul(spread.mul(1.6).saturate())).min(1), 0.25);

  // The snow relief is projected from above, so on a steep roof it would stretch into streaks; it fades out there.
  const snow = snowSurface(), lie = smoothstep(0.6, 0.95, N.y).toVar(), lifted = normalize(N.add(bump)).y.sub(N.y);
  const cover = snowCover(0.5, { edge: r.w.sub(0.9).mul(-0.5).mul(solid), relief: lifted.mul(0.5) }).max(snowy).toVar();
  const wet = mask.b.mul(glass.oneMinus());
  const rough = mix(mix(mix(filtered, float(0.07), glass), wear.mul(0.35).add(0.10), icy), snow.roughness, cover);
  const material = finish(new StructureMaterial({ name: STRUCTURE_MATERIAL }), {
    color: mix(mix(mix(weathered, paint.mul(inside), glass), paint.mul(wear.mul(0.55).add(0.35)), icy).mul(mix(float(1), float(0.6), wet)), snow.color, cover),
    roughness: mix(rough, float(0.25), wet), bump: mix(bump, snow.bump.mul(lie), cover), ao: mask.g.mul(mix(r.w, float(1), cover.max(glass))), normal: normalize(N),
  });
  material.metalnessNode = is('metal').mul(cover.oneMinus()).mul(dirt.mul(0.6).oneMinus()).mul(0.8);
  material.glazed = glass.mul(cover.oneMinus());
  // Lamp light behind a window, in cd/m2 before exposure.
  material.emissiveNode = lit.mul(wear).mul(inside).mul(glass).mul(420).mul(exposure);
  material.userData.exposure = exposure;
  return material;
}
