import { MeshStandardMaterial, Vector2, Vector4, type Mesh, type Object3D } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  abs, cameraPosition, cameraViewMatrix, dot, float, Fn, fwidth, If, materialAO, materialColor,
  materialNormal, materialRoughness, max, min, mix, modelWorldMatrix, normalWorldGeometry, positionLocal,
  positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { oceanSurfaceHeightNode } from './ocean-surface-node';
import { absorptionTransmission, extinctionTransmission, fresnelSchlick } from './shaders/optics';
import { CONTACT_AO_HEIGHT, type Contact } from './contact';
import { reliefTexture, SNOW_LAYERS, snowPatterns, type SnowPattern } from './snow-pattern';

/** Static feature switches for controlled comparisons; default enables the qualified quality profile. */
export interface SnowNodeFeatures {
  readonly iceOptics?: boolean;
  readonly crystalDetail?: boolean;
  readonly contactCompression?: boolean;
  readonly floeHistory?: boolean;
  readonly waterlineWetness?: boolean;
  readonly filteredStrata?: boolean;
  readonly wetSnowResponse?: boolean;
  readonly powderDiffusion?: boolean;
  readonly rimOpticalPath?: boolean;
}

/** Read only the original local vertex positions; do not populate or mutate
 * geometry bounding boxes. A flat or invalid mesh retains legacy optics.
 * Vertical extent is a rim-envelope proxy, not a ray thickness measurement. */
export function iceVerticalSpan(geometry: Mesh['geometry']): readonly [number, number] | null {
  const positions = geometry.getAttribute('position');
  if (!positions || positions.itemSize < 3 || positions.count === 0) return null;
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    if (!Number.isFinite(y)) return null;
    low = Math.min(low, y);
    high = Math.max(high, y);
  }
  return high - low > 0.001 ? [low, high] : null;
}

/**
 * GPU-05 opt-in material owner for the shared WebGPU renderer. No scene/backend
 * selection here. Inputs are existing GLB materials, cosmetic seed and Contact.
 * Surface relief is shading only; no vertex displacement or additional passes.
 */
export class SnowNodeMaterials {
  private readonly relief = reliefTexture();
  private readonly owned: { mesh: Mesh; original: MeshStandardMaterial; material: MeshStandardNodeMaterial }[] = [];
  private readonly contacts;
  private readonly water = { time: uniform(0), origin: uniform(new Vector2()), active: uniform(0) };
  private readonly wetnessEnabled: boolean;

  constructor(
    floes: readonly Object3D[], seed: number, private readonly contact: Contact, detail: 'low' | 'medium' | 'high', features: SnowNodeFeatures = {},
  ) {
    this.wetnessEnabled = features.waterlineWetness !== false;
    // Reuse the world-space contact positions and heading, rather than invent a
    // separate paw tracker. Scalar depths are synchronized after Contact.update.
    this.contacts = {
      positions: contact.uniforms.uContact.value.map((v) => uniform(v)),
      depths: contact.uniforms.uContactDepth.value.map((v) => uniform(v)),
      turn: uniform(contact.uniforms.uContactTurn.value),
      soles: contact.uniforms.uContactSole.value.map((v) => uniform(v)),
      supports: contact.supportHeights.map((v) => uniform(v)),
    };
    const patterns = snowPatterns(seed, floes.length);
    const spans = new WeakMap<Mesh['geometry'], readonly [number, number] | null>();
    for (const [i, floe] of floes.entries()) {
      floe.traverse((object) => {
        const mesh = object as Mesh, original = mesh.material;
        // Match the existing textured-floe scope. Preserve placeholders, arrays,
        // transparency and physical/custom materials rather than silently converting.
        if (!mesh.isMesh || !(original instanceof MeshStandardMaterial) ||
            original.type !== 'MeshStandardMaterial' || !original.map ||
            original.transparent || original.alphaTest > 0) return;
        if (!spans.has(mesh.geometry)) spans.set(mesh.geometry, iceVerticalSpan(mesh.geometry));
        const material = this.make(original, patterns[i]!, detail, features, spans.get(mesh.geometry) ?? null);
        mesh.material = material;
        this.owned.push({ mesh, original, material });
      });
    }
  }

