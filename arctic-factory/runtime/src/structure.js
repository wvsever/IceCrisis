import { packSurfaceLayers, distantStainlessRoughness, distantSurfaceRoughness, SPECULAR_FOOTPRINT_LOG2_SQUARED } from './surface-packing.js';
// The `af-structure` material: one material for everything built, so a house or a ship is a single draw.
// Vertex attributes choose the surface and its paint. `_afmask`: R settled snow, G ambient occlusion, B wetness,
// A index of the surface. `_aftint`: RGB paint colour (sRGB), A wear, or for glass the light from inside.
// Upright faces hold no snow, so there R is the distance below the edge that water runs from and B the height above
// ground or sea; for glass they are the width and height of the window. The lowest bit of B is 1 on land. See Kit.mesh.
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, Vector4 } from 'three/webgpu';
import { Fn, If, attribute, cameraPosition, cross, exp, float, floor, fract, log2, max, min, mix, normalWorldGeometry, normalize, pow, positionWorld, property, sRGBTransferEOTF, select, sin, smoothstep, specularColorBlended, step, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { createNoiseTexture } from './noise.js';
import { clearPaneWeight, glazingTransmission, paneOpticalWeight, paneDistortionScale, GLASS_BACKING_FLOOR, GLASS_BACKING_NEUTRAL_SHARE, GLASS_LEAF_TILT, GLASS_PANE_BULGE, GLASS_MACRO_TILT, roomWallShade, roomRayProjection, distantRoomMean, frostBandWidth, edgeFrostCoverage, condensationCoverage, ROUND_PANE_CELL, roundPaneDistance, parallelPaneDisplacementFactor } from './glazing-optics.js';

export const STRUCTURE_MATERIAL = 'af-structure', SIMPLE_STRUCTURE = 'af-structure/simple';
/** Same order as producer/af_producer/structures/surfaces.py. Append only. `false`: drawn without a texture set. */
export const SURFACES = [['painted-boards', true], ['timber', true], ['painted-steel', true], ['corrugated', true], ['concrete', true],
  ['roofing', true], ['masonry', true], ['metal', true], ['moulded', true], ['glass', false], ['snow', false], ['ice', false],
  ['brick', true], ['solar', true], ['foliage', true], ['asphalt', true], ['facade-coating', true], ['coated-aluminium', true], ['brushed-stainless', true], ['concrete-paving', true], ['road-paint', true]];
/** Surfaces without a set lie in the middle of the table; the layers of the textures go on behind them. */
const PLAIN = SURFACES.filter(([, textured]) => !textured).length, BEHIND = SURFACES.findLastIndex(([, textured]) => !textured);
const INDEX = Object.fromEntries(SURFACES.map(([name], i) => [name, i]));
const UPRIGHT = 0.45, REACH = 8, PANE = 4;                       // as in kit.py
/** Directions in the world: where the sun of a year has faded paint, and where the winter wind comes from. */
const SOUTH = vec3(0.34, 0.25, 0.91), WIND = vec3(-0.62, 0.35, 0.70);
const MAPS = ['baseColor', 'normal', 'orm', 'paint'];
/**
 * How each surface looks when painted and how its pieces differ.
 * pieces: boards, plates or sheets per tile along U and V, as piecesPerTile in the surface table; jitter: brightness spread between them.
 * paint: roughness of fresh paint, 0 for surfaces whose tint multiplies the material itself; show: how much of the grain below shows in the paint.
 */
const LOOK = {
  'painted-boards': { pieces: [0, 28], jitter: 0.15, paint: 0.58, show: 0.42 }, timber: { pieces: [0, 26], jitter: 0.22 },
  'painted-steel': { pieces: [2, 3], jitter: 0.09, paint: 0.42, show: 0.06 }, corrugated: { pieces: [4, 2], jitter: 0.10, paint: 0.46, show: 0.15 },
  concrete: { pieces: [2, 3], jitter: 0.10 }, roofing: { pieces: [0, 4], jitter: 0.14 }, masonry: {}, metal: {}, moulded: {}, glass: {}, snow: {}, ice: {}, brick: {}, solar: {}, foliage: {}, asphalt: {}, 'facade-coating': {}, 'coated-aluminium': {}, 'brushed-stainless': {}, 'concrete-paving': {}, 'road-paint': {},
};

/** Validates the surface table: every textured surface once, at its index, all of one resolution. */
export function normalizeSurfaces(json) {
  const list = json.materials, full = SURFACES.filter(([, textured]) => textured);
  // Immutable older packages keep the exact historical prefix and marker.
  const layout = json.surfaceLayout;
  const count = layout === undefined ? 13 : layout === 'facade-coating-v1' ? 14 : layout === 'architectural-metals-v1' ? 16 : layout === 'architectural-paving-v1' ? 17 : layout === 'road-paint-v1' ? 18 : 0;
  if (!count) throw new Error('Unknown surface layout');
  const wanted = full.slice(0, count);
  if (!Array.isArray(list) || list.length !== wanted.length) throw new Error(`Surface table needs ${wanted.length} surfaces`);
  const sorted = [...list].sort((a, b) => a.surfaceIndex - b.surfaceIndex);
  sorted.forEach((s, i) => {
    if (s.name !== wanted[i][0] || s.surfaceIndex !== INDEX[s.name]) throw new Error(`Surface ${s.name} is not at index ${s.surfaceIndex}`);
    if (!(s.resolution > 0) || s.resolution !== sorted[0].resolution) throw new Error(`${s.name}: resolution`);
    for (const key of MAPS) if (!s.maps?.[key]?.path) throw new Error(`${s.name}: missing ${key} map`);
  });
  return sorted.map(s => ({ name: s.name, resolution: s.resolution, maps: Object.fromEntries(MAPS.map(k => [k, s.maps[k].path])) }));
}

/** A picture under its own name: packages hold PNG, or WebP in the small form. */
export const imageBlob = bytes => new Blob([bytes], { type: bytes[0] === 0x52 ? 'image/webp' : 'image/png' }); // R of RIFF

async function pixels(bytes, size, name) {
  const image = await createImageBitmap(imageBlob(bytes), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  try {
    if (image.width !== size || image.height !== size) throw new Error(`${name} is ${image.width}x${image.height}, not ${size}`);
    const context = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, size, size).data;
  } finally { image.close(); }
}

/** Packs full-resolution maps in bounded batches; no texture resampling or channel changes. */
export async function createSurfaceTextures(surfaces, read, anisotropy = 1) {
  const size = surfaces[0].resolution;
  const { colour, relief, measured } = await packSurfaceLayers(surfaces, (path, size, name) => pixels(read(path), size, name));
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

/**
 * `shared` comes from createMaterials(): its masks, macro noise, snow and finishing, so structures match the landscape.
 * `place`: where the dirt lies. Something that sails gives its own place, so that the dirt goes along with it; `weights` are those of the three planes there.
 *
 * A surface is one of four kinds: built, glass, snow or ice. Each works out only what shows on it, behind a branch, and so do paint, rust, the
 * marks of land or sea, and settled snow. All of a triangle is of one kind, so a graphics card really skips the rest. Inside a branch readings
 * of maps are given their gradients.
 */
export function createStructureMaterial({ colour, relief, grime }, { mask, noise, weights, fieldMetres, snowSurface, snowCover, finish, place = positionWorld }) {
  const exposure = uniform(0), condensation = uniform(0), size = colour.image.width, measured = new Map(relief.userData.surfaces.map(s => [s.name, s]));
  const rows = f => uniformArray(SURFACES.map(([name]) => new Vector4(...f(LOOK[name], measured.get(name) ?? { luminance: 1, variance: 0 }))));
  // Whatever is constant over a triangle is worked out per vertex: the surface's row of the table, and the paint in linear light.
  const id = mask.a.mul(255).round(), look = (f => varying(rows(f).element(id.toInt())));
  const pieceRow = look(l => [...(l.pieces ?? [0, 0]), l.jitter ?? 0, l.show ?? 0]), statsRow = look((l, m) => [m.luminance, m.variance, l.paint ?? 0, l.paint ? 1 : 0]), surfaceOf = varying(id);
  const tint = attribute('_aftint', 'vec4'), paintOf = varying(sRGBTransferEOTF(tint.rgb)), wears = varying(vec2(tint.a, tint.a.mul(tint.a))); // Together, as a graphics card takes no more than 16 of these.
  // Causes of weathering, decoded where they are exact: x metres above ground or sea, y metres below a dripping edge, z 1 on land.
  // For glass x and y are the width and height of the window.
  const code = mask.b.mul(255).round(), upright = attribute('normal', 'vec3').y.lessThan(UPRIGHT), onLand = code.mod(2), level = floor(code.div(2)).div(127);
  const causeOf = varying(select(id.equal(INDEX.glass), vec3(mask.r.mul(PANE), level.mul(PANE), onLand),
    vec3(select(upright, level.oneMinus().sub(0.5).mul(REACH), select(onLand.greaterThan(0.5), 4, level.mul(-0.9).add(1.1))), select(upright, mask.r.oneMinus().mul(REACH), REACH), onLand)));
  // Lamps are warm unless the tint is a signal colour.
  const signal = tint.r.max(tint.g).max(tint.b).sub(tint.r.min(tint.g).min(tint.b)).greaterThan(0.45);
  const lit = varying(vec4(select(signal, sRGBTransferEOTF(tint.rgb), vec3(1, 0.62, 0.30)), select(signal, 1, 0))), flat = varying(select(upright, 0, 1));
  // What the one function below gives the material beside the colour.
  const roughness = property('float', 'afRoughness'), lean = property('vec3', 'afBump'), shelter = property('float', 'afShelter'), metallic = property('float', 'afMetallic'), glazed = property('float', 'afGlazed'), glow = property('vec3', 'afGlow');

  const color = Fn(() => {
    const piece = pieceRow.toVar(), stats = statsRow.toVar(), surface = surfaceOf.round().toVar(), paint = paintOf.toVar(), wear = wears.x.toVar(), cause = causeOf.toVar();
    const is = name => step(surface.sub(INDEX[name]).abs(), 0.5), at = uv(), N = normalWorldGeometry.toVar(), P = positionWorld, painted = stats.w;
    const glass = is('glass').toVar(), snowy = is('snow').toVar(), icy = is('ice').toVar(), solid = glass.add(snowy).add(icy).oneMinus().saturate().toVar();
    const height = mix(float(4), cause.x, solid).toVar(), below = mix(float(REACH), cause.y, solid).toVar(), land = cause.z;
    const albedo = vec3(0).toVar(), rough = float(0.5).toVar(), bump = vec3(0).toVar(), ao = float(1).toVar(), cover = float(0).toVar();
    metallic.assign(0); glazed.assign(0); glow.assign(vec3(0));

    // Tangent frame from screen derivatives, so mirrored and rotated instances need no tangents. T and B point along +U and +V.
    const dp1 = P.dFdx().toVar(), dp2 = P.dFdy().toVar(), d1 = at.dFdx().toVar(), d2 = at.dFdy().toVar();
    const p1 = cross(dp2, N).toVar(), p2 = cross(N, dp1).toVar(), det = dp1.dot(p1).toVar();
    const T0 = p1.mul(d1.x).add(p2.mul(d2.x)), B0 = p1.mul(d1.y).add(p2.mul(d2.y));
    const scale = T0.dot(T0).max(B0.dot(B0)).max(1e-20).inverseSqrt().mul(select(det.lessThan(0), -1, 1)).toVar();
    const T = T0.mul(scale).toVar(), B = B0.mul(scale).toVar(), view = P.sub(cameraPosition).normalize().toVar();
    const footprint = dp1.length().max(dp2.length()).toVar(), bend = N.dFdx().length().max(N.dFdy().length()).div(footprint.max(1e-6)).toVar();

    // Macro noise of the landscape on three planes, but read only on those that matter: a wall needs one. Shares add up to 1.
    const px = place === positionWorld ? dp1 : place.dFdx().toVar(), py = place === positionWorld ? dp2 : place.dFdy().toVar(), some = weights.sub(0.02).max(0).toVar(), share = some.div(some.x.add(some.y).add(some.z)).toVar();
    const FIELDS = fieldMetres.map(metres => [metres, vec4(0).toVar()]), PLANES = [[share.x, v => v.zy, 0], [share.y, v => v.xz, 0.37], [share.z, v => v.xy, 0.71]];
    const read = (from, to) => { if (from < FIELDS.length) for (const [part, plane, offset] of PLANES) If(part.greaterThan(0), () => { for (const [metres, sum] of FIELDS.slice(from, to)) sum.addAssign(texture(noise, plane(place).div(metres).add(offset)).grad(plane(px).div(metres), plane(py).div(metres)).mul(part)); }); };
    const field = (metres, channel) => FIELDS.reduce((x, y) => (Math.abs(Math.log(y[0] / metres)) < Math.abs(Math.log(x[0] / metres)) ? y : x))[1][channel];
    const stain = uv => { const to = uv.toVar(); return texture(grime, to).grad(to.dFdx(), to.dFdy()).toVar(); };

    const pane_ = () => {
      read(0, 1);
      // Windows. UVs are metres from the middle of the window in cells of 16 m, one cell to a window.
      const packedCell = floor(at.div(16)).toVar(), roundPane = step(ROUND_PANE_CELL, packedCell.x).toVar();
      const pane = at.sub(packedCell.mul(16).add(8)).toVar();
      const window_ = packedCell.sub(vec2(roundPane.mul(ROUND_PANE_CELL), 0)).toVar(), dice = k => fract(sin(window_.dot(vec2(127.1, 311.7)).add(k)).mul(43758.5453)).toVar();
      const behind = step(cause.x, PANE - 0.03).toVar(), cloth = smoothstep(0.08, 0.11, min(paint.r, min(paint.g, paint.b))).toVar();
      const optical = paneOpticalWeight(behind, lit.w).toVar();
      // The room is a box as wide as the window and a bit more, seen by following the view through the pane to a wall.
      const ray = vec3(view.dot(T), view.dot(B).negate(), view.dot(N).negate().max(0.08)).add(vec3(1e-5, 1e-5, 0)).toVar();
      const walls = cause.x.mul(0.5).add(dice(1).mul(0.9)).add(0.5).toVar(), deep = dice(2).mul(1.6).add(2.2).toVar(), ceiling = cause.y.mul(0.5).add(0.35).toVar(), ground = cause.y.mul(-0.5).sub(0.8).toVar();
      // Parallel glass faces leave the emergent ray direction unchanged but
      // displace its line. Back-project that line to the front plane of the
      // opaque interior proxy. Preserve the existing room/lamp sentinel paths.
      const unitRay = ray.div(ray.length().max(1e-6)).toVar();
      const shift = unitRay.xy.mul(parallelPaneDisplacementFactor(unitRay.z)).mul(optical);
      const start = vec3(vec2(pane.x, pane.y.negate()).sub(shift), 0).toVar();
      const go = vec3(select(ray.x.greaterThan(0), walls, walls.negate()).sub(start.x).div(ray.x),
        select(ray.y.greaterThan(0), ceiling, ground).sub(start.y).div(ray.y), deep.div(ray.z)).toVar();
      const reached = min(go.x, min(go.y, go.z)).toVar(), hit = start.add(ray.mul(reached)).toVar();
      const onFloor = step(go.y, min(go.x, go.z)).mul(step(ray.y, 0)).toVar(), onBack = step(go.z, min(go.x, go.y)).toVar();
      // A low-contrast surface variation inside the room, and a separate frost mask on the pane.
      const stands = stain(hit.xy.add(vec2(hit.z.mul(0.8), window_.x)).div(4.2)), fine = stain(pane.div(0.34).add(window_.mul(0.37)));

      // Flat architectural glazing uses small, bounded slope variations, independent
      // of pane size. Do not bend the reflection upward to sample brighter sky.
      // Keep the previous treatment for lamps, signals and the no-room sentinel.
      const leaf = dice(3).add(step(0, pane.x).mul(0.41)).fract().toVar();
      const leafTilt = vec2(leaf.sub(0.5), leaf.mul(7).fract().sub(0.5)).mul(paneDistortionScale(optical, 0.05, GLASS_LEAF_TILT));
      const bulge = mix(pane.mul(0.03).mul(behind), pane.div(cause.xy.max(vec2(0.1))).clamp(-0.5, 0.5).mul(GLASS_PANE_BULGE), optical);
      const tilt = leafTilt.add(bulge).toVar();
      bump.assign(T.mul(tilt.x).add(B.mul(tilt.y)).add(vec3(0, 0.07, 0).mul(optical.oneMinus())).add(vec3(field(36, 'r'), 0, field(36, 'b')).sub(vec3(0.5, 0, 0.5)).mul(paneDistortionScale(optical, 0.03, GLASS_MACRO_TILT))));

      // Inside: a hanging lamp lights walls, floor and ceiling, or grey daylight falls in and fades with depth. Cloth hangs in folds.
      const lamp = vec3(dice(4).sub(0.5).mul(walls), ceiling.sub(0.45), deep.mul(0.55)).toVar();
      const reach = hit.sub(lamp).toVar(), along = lamp.sub(start).dot(ray).toVar();
      // Project onto the finite room ray, not an infinite line assumed to be unit length.
      const projected = roomRayProjection(along, ray.dot(ray), reached).toVar();
      const bulb = start.add(ray.mul(mix(along, projected, optical))).sub(lamp).toVar(), halo = exp(bulb.dot(bulb).mul(-90)).mul(3).add(exp(bulb.dot(bulb).mul(-7)).mul(0.35));
      const legacyFurnished = smoothstep(0.40, 0.56, stands.g.add(hit.y.sub(ground).sub(0.9).mul(0.16))).mul(0.55).add(0.45);
      // Noise must not resemble people or furniture. Keep the existing perspective,
      // floor/ceiling intersection and depth falloff; AFR-17 owns actual interior content.
      const furnished = mix(legacyFurnished, roomWallShade(stands.g), optical);
      const matter = mix(mix(vec3(0.95, 0.88, 0.78), vec3(0.80, 0.86, 0.84), dice(5)).mul(furnished), vec3(0.42, 0.33, 0.24), onFloor).mul(mix(float(0.82), float(1), onBack)).toVar();
      const lamplit = matter.mul(float(2.1).div(reach.dot(reach).mul(0.55).add(0.75))).add(halo), daylit = matter.mul(float(1.5).div(hit.z.mul(hit.z).mul(0.35).add(0.6)));
      const folds = sin(pane.x.mul(52).add(sin(pane.x.mul(17)).mul(1.6))).mul(0.16).add(0.84).mul(smoothstep(-0.9, 1.1, pane.y.negate().div(cause.y.max(0.1))).mul(0.3).add(0.75));
      const room = mix(vec3(stands.r.mul(0.5).add(0.85)), mix(mix(daylit, lamplit, smoothstep(0, 0.05, wear)), vec3(folds), cloth), behind).toVar();
      // Frost creeps in from the edges of cold panes, furthest in the lower corners: a thin crust with a crisp feathered rim.
      const rimmed = cause.xy.mul(0.5).sub(pane.abs()).sub(0.05).toVar(), chill = wear.mul(5).oneMinus().saturate().mul(dice(6).mul(0.7).add(0.3)).mul(land).toVar();   // ships heat theirs
      const sill = cause.y.mul(0.5).sub(pane.y).sub(0.05).toVar(), corner = exp(rimmed.x.max(0).add(sill.max(0)).mul(-9)), needles = fine.g.mul(2).sub(1).abs().oneMinus().toVar();
      const creepIn = min(rimmed.x, min(rimmed.y, sill)).sub(chill.mul(corner.mul(0.075).add(0.012)).mul(needles.mul(1.1).add(fine.r.mul(0.7)))).toVar();
      const legacyFrost = smoothstep(0.003, -0.003, creepIn).mul(smoothstep(0, -0.03, creepIn).mul(0.4).add(0.35)).mul(needles.mul(0.5).add(0.5)).mul(step(0.01, chill)).mul(behind);
      // Old packages keep rectangular bounds; tagged planar round panes use a radial boundary.
      // Measure from the packed pane edge without a fixed 5 cm inset. Prefer
      // lower corners, and limit frost reach relative to small pane dimensions.
      const edge = cause.xy.mul(0.5).sub(pane.abs()).max(vec2(0)).toVar();
      const bottom = cause.y.mul(0.5).sub(pane.y).max(0).toVar();
      const shortSide = min(cause.x, cause.y).toVar();
      const half = cause.xy.mul(0.5).max(vec2(0.01));
      const radial = pane.div(half).length().toVar();
      const roundEdge = roundPaneDistance(radial, shortSide);
      const lowerArc = pane.y.div(half.y).clamp(0, 1).pow(2);
      const lowerCorner = mix(exp(edge.x.add(bottom).mul(-9)), lowerArc, roundPane).toVar();
      const band = frostBandWidth(shortSide, lowerCorner, fine.r).toVar();
      const windowFrost = edgeFrostCoverage(mix(min(edge.x, edge.y), roundEdge, roundPane), band, chill, needles);
      const frost = mix(legacyFrost, windowFrost, optical).toVar();

      // The tint describes the backing, not a second layer of dark glass. Preserve
      // curtain and signal materials and the existing no-room sentinel for lamps.
      const clear = clearPaneWeight(behind, cloth, lit.w).toVar();
      const neutral = paint.dot(vec3(0.2126, 0.7152, 0.0722)).max(GLASS_BACKING_FLOOR);
      const backing = mix(paint, vec3(neutral), GLASS_BACKING_NEUTRAL_SHARE);
      const through = glazingTransmission(view.dot(N).abs()).toVar();
      // A blind changes the interior backing, not the dielectric interfaces.
      const attenuation = mix(float(1), through, optical).toVar();
      const interior = mix(paint.mul(room), backing.mul(room), clear).mul(attenuation);
      const haze = condensationCoverage(condensation, optical.mul(land), pane.y.div(cause.y.max(0.01)).add(0.5), fine.r, frost).toVar();
      albedo.assign(mix(mix(interior, vec3(0.74, 0.78, 0.82), frost), vec3(0.62, 0.66, 0.68), haze));
      rough.assign(mix(mix(float(0.07), float(0.65), frost), float(0.42), haze));
      glazed.assign(frost.oneMinus());
      // Lamp light behind a window, in cd/m2 before exposure.
      glow.assign(lit.rgb.mul(wear).mul(room).mul(attenuation).mul(frost.mul(0.6).oneMinus()).mul(haze.mul(0.5).oneMinus()).mul(420).mul(exposure));
    };

    const others = () => {
      read(0, 2);
      // One noise lookup is for streaks down a wall. A second one is the finest break-up of stains, drawn out into runs on steel, or the relief of snow.
      const sheet = is('corrugated').toVar(), roofing = is('roofing').toVar(), steel = is('painted-steel').toVar(), stone = is('concrete').toVar(), boards = is('painted-boards').toVar(), own = at.mul(mix(float(1), float(4), solid)).toVar(); // metres along the surface
      const grimeAt = stain(select(snowy.add(icy).add(roofing).greaterThan(0.5), vec2(own.dot(vec2(0.86, 0.5)), own.dot(vec2(-0.5, 0.86))).div(mix(mix(float(1.31), float(0.29), icy), float(2.3), roofing)), vec2(place.x.add(place.z.mul(0.62)).div(4.3), place.y.div(43))));
      const fine = stain(own.div(mix(mix(vec2(2.3), vec2(1.4, 11), steel), vec2(0.47), snowy.add(icy)).mul(roofing.add(sheet.mul(N.y.max(0))).mul(-0.7).add(1))));

      const built_ = () => {
        // 0 where texels are as large as pixels, 1 where a pixel covers 64 by 64 of them.
        const spread = log2(d1.dot(d1).mul(d2.dot(d2)).mul(size ** 4).max(1)).div(24).saturate().toVar();
        const layer = surface.sub(step(BEHIND + 0.5, surface).mul(PLAIN)).min(SURFACES.length - PLAIN - 1).toInt().toVar();
        // No two pieces alike: sheets and plates are dealt out in random order, and each row of boards starts elsewhere and is
        // stretched a little, so the tile never lines up with itself along a wall. The gradients stay those of the plain UVs.
        const cell = floor(at.mul(piece.xy).add(1e-3)).toVar(), random = k => fract(sin(cell.dot(vec2(12.9898, 78.233)).add(k)).mul(43758.5453));
        const chance = random(0).toVar(), other = random(4.7).toVar(), inRows = step(piece.x, 0.5).mul(step(0.5, piece.y)).toVar();
        const stretch = mix(float(1), chance.mul(0.36).add(0.82), inRows).toVar();
        const dealt = select(inRows.greaterThan(0.5), vec2(at.x.mul(stretch).add(other.mul(7)), at.y), at.add(floor(vec2(chance, other).mul(piece.xy)).div(piece.xy.max(1)))).toVar();
        const gx = d1.mul(vec2(stretch, 1)).toVar(), gy = d2.mul(vec2(stretch, 1)).toVar();
        const tap = map => texture(map, dealt).depth(layer).grad(gx, gy).toVar();
        // Keep the existing area-based fade for paint and weathering. For
        // specular anti-aliasing, use the longest sampled gradient instead:
        // a long, thin footprint can already lose normal-map detail.
        const specularSpread = log2(gx.dot(gx).max(gy.dot(gy)).mul(size ** 2).max(1))
          .div(SPECULAR_FOOTPRINT_LOG2_SQUARED).saturate().toVar();
        const c = tap(colour), r = tap(relief), wall = N.y.abs().oneMinus().mul(3).saturate().toVar();
        const patchy = field(36, 'a').toVar(), large = field(140, 'g').toVar();

        // Who suffers: open walls towards the sun, the lowest boards, and whatever is under a sill or the top edge.
        const sunny = smoothstep(-0.3, 0.9, N.dot(SOUTH)).toVar(), open = smoothstep(0.45, 0.9, mask.g).toVar();
        const splash = smoothstep(0.75, 0, height.add(grimeAt.g.sub(0.5).mul(0.6))).mul(smoothstep(-1.2, -0.1, height).mul(0.6).add(0.4)).mul(land).mul(wall).toVar();
        // Each board, plate or sheet has faded in its own way.
        const coating = is('facade-coating').add(is('coated-aluminium')).add(is('brushed-stainless')).add(is('solar')).toVar(), paving = is('concrete-paving').toVar();
        const vary = chance.sub(0.5).mul(piece.z).mul(smoothstep(1, 0.75, spread)).add(patchy.sub(0.5).mul(0.20)).add(large.sub(0.5).mul(0.16)).mul(mix(float(1), float(0.22), coating)).mul(mix(float(1), float(0.45), paving)).toVar();
        const shade = c.rgb.dot(vec3(0.2126, 0.7152, 0.0722)).div(stats.x).toVar();
        // Roofs that a person could climb: grit and dust grey their covering. A spire sheds both and stays as dark as its slate.
        const pitched = smoothstep(0.57, 0.67, N.y).toVar(), felt = roofing.mul(pitched).toVar(), ribbed = sheet.mul(pitched).toVar();
        const covered = float(0).toVar(), thin = float(0).toVar(), chalk = float(0).toVar(), coloured = vec3(0).toVar();
        If(painted.greaterThan(0.5), () => {
          // Paint. The cover map is ranked: a threshold t bares the share t of the area. The edge is a few texels wide near by; far
          // away every pixel shows that share, so a wall neither changes colour nor turns blotchy with distance.
          const age = mix(float(0.75), sunny.mul(0.75).add(0.25), boards).add(splash).add(exp(height.max(0).negate()).mul(land.oneMinus()).mul(steel).mul(wall).mul(1.8)).add(exp(below.mul(-2.5)).mul(steel.add(sheet).mul(0.6).add(0.9))).mul(open.mul(0.75).add(0.25)).toVar();
          const bared = wears.y.mul(smoothstep(0.3, 0.75, patchy).mul(0.85).add(0.15)).mul(age).mul(steel.mul(0.5).add(1)).saturate().toVar();
          const crisp = mix(45, 1, pow(spread.mul(1.7).saturate(), 0.6)).toVar(), sharp = crisp.sub(1).div(44).toVar(), over = c.a.sub(bared).toVar();
          covered.assign(mix(bared.oneMinus(), over.mul(45).add(0.5).saturate(), sharp));
          // Round every bare spot, and long before there is one, paint wears thin: the wood shows through it, but it is still paint.
          const worn = bared.mul(2.2).add(wear.mul(age).mul(0.22)).clamp(0.001, 1).toVar();
          thin.assign(mix(worn.mul(0.5), smoothstep(worn, 0, over), sharp).mul(boards));
          chalk.assign(smoothstep(0.3, 0.75, patchy.mul(0.5).add(large.mul(0.5))).mul(mix(float(0.18), sunny.mul(0.24).add(0.04), boards)).mul(open));
          const coat = mix(paint, paint.dot(vec3(0.3, 0.6, 0.1)).mul(0.8).add(0.12).mul(vec3(1, 0.99, 0.96)), chalk).mul(mix(float(1), shade, piece.w.add(thin.mul(0.6)))).toVar();
          // Rust or damp creeps under the coat next to a bare spot, and the broken edge itself is dark.
          const creep = over.mul(8).oneMinus().saturate().mul(covered).mul(smoothstep(0, 0.03, bared)).toVar();
          const rim = covered.mul(covered.oneMinus()).mul(sharp).toVar();
          const layered = mix(c.rgb, mix(coat, c.rgb, creep.mul(0.5).max(thin.mul(0.42))), covered).mul(rim.mul(0.9).oneMinus()).toVar();
          coloured.assign(mix(layered, layered.dot(vec3(0.3, 0.6, 0.1)).mul(vec3(1.06, 1, 0.97)), ribbed.mul(0.55)));
        }).Else(() => { coloured.assign(c.rgb.mul(mix(paint, vec3(0.14, 0.137, 0.13), felt.mul(0.5)))); });

        // Relief. What the mipmaps average away comes back as roughness.
        const s = r.xy.mul(2).sub(1).toVar(), slope = s.mul(s.dot(s).oneMinus().max(0.2).inverseSqrt()).toVar(), lift = covered.mul(0.0006).toVar();
        const flake = p1.mul(lift.dFdx()).add(p2.mul(lift.dFdy())).div(det.abs().max(1e-12).mul(select(det.lessThan(0), -1, 1))).negate().mul(spread.mul(4).oneMinus().saturate());
        bump.assign(T.mul(slope.x).sub(B.mul(slope.y)).add(flake.clamp(-0.5, 0.5)));

        // What the wind has pasted on the foot of walls: a band only. Where the ground falls away, bare damp wall shows below it.
        If(land.mul(wall).mul(stone.add(is('masonry'))).greaterThan(0), () => {
          cover.assign(smoothstep(footprint.add(0.012), footprint.negate().sub(0.012), height.add(patchy.sub(0.45).mul(0.5)).add(fine.r.add(grimeAt.b).sub(1).mul(0.36)).add(fine.a.sub(0.5).mul(0.2)).add(r.w.sub(0.9).mul(0.2)).sub(0.03)).mul(smoothstep(-0.32, -0.12, height.add(fine.g.sub(0.5).mul(0.3))))
            .mul(land).mul(wall).mul(stone.add(is('masonry'))));
        });
        settle(r.w.sub(0.9).mul(-0.5)); ao.assign(r.w);

        If(cover.lessThan(1), () => {
          const built = coloured.mul(vec3(1.06, 1, 0.9).mul(vary).add(1)).toVar(), streak = smoothstep(0.42, 0.75, grimeAt.r).mul(wall).toVar();
          const runs = exp(below.negate().div(grimeAt.g.mul(2).add(0.25).mul(stone.add(1)))).mul(wall).toVar();   // water that came over the edge, in fingers of uneven length
          // Dirt keeps to sheltered corners and joints, and runs down walls from their edges.
          const sheltered = mask.g.oneMinus().mul(0.75).add(r.w.oneMinus().mul(0.35)).mul(grimeAt.g.mul(0.9).add(0.45)).toVar();
          const finger = smoothstep(0.38, 0.66, grimeAt.b.mul(0.7).add(fine.r.mul(0.3))).toVar();
          const dirt = sheltered.add(streak.mul(0.18)).add(runs.mul(finger).mul(mix(float(0.22), float(1), stone))).add(splash.mul(0.42)).saturate().mul(mix(float(1), float(0.35), coating)).mul(mix(float(1), float(0.6), paving)).toVar();
          const now = built.mul(mix(vec3(1), vec3(0.42, 0.385, 0.34), dirt)).toVar(), rust = float(0).toVar(), bloom = float(0).toVar(), slime = float(0).toVar(), damp = float(0).toVar();
          If(steel.add(sheet).add(stone).mul(wall).greaterThan(0), () => {
            // Rust weeps from edges and fittings of steel, and from the iron in concrete: an orange film that thins out downwards.
            const weep = exp(below.negate().div(grimeAt.a.mul(1.5).add(0.12))).mul(smoothstep(0.57, 0.70, grimeAt.a.mul(0.8).add(fine.g.mul(0.2)))).mul(wall);
            rust.assign(weep.mul(steel.add(sheet).mul(wear.mul(1.4).add(0.12)).add(stone.mul(0.35))).saturate());
            now.assign(mix(now, mix(vec3(0.36, 0.15, 0.05), vec3(0.15, 0.06, 0.03), rust.mul(fine.b.add(0.4)).saturate()).mul(now.dot(vec3(0.3, 0.6, 0.1)).mul(0.9).add(0.45)), rust.mul(0.8)));
          });
          If(land.greaterThan(0.5), () => {
            // On land the foot of a wall is damp from drifts and thaw. Algae like the side that the sun does not dry.
            damp.assign(smoothstep(0.38, 0.05, height.add(patchy.sub(0.5).mul(0.3)).add(fine.r.sub(0.5).mul(0.12))).mul(wall));
            const green = splash.max(sheltered.mul(0.5)).mul(sunny.oneMinus()).mul(steel.add(is('metal')).add(is('brushed-stainless')).oneMinus().saturate()).mul(smoothstep(0.35, 0.6, fine.g.mul(0.5).add(patchy.mul(0.5)))).mul(0.45).mul(mix(float(1), float(0.20), coating));
            now.assign(mix(now.mul(damp.mul(-0.28).add(1)), vec3(0.085, 0.10, 0.055), green));
            bloom.assign(stone.mul(smoothstep(0.62, 0.8, fine.a.mul(0.5).add(grimeAt.r.mul(0.5)))).mul(0.14));
            now.assign(mix(now, vec3(0.66, 0.67, 0.66), bloom));
          }).Else(() => {
            // At sea growth ends in a hard line where the water stands at high tide, or just above the boot top of a floating hull. Above it
            // salt dries to a pale bloom that thins out upwards and that spray has washed into runs.
            const fixed = stone.add(is('timber')).add(is('masonry')).toVar();
            const above = height.sub(mix(float(0.16), float(0.62), fixed)).add(grimeAt.b.sub(0.5).mul(fixed.mul(0.12).add(0.10))).add(fine.r.sub(0.5).mul(0.08)).toVar();
            slime.assign(smoothstep(0.015, -0.015, above).mul(mix(float(0.75), float(0.93), fixed)));
            const tideRust = smoothstep(0.75, 0.05, above).mul(slime.oneMinus()).mul(smoothstep(0.37, 0.48, grimeAt.a.mul(0.35).add(fine.g.mul(0.3)).add(c.a.oneMinus().mul(0.35)))).mul(steel).mul(wear.mul(1.4).add(0.35)).saturate();
            bloom.assign(exp(above.max(0).mul(mix(float(-1.1), float(-2.2), fixed))).mul(slime.oneMinus()).mul(wall).mul(smoothstep(0.25, 0.7, grimeAt.r.mul(0.4).add(fine.a.mul(0.6)))).mul(is('moulded').mul(-0.32).sub(steel.mul(0.1)).sub(boards.mul(0.2)).add(0.42))   // rubber stays black
              .add(stone.mul(smoothstep(0.62, 0.8, fine.a.mul(0.5).add(grimeAt.r.mul(0.5)))).mul(0.14)));
            const growth = mix(vec3(0.020, 0.028, 0.015), vec3(0.055, 0.052, 0.030), smoothstep(-0.15, 0.02, above).mul(fine.b)).mul(shade.mul(0.5).add(0.5));
            now.assign(mix(mix(mix(now, vec3(0.19, 0.08, 0.035), tideRust.mul(0.7)), vec3(0.66, 0.67, 0.66), bloom), growth, slime));
          });

          const gloss = mix(r.z, stats.z.add(r.z.sub(0.8).mul(0.5)).add(chalk).add(thin.mul(0.2)).add(grimeAt.g.sub(0.5).mul(0.22)), covered).add(dirt.mul(0.2)).add(rust.mul(0.3)).add(bloom.mul(0.3)).toVar();
          // Black moulded things are rubber, not gel coat.
          const rubber = is('moulded').mul(smoothstep(0.045, 0.015, max(paint.r, max(paint.g, paint.b))));
          const filtered = pow(pow(mix(gloss, float(0.92), rubber), 4).add(stats.y.mul(2).mul(specularSpread)).min(1), 0.25);

          // Rime: a dusting on the upper and windward side of thin things that stand in the open. Curvature tells how thin they are.
          // Felt keeps a broken dusting of snow in its grit, more of it beside the lying snow, where the sky is less open; on sheet it
          // fills the valleys between the ridges. Neither ever hides the covering.
          const rime = smoothstep(9, 24, bend).mul(smoothstep(1.1, 0.35, bend.mul(footprint))).mul(smoothstep(0.35, 1.05, N.y.mul(0.5).add(N.dot(WIND).mul(0.45)).add(fine.r.mul(0.55)))).mul(open).mul(slime.oneMinus()).mul(0.75).toVar();
          If(felt.add(ribbed).greaterThan(0), () => {
            const ridge = fract(dealt.x.mul(52)).sub(0.5).abs().oneMinus().sub(0.5);       // 0 in the middle of a valley of the sheet, 0.5 on a ridge
            rime.assign(rime.max(felt.mul(smoothstep(0.47, 0.60, fine.r.mul(0.42).add(grimeAt.r.mul(0.33)).add(shade.mul(0.14)).add(mask.g.oneMinus().mul(0.2)))).mul(0.33))
              .max(ribbed.mul(mix(smoothstep(0.02, -0.02, ridge.sub(0.13).add(fine.r.sub(0.5).mul(0.12))), float(0.3), smoothstep(0.25, 0.42, spread))).mul(0.48)));
          });

          // Recover the flat water-exposure level from the decoded vertex height.
          // The packed B low bit is land, not part of the wetness scalar.
          const waterExposure = height.negate().add(1.1).div(0.9).saturate().mul(land.oneMinus()).mul(flat);
          const wet = slime.max(damp.mul(0.45)).max(waterExposure).toVar();
          // Wetness modifies the exposed substrate, never the pale frost deposited over it.
          albedo.assign(mix(now.mul(mix(float(1), float(0.7), wet)), vec3(0.80, 0.82, 0.84), rime));
          rough.assign(mix(mix(filtered, mix(float(0.25), float(0.55), slime), wet), float(0.9), rime));
          // Sequential area fractions: rime first, then the snow blend below.
          metallic.assign(is('metal').mul(0.8).add(is('brushed-stainless')).mul(rime.oneMinus()).mul(dirt.mul(0.6).oneMinus()));
        });
      };

      const frozen = () => {
        // Ice: frozen spray is full of air, so it is white however thin and whatever paint is under it. Only icicles and glaze of low
        // wear are clear: a dark core inside a bright rim, because light passes along their skin.
        bump.assign(T.mul(fine.r.sub(0.5)).add(B.mul(fine.g.sub(0.5))).mul(mix(float(0.6), float(0.14), smoothstep(0.1, 0.5, wear))).add(T.mul(grimeAt.r.sub(0.5)).add(B.mul(grimeAt.g.sub(0.5))).mul(0.22)));
        const rimLight = pow(view.dot(normalize(N.add(bump))).abs().oneMinus(), 1.6).toVar(), milky = smoothstep(0.08, 0.5, wear.add(fine.b.sub(0.5).mul(0.22)).add(N.y.max(0).mul(0.12))).toVar();
        const pale = mix(paint, vec3(0.76, 0.81, 0.85), milky.mul(0.75)).toVar();
        // Between the two lies ice frozen from running water: light goes in and comes back blue-green, in uneven columns.
        const watery = smoothstep(0.88, 0.5, wear.add(fine.a.sub(0.5).mul(0.5))).mul(rimLight.mul(0.7).oneMinus()).toVar();
        albedo.assign(mix(paint.mul(vec3(0.10, 0.17, 0.21)), pale.mul(mix(vec3(1), vec3(0.40, 0.60, 0.67), watery)), max(rimLight, milky)).mul(grimeAt.b.mul(0.08).add(0.96)));
        rough.assign(milky.mul(watery.mul(-0.32).add(0.5)).add(0.07)); settle(float(0));
      };

      /** Snow that has settled, from mask R. Walls never hold any: there the mask says something else. */
      const settle = edge => If(below.greaterThan(REACH - 0.1).and(mask.r.greaterThan(0.02)), () => {
        read(2, 3); const lifted = normalize(N.add(bump)).y.sub(N.y);
        cover.assign(cover.max(snowCover(0.5, { edge, relief: lifted.mul(0.5).sub(smoothstep(REACH, REACH - 0.1, below)), field })));
      }).Else(() => { If(cover.greaterThan(0), () => read(2, 3)); });

      If(snowy.greaterThan(0.5), () => { read(2, 3); cover.assign(1); }).ElseIf(icy.greaterThan(0.5), frozen).Else(built_);

      If(cover.greaterThan(0), () => {
        // The relief of the landscape's snow is projected from above, so on a steep roof it would stretch into streaks; there it gives
        // way to lumps and grains that follow the surface.
        const lie = smoothstep(0.80, 0.97, N.y).toVar();
        // Thin films on level paving are visually compacted, not fresh drifts. Mask R is coverage, not measured density.
        const packed = smoothstep(0.2, 0.85, mask.r).oneMinus().mul(is('asphalt').max(is('concrete')).max(is('concrete-paving'))).mul(lie).toVar();
        const snow = snowSurface(field, packed);
        const lumps = T.mul(fine.r.sub(0.5)).add(B.mul(fine.g.sub(0.5))).mul(snowy.mul(0.11).add(0.05)).add(T.mul(grimeAt.b.sub(0.5)).add(B.mul(grimeAt.a.sub(0.5))).mul(snowy).mul(0.16)).toVar();
        const flicker = smoothstep(0.42, 0.3, snow.roughness).mul(0.85).oneMinus();        // tilted glints read as dark specks on a lit slope
        albedo.assign(mix(albedo, mix(vec3(0.888, 0.90, 0.912).mul(fine.b.mul(0.07).add(0.955)), snow.color, lie), cover)); rough.assign(mix(rough, snow.roughness, cover));
        bump.assign(mix(bump, mix(lumps, snow.bump.mul(flicker).add(lumps.mul(0.35)), lie), cover)); ao.assign(mix(ao, float(1), cover));
        metallic.assign(metallic.mul(cover.oneMinus()));
      });
    };

    If(glass.greaterThan(0.5), pane_).Else(others);
    roughness.assign(rough); lean.assign(bump); shelter.assign(ao);
    return albedo;
  })();

  const material = finish(new StructureMaterial({ name: STRUCTURE_MATERIAL }), { color, roughness, bump: lean, ao: mask.g.mul(shelter), normal: normalize(normalWorldGeometry) });
  material.metalnessNode = metallic; material.glazed = glazed; material.emissiveNode = glow;
  material.userData.exposure = exposure; material.userData.condensation = condensation;
  return material;
}

/**
 * The same surfaces for what is small in the picture or has very many small triangles, such as trees, hedges and houses on the other side of a
 * yard: one reading of one texture, and everything else worked out at the corners. No weathering, no relief, and no rooms behind the windows.
 * Graphics cards work in squares of four points, so a dear material costs most where triangles are hardly larger than a point.
 */
export function createSimpleStructureMaterial({ colour, relief }, { shadowPosition = positionWorld } = {}) {
  const mask = attribute('_afmask', 'vec4'), tint = attribute('_aftint', 'vec4'), measured = new Map(relief.userData.surfaces.map(s => [s.name, s])), exposure = uniform(0), condensation = uniform(0);
  const id = mask.a.mul(255).round(), rows = uniformArray(SURFACES.map(([name, textured]) => new Vector4(textured ? 1 : 0, LOOK[name].paint ? 1 : 0, LOOK[name].show ?? 0, 1 / (measured.get(name)?.luminance ?? 1)))), row = rows.element(id.toInt());
  const layer = id.sub(step(BEHIND + 0.5, id).mul(PLAIN)).min(SURFACES.length - PLAIN - 1).max(0), N = normalWorldGeometry, upright = attribute('normal', 'vec3').y.lessThan(UPRIGHT);
  const isGlass = id.equal(INDEX.glass), isSnow = id.equal(INDEX.snow), isIce = id.equal(INDEX.ice), own = sRGBTransferEOTF(tint.rgb);
  // Same packed pane classification as the detailed shader; curved/oversize
  // sentinel and signal glass retain the previous inexpensive treatment.
  const behind = step(mask.r.mul(PANE), PANE - 0.03), signal = tint.r.max(tint.g).max(tint.b).sub(tint.r.min(tint.g).min(tint.b)).greaterThan(0.45);
  const optical = paneOpticalWeight(behind, select(signal, 1, 0)).mul(isGlass.toFloat());
  const cloth = smoothstep(0.08, 0.11, min(own.r, min(own.g, own.b))), clear = clearPaneWeight(behind, cloth, select(signal, 1, 0));
  const neutral = own.dot(vec3(0.2126, 0.7152, 0.0722)).max(GLASS_BACKING_FLOOR);
  const backing = mix(own, mix(own, vec3(neutral), GLASS_BACKING_NEUTRAL_SHARE), clear).mul(distantRoomMean(clear));
  const glassPaint = mix(vec3(0.05, 0.06, 0.07), backing, optical);
  const roughRows = uniformArray(SURFACES.map(([name, textured]) => name === 'brushed-stainless' ? distantStainlessRoughness(measured.get(name)) : textured && !LOOK[name].paint ? distantSurfaceRoughness(measured.get(name)) : LOOK[name].paint ? 0.58 : 0.88));
  const rough = select(isGlass, mix(float(0.12), float(0.07), optical), select(isIce, 0.3, select(isSnow, 0.9, roughRows.element(id.toInt()))));
  const paint = varying(vec4(select(isSnow, vec3(0.888, 0.90, 0.912), select(isIce, vec3(0.62, 0.69, 0.74), select(isGlass, glassPaint, own))), layer)).toVar(), kind = varying(vec4(row.xyz, row.w)).toVar();
  const windowOptics = varying(optical).toVar();
  // Decode before interpolation: the packed byte's low bit is categorical.
  const code = mask.b.mul(255).round(), landFlag = code.mod(2);
  const wetVertex = floor(code.div(2)).div(127).mul(landFlag.oneMinus()).mul(select(upright, 0, 1))
    .mul(isGlass.or(isSnow).or(isIce).not().toFloat());
  const weather = varying(vec2(landFlag, wetVertex)), onLand = weather.x, wet = weather.y;
  // How much settled snow there is, shelter, roughness, and the light behind a window.
  const facts = varying(vec4(select(upright, 0, mask.r), mask.g, rough, select(isGlass, tint.a, 0))).toVar(), c = texture(colour, uv()).depth(paint.w.add(0.5).toInt()).toVar(), shade = c.rgb.dot(vec3(0.2126, 0.7152, 0.0722)).mul(kind.w).toVar();
  const material = new StructureMaterial({ name: SIMPLE_STRUCTURE }), textured = mix(c.rgb.mul(paint.rgb), paint.rgb.mul(mix(float(1), shade, kind.z)), kind.y), built = mix(paint.rgb, textured, kind.x);
  const cosine = cameraPosition.sub(positionWorld).normalize().dot(N).abs();
  const attenuation = mix(float(1), glazingTransmission(cosine), windowOptics);
  const snow = smoothstep(0.42, 0.58, facts.x.add(shade.sub(1).mul(0.12).mul(kind.x))).mul(smoothstep(0.3, 0.55, N.y));
  const haze = condensationCoverage(condensation, windowOptics.mul(onLand), float(0.5), float(0.5), float(0));
  material.colorNode = mix(mix(built.mul(attenuation).mul(mix(float(1), float(0.7), wet)), vec3(0.62, 0.66, 0.68), haze), vec3(0.888, 0.90, 0.912), snow); material.roughnessNode = mix(mix(mix(facts.z, 0.25, wet), 0.42, haze), 0.9, snow);
  material.glazed = windowOptics.mul(snow.oneMinus()); material.metalnessNode = varying(id.equal(INDEX.metal).toFloat().mul(0.8).add(id.equal(INDEX['brushed-stainless']).toFloat())).mul(snow.oneMinus()); material.aoNode = facts.y; material.receivedShadowPositionNode = shadowPosition;
  material.emissiveNode = vec3(1, 0.62, 0.30).mul(facts.w).mul(attenuation).mul(haze.mul(0.5).oneMinus()).mul(420).mul(exposure); material.userData.exposure = exposure; material.userData.condensation = condensation;
  return material;
}