  private make(source: MeshStandardMaterial, pattern: SnowPattern, detail: 'low' | 'medium' | 'high', features: SnowNodeFeatures, span: readonly [number, number] | null) {
    const m = new MeshStandardNodeMaterial();
    // Standard material state (maps, transforms, colors, side, fog, depth etc.)
    // is copied without cloning shared GLB textures. Node graphs are set below.
    MeshStandardMaterial.prototype.copy.call(m, source);
    const place = uniform(pattern.place), seam = uniform(pattern.seam);
    // Same deterministic history as the legacy material. The zero control
    // retains identical graph topology and consumes no extra random stream.
    const past = uniform(features.floeHistory === false ? new Vector4() : pattern.past);
    const p = positionLocal.xz;
    /** Slope along x and z of the floe in xy, height in z, of a pattern that is drawn out along the wind. The recipe is that of `snow`; keep the two alike. */
    const relief = (at: Node<'vec2'>, x: number, y: number) => {
      const scale = vec2(x, y), turned = vec2(at.x.mul(place.w).sub(at.y.mul(place.z)), at.x.mul(place.z).add(at.y.mul(place.w)));
      const t = texture(this.relief, turned.mul(scale).add(place.xy)), slope = t.xy.sub(0.5).mul(2).mul(scale);
      return vec3(slope.x.mul(place.w).add(slope.y.mul(place.z)), slope.y.mul(place.w).sub(slope.x.mul(place.z)), t.b);
    };
    /** Height of the pattern along a line, for what follows a crack. */
    const height = (u: Node<'float'>, v: Node<'float'>) => texture(this.relief, vec2(u, v)).b;
    /** A pattern as strong as this part of the past of the floe, only worked out if there was any. */
    const happened = (amount: Node<'float'>, pattern: () => Node<'float'>) => Fn(() => {
      const found = float(0).toVar();
      If(amount.greaterThan(0), () => { found.assign(pattern().mul(amount)); });
      return found;
    })();
    const broadRelief = relief(p, 0.10, 0.17), driftRelief = relief(p.add(3.7), 0.62, 0.17), grain = relief(p, 2.9, 1.7);
    const broad = broadRelief.z, drift = driftRelief.z;
    const base = materialColor.rgb;
    const up = smoothstep(0.55, 0.85, normalWorldGeometry.y);
    // The wind packs snow in layers and cuts them off again: low steps, with hard, greyer snow at their foot and soft, bright snow on top.
    const layer = mix(broad, drift, SNOW_LAYERS.drift).toVar(), layerSoft = fwidth(layer).max(SNOW_LAYERS.edge).toVar(), cuts = vec3(...SNOW_LAYERS.cuts);
    const layers = smoothstep(cuts.sub(layerSoft), cuts.add(layerSoft), vec3(layer)).toVar();
    // As wide as a pixel at least, and so much lower: far away the steps fade instead of flickering.
    const cut = mix(broadRelief.xy, driftRelief.xy, SNOW_LAYERS.drift).mul(dot(layers.mul(layers.oneMinus()), vec3(4)))
      .mul(float(SNOW_LAYERS.edge).div(layerSoft).min(1)).mul(SNOW_LAYERS.slope);
    const originalSnow = smoothstep(0.42, 0.68, min(base.r, base.g)).mul(up);
    // Snow-filled cracks are restricted to upward-facing interior surfaces.
    // No height change, and the rim remains readable.
    const interior = smoothstep(0.02, 0.16, positionLocal.y)
      .mul(float(1).sub(smoothstep(1.75, 2.15, p.length()))).mul(up);
    const bridge = interior.mul(smoothstep(-0.06, 0.06, seam.w.sub(relief(p.add(9.1), 0.13, 0.16).z)));
    const coverage = max(originalSnow, bridge);
    // Most floes have only one of the histories below. What did not happen to a floe is not worked out for it.
    const laneRelief = () => relief(p.add(21.7), 0.40, 0.055), chipRelief = () => relief(p, 1.7, 0.9);
    const eye = cameraPosition.sub(positionWorld);
    // One looks into clear ice, so what is in it shifts against its surface: this far for the deepest that one sees.
    const inward = vec2(modelWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.normalize().dot(eye), modelWorldMatrix.mul(vec4(0, 0, 1, 0)).xyz.normalize().dot(eye))
      .div(max(abs(eye.y), eye.length().mul(0.35))).mul(-0.3);
    // Colour of the bare ice, and in w how far this place is swept: bare above 0.
    const windswept = Fn(() => {
      const found = vec4(0, 0, 0, -1).toVar(), low = broad.toVar(), high = drift.toVar(), into = inward.toVar();
      If(past.x.greaterThan(0), () => {
        // The wind clears lanes, not round spots, and snow stays lying along the rim, where the edge of the floe has to be clear.
        const patchy = laneRelief().z.mul(0.72).add(low.mul(0.28));
        const swept = mix(-0.60, 0.55, past.x).sub(patchy).sub(high.sub(0.5).mul(0.24)).sub(chipRelief().z.sub(0.5).mul(0.11))
          .sub(smoothstep(1.9, 2.4, p.length()).mul(0.07)).toVar();
        // Old cracks in the bare ice run nearly straight, in three directions, and fade out here and there. Each is a white sheet that goes down into the ice.
        const cracks = [0, 1, 2].map((i) => {
          const turn = seam.x.add(0.5 + i * 1.15), way = vec2(turn.cos(), turn.sin()), along = p.y.mul(way.x).sub(p.x.mul(way.y));
          const lane = dot(p, way).mul(0.95 + 0.45 * i).add(place.x).add(height(along.mul(0.11), place.y.add(i * 0.37)).sub(0.5).mul(0.5)).toVar();
          const side = lane.fract().sub(0.5).toVar(), soft = fwidth(lane).max(0.004), shift = into.dot(way).mul(0.95 + 0.45 * i).toVar();
          const there = smoothstep(0.36, 0.52, height(along.mul(0.21).add(lane.floor().mul(0.31)), seam.y));
          const line = smoothstep(0.004, soft.add(0.004), abs(side)).oneMinus().mul(float(0.02).div(soft).min(1));
          // Share of the depth at which one sees the sheet here.
          const deep = side.negate().mul(shift.sign()).div(abs(shift).max(0.002)).toVar();
          const sheet = smoothstep(0, 0.08, deep).mul(deep.clamp(0, 1).oneMinus().pow(1.6));
          return vec2(line, sheet).mul(there);
        }).reduce((a, b) => max(a, b));
        const iceHue = mix(vec3(0.25, 0.53, 0.68), vec3(0.36, 0.57, 0.65), past.w);
        // Clouds of small bubbles froze into the ice well below its surface; between them it is clear and dark.
        const cloud = smoothstep(0.22, 0.86, relief(p.add(into.mul(0.8)), 0.62, 0.27).z.add(relief(p.add(into.mul(0.5)), 2.3, 1.3).z.sub(0.5).mul(0.9)));
        // Only broad lanes are that clear: a small dark spot would look like a hole.
        const clear = mix(iceHue.mul(vec3(1.3, 1.2, 1.15)), mix(iceHue.mul(vec3(0.24, 0.45, 0.50)), iceHue.mul(vec3(0.72, 0.84, 0.84)), cloud), smoothstep(0.01, 0.13, swept));
        found.assign(vec4(mix(mix(clear, vec3(0.55, 0.77, 0.86), cracks.y.mul(0.7)), vec3(0.88, 0.94, 0.97), cracks.x.mul(0.9)), swept));
      });
      return found;
    })().toVar();
    const bareIce = windswept.rgb, swept = windswept.w;
    // Slope of the low edge that the wind has cut into the snow, and in z the small roughness of the snow there.
    const edge = Fn(() => {
      const found = vec3(0).toVar();
      If(past.x.greaterThan(0), () => {
        const band = smoothstep(-0.085, -0.02, swept).mul(smoothstep(-0.02, 0.02, swept).oneMinus()), chips = chipRelief();
        found.assign(vec3(laneRelief().xy.mul(2.2).add(chips.xy.mul(0.22)).mul(band), chips.z.sub(0.5).mul(0.35)));
      });
      return found;
    })().toVar();
    // Small bare spots still have some snow on them, or they would look like stains. On some of the ice it lies as thin as a veil.
    const bare = coverage.mul(smoothstep(-0.02, 0.02, swept)).mul(mix(0.15, 1, smoothstep(0, 0.055, swept)))
      .mul(smoothstep(0.66, 0.76, drift.add(edge.z)).mul(0.8).oneMinus());
    const snow = coverage.mul(bare.oneMinus());
    const fill = bridge.mul(originalSnow.oneMinus());
    // The sea washes over the rim of some floes and leaves grey, wet slush, in tongues of uneven length.
    const wet = coverage.mul(happened(past.z, () => smoothstep(2.05, 2.45,
      p.length().add(relief(p.add(13), 0.24, 0.27).z.sub(0.5).mul(0.9)).add(past.z.mul(0.25)))));
    // Dust lies in streaks and gathers where the snow is low. Two patterns that never line up, or their repeats would show.
    const dirt = coverage.mul(happened(past.y, () => smoothstep(0.38, 0.66, relief(p.add(31), 0.21, 0.07).z)
      .mul(smoothstep(0.30, 0.75, relief(p.add(2.2), 0.83, 0.19).z.mul(0.6)
        .add(height(p.x.mul(0.79).sub(p.y.mul(0.61)).mul(0.57), p.x.mul(0.61).add(p.y.mul(0.79)).mul(0.57)).mul(0.4))))));
    const hard = coverage.mul(dot(layers, vec3(...SNOW_LAYERS.soft)).oneMinus()).toVar();
    const glaze = coverage.mul(smoothstep(0.55, 0.68, float(1.12).sub(broad.mul(0.7)).sub(drift.mul(0.3))));
    // Soft, narrow refrozen seam. Its width is cosmetic, never a new crevasse.
    const direction = vec2(seam.x.cos(), seam.x.sin());
    const across = abs(dot(p, direction).sub(seam.y).sub(broad.sub(0.5).mul(0.7)));
    // An old crack that froze shut long ago: a pale blue line that thins out and disappears under the snow here and there.
    const seamAlong = p.y.mul(direction.x).sub(p.x.mul(direction.y));
    const seamAway = abs(dot(p, direction).sub(seam.y).sub(height(seamAlong.mul(0.13), seam.y).sub(0.5).mul(1.1))
      .sub(height(seamAlong.mul(0.9), seam.x).sub(0.5).mul(0.16)));
    const seamWide = seam.z.mul(height(seamAlong.mul(0.23), seam.y.add(0.4)).mul(2.6).sub(0.7).max(0)), seamSoft = fwidth(seamAway).max(0.004);
    const crack = coverage.mul(bridge.oneMinus()).mul(smoothstep(seamWide.sub(seamSoft), seamWide.add(seamSoft), seamAway).oneMinus())
      .mul(seamWide.div(seamSoft).min(1));
    // A bounded absorption-inspired tint on bare, steep ice. Not actual
    // scene transmission; the water renderer owns water refraction.
    const wall = float(1).sub(smoothstep(0.2, 0.75, abs(normalWorldGeometry.y))).mul(float(1).sub(snow));
    // Same cosmetic wave height and origin as the ocean surface. Limit this
    // response to a thin steep-face band, not the playable snowy top or deep
    // submerged surfaces (the ocean owns submerged extinction/refraction).
    // Most of the picture of a floe is its top, so the waves are only worked out for the faces.
    const waterWet = Fn(() => {
      const found = float(0).toVar(), steep = wall.toVar(), uneven = drift.toVar();
      If(steep.greaterThan(0), () => {
        const relative = positionWorld.y.sub(oceanSurfaceHeightNode(positionWorld.xz, this.water.time, this.water.origin)).toVar();
        found.assign(steep.mul(smoothstep(-0.20, -0.05, relative)).mul(smoothstep(0.01, 0.12, relative).oneMinus())
          .mul(uneven.mul(0.35).add(0.65)).mul(this.water.active));
      });
      return found;
    })().toVar();
    const depth = positionWorld.y.negate().max(0).min(1.5);
    const path = depth.mul(0.55).add(0.18);
    // Air/ice normal incidence reflectance ~0.018. A bounded slab proxy
    // lengthens the interior optical path at grazing angles. It is not a
    // measurement of mesh thickness or actual transmission of scene color.
    const toEye = cameraPosition.sub(positionWorld);
    const distance = toEye.length();
    const facing = normalWorldGeometry.dot(toEye.div(distance.max(0.001))).abs().clamp(0, 1);
    const optics = features.iceOptics !== false;
    const legacyOpticalPath = path.div(facing.max(0.35)).min(2.5);
    // The local rim envelope gives the ice an intrinsic optical scale instead
    // of tying all of its colour to absolute depth below world zero. Near the
    // top/bottom of the envelope a shorter interior path preserves edge tint.
    // This is not a ray intersection, nor does it sample scene/background colour.
    let opticalPath = optics ? legacyOpticalPath : path;
    if (optics && span) {
      const bounds = uniform(new Vector2(span[0], span[1]));
      const nearEdge = min(positionLocal.y.sub(bounds.x), bounds.y.sub(positionLocal.y)).max(0);
      const verticalScale = modelWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.length();
      const rimMetres = nearEdge.mul(2).mul(verticalScale).mul(0.65).add(0.06).min(1.5);
      // Snell's law, air into ice (approximate index 1.31). The internal
      // direction cannot approach a grazing angle as rapidly as the air ray.
      const refractedCos = float(1).sub(float(1).sub(facing.mul(facing)).div(1.31 * 1.31)).max(0).sqrt();
      const rimPath = rimMetres.div(refractedCos.max(0.60)).min(2.5);
      opticalPath = mix(legacyOpticalPath, rimPath, uniform(features.rimOpticalPath !== false ? 1 : 0));
    }
    const absorption = absorptionTransmission(vec3(0.95, 0.28, 0.12), opticalPath);
    const absorbed = mix(base, base.mul(absorption), wall.mul(0.65));
    // Bounded in-scattering tint for internal frost/bubbles. The standard
    // BRDF still owns direct specular reflection; do not add a second lobe.
    const fresnel = fresnelSchlick(facing, float(0.018));
    const scatter = extinctionTransmission(float(0.52), opticalPath).oneMinus()
      .mul(fresnel.oneMinus()).mul(broad.mul(0.4).add(0.6));
    const interiorIce = optics ? mix(absorbed, vec3(0.46, 0.67, 0.77), wall.mul(scatter).mul(0.38)) : absorbed;
    // Irregular horizontal strata suggest refrozen layers and trapped frost.
    // They follow the floe, not the camera or world XZ position.
    const bandPhase = positionLocal.y.mul(19).add(broad.mul(2.5)).add(place.x.mul(6.28));
    // The compressed-ice layers are not perfectly parallel. Reuse the
    // existing mipmapped drift field; no extra texture or random stream.
    // Fade unresolved bands toward their approximate cycle mean rather than
    // erasing their diffuse contribution as the projected footprint grows.
    // Derivatives are evaluated outside divergent flow; no time-based noise.
    const refinedPhase = bandPhase.add(drift.sub(0.5).mul(1.8));
    const resolved = smoothstep(0.20, 1.0, fwidth(refinedPhase)).oneMinus();
    const refinedBands = mix(0.18, smoothstep(0.68, 0.98, refinedPhase.sin()), resolved);
    const bands = mix(smoothstep(0.68, 0.98, bandPhase.sin()), refinedBands,
      uniform(features.filteredStrata !== false ? 1 : 0));
    const fissure = float(1).sub(smoothstep(0.025, 0.08, across));
    const layered = mix(interiorIce, vec3(0.52, 0.68, 0.74), wall.mul(bands).mul(0.18));
    const ice = mix(layered, vec3(0.27, 0.46, 0.57), wall.mul(fissure).mul(0.16));
    const filled = mix(mix(ice, vec3(0.86, 0.90, 0.94), fill), vec3(0.93, 0.95, 0.965), coverage.mul(0.45));
    const drifted = filled.mul(mix(vec3(1), mix(vec3(0.90, 0.935, 0.965), vec3(1.03), drift), coverage));
    const glazed = mix(drifted.mul(mix(vec3(1.05), vec3(0.56, 0.68, 0.79), hard)), vec3(0.55, 0.76, 0.87), glaze.mul(0.7));
    const exposed = mix(glazed, bareIce, bare);
    // Liquid water between snow grains reduces diffuse scattering. Model the
    // resulting darkening relative to the existing snow albedo, not as a
    // uniform blue paint layer. Retain the old wash on exposed/bare ice.
    const wetSnow = wet.mul(snow).clamp(0, 1)
      .mul(uniform(features.wetSnowResponse !== false ? 1 : 0));
    const legacyWash = mix(exposed, vec3(0.46, 0.65, 0.74), wet.mul(0.7));
    const snowWash = exposed.mul(vec3(0.65, 0.69, 0.73));
    const washed = mix(legacyWash, snowWash, wetSnow);
    const soiled = mix(washed, washed.mul(vec3(0.50, 0.40, 0.28)), dirt.mul(0.8));
    const dryColor = mix(soiled, vec3(0.50, 0.73, 0.85), crack.mul(0.75));
    const snowColor = mix(dryColor, dryColor.mul(vec3(0.67, 0.81, 0.89)), waterWet.mul(0.8));
    const dryRoughness = mix(mix(mix(materialRoughness, 0.88, coverage.mul(0.55)), 0.62, hard.mul(0.6)), 0.34, glaze.mul(0.8));
    const washRoughness = mix(mix(dryRoughness, 0.27, wet.mul(0.85)), 0.46, wetSnow);
    const historyRoughness = mix(washRoughness, 0.16, bare.mul(0.92));
    const baseRoughness = mix(historyRoughness, 0.22, waterWet.mul(0.85));
    // A single mipmapped fine sample is shared by relief and crystal roughness.
    // Roughness variation creates real light-dependent highlights, not emissive
    // sparkles. Fade entirely by 10 m; no time-dependent noise or extra pass.
    const fine = detail === 'high' ? grain.z : null;
    const crystalFade = smoothstep(3, 10, distance).oneMinus();
    // Use the same graph for the enabled and disabled high-quality controls.
    // A uniform avoids different compiler constant-folding of the base BRDF
    // when the distance fade is exactly zero.
    const crystalEnabled = uniform(features.crystalDetail !== false ? 1 : 0);
    const crystals = fine
      ? smoothstep(0.48, 0.68, fine).mul(snow).mul(glaze.oneMinus()).mul(wetSnow.mul(0.75).oneMinus()).mul(crystalFade).mul(crystalEnabled)
      : float(0);
    // Four paw contacts create temporary compacted snow and a shallow raised
    // rim. Belly/chest retain ambient occlusion but cannot compress snow.
    // The sole gate is in world metres: it prevents a paw on one level from
    // imprinting an unrelated surface below or above it.
    const compressionEnabled = uniform(features.contactCompression !== false ? 1 : 0);
    let compact = float(0).mul(1), rim = vec2(0).mul(1);
    let shade = float(1).mul(1);
    for (const [i, center] of this.contacts.positions.entries()) {
      const delta = positionWorld.xz.sub(center.xy);
      const turn = this.contacts.turn;
      const ellipse = vec2(delta.x.mul(turn.y).sub(delta.y.mul(turn.x)), delta.x.mul(turn.x).add(delta.y.mul(turn.y))).div(center.zw);
      const radius = ellipse.length();
      const weight = float(1).sub(smoothstep(0.2, 1, radius));
      const depth = this.contacts.depths[i]!.clamp(0, 1);
      // The ambient contact cue belongs to the actual supporting height, not
      // every upward-facing surface at the same X/Z. Use support rather than
      // the moving sole so a partially lifted paw fades by its existing depth.
      const supportGate = smoothstep(CONTACT_AO_HEIGHT.inner, CONTACT_AO_HEIGHT.outer,
        abs(positionWorld.y.sub(this.contacts.supports[i]!))).oneMinus();
      shade = shade.mul(float(1).sub(depth.mul(weight).mul(supportGate)));
      if (i < 4) {
        const heightGate = smoothstep(0.06, 0.14, abs(positionWorld.y.sub(this.contacts.soles[i]!))).oneMinus();
        const pressure = depth.mul(heightGate).mul(compressionEnabled);
        const off = radius.sub(0.72).div(0.17);
        compact = max(compact, pressure.mul(weight));
        // Slope of the snow that the paw has pushed up, in world directions.
        rim = rim.sub(delta.add(1e-5).normalize().mul(off).mul(off.mul(off).negate().exp()).mul(pressure).mul(0.8));
      }
    }
    const packed = compact.mul(snow);
    // Compression changes diffuse albedo and roughness, not gameplay height.
    // No persistent footprints here: VQ-09 owns their event-driven lifetime.
    m.colorNode = mix(snowColor, snowColor.mul(vec3(0.79, 0.85, 0.91)), packed.mul(0.65));
    // Multiple scattering in dry powder reduces high-frequency normal contrast.
    // Approximate that spatial averaging before the existing direct/indirect
    // BRDF, with no additive radiance or view-dependent albedo. Keep compressed,
    // glazed, dirty and water-washed snow closer to the original response.
    const powder = snow.mul(hard.oneMinus()).mul(max(glaze, wet).oneMinus())
      .mul(dirt.oneMinus()).mul(packed.oneMinus()).clamp(0, 1)
      .mul(uniform(features.powderDiffusion !== false ? 1 : 0));
    // Broadening the effective microfacet distribution avoids replacing the
    // softened relief with an artificially sharp specular surface.
    const powderRoughness = mix(baseRoughness, max(baseRoughness, 0.92), powder.mul(0.35));
    m.roughnessNode = mix(mix(powderRoughness, 0.27, crystals.mul(0.58)), 0.48, packed.mul(0.8));
    // The slopes come with the samples above. Glazed, bare and washed places are smooth; the snow in a crack is level.
    const mesoSlope = driftRelief.xy.mul(0.85).mul(powder.mul(0.30).oneMinus());
    const microSlope = grain.xy.mul(0.055).mul(hard.mul(1.4).add(1))
      .mul(powder.mul(0.60).oneMinus());
    const slope = mesoSlope.add(broadRelief.xy.mul(1.2)).add(microSlope)
      .add(cut.mul(powder.mul(0.35).oneMinus()))
      .mul(max(glaze, wet).mul(0.75).oneMinus()).mul(bare.mul(0.88).oneMinus()).add(edge.xy.mul(coverage));
    // From the floe's own directions to the world's: floes only drift and turn.
    const lean = modelWorldMatrix.mul(vec4(slope.x, 0, slope.y, 0)).xyz.add(vec3(rim.x, 0, rim.y));
    const level = mix(materialNormal as unknown as Node<'vec3'>, cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz, max(fill, bare).mul(0.85)).normalize();
    m.normalNode = level.sub(cameraViewMatrix.mul(vec4(lean, 0)).xyz.mul(coverage)).normalize();
    m.aoNode = materialAO.mul(mix(1, shade, up));
    return m;
  }

  /** Call after Contact.update, before rendering any view of the same frame. */
  updateContact() {
    this.contacts.depths.forEach((node, i) => { node.value = this.contact.uniforms.uContactDepth.value[i]!; });
    this.contacts.soles.forEach((node, i) => { node.value = this.contact.uniforms.uContactSole.value[i]!; });
    this.contacts.supports.forEach((node, i) => { node.value = this.contact.supportHeights[i]!; });
  }

  /** Same fixed presentation time and world origin as the node ocean.
   * Before the first update the moving waterline contribution is zero. */
  updateWaterline(time: number, originX: number, originZ: number) {
    if (![time, originX, originZ].every(Number.isFinite)) throw new Error('Invalid waterline inputs');
    this.water.time.value = time;
    this.water.origin.value.set(originX, originZ);
    this.water.active.value = this.wetnessEnabled ? 1 : 0;
  }

  /** Restore borrowed materials if still attached; never dispose borrowed maps. */
  dispose() {
    for (const { mesh, original, material } of this.owned) {
      if (mesh.material === material) mesh.material = original;
      material.dispose();
    }
    this.owned.length = 0;
    this.relief.dispose();
  }
}
