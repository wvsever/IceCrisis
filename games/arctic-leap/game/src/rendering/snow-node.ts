import { MeshStandardMaterial, Vector2, Vector4, type Mesh, type Object3D } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  abs, cameraPosition, cameraViewMatrix, dot, float, Fn, fwidth, If, int, materialAO, materialColor,
  materialNormal, materialRoughness, max, min, mix, modelWorldMatrix, normalWorldGeometry, output, positionLocal,
  positionWorld, smoothstep, specularColor, specularColorBlended, specularF90, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { oceanSurfaceHeightNode } from './ocean-surface-node';
import { absorptionTransmission, extinctionTransmission, fresnelSchlick } from '../../../../../arctic-engine/tsl/optics.ts';
import { CONTACT_AO_HEIGHT, type Contact } from './contact';
import { DAYLIGHT, type LightProfile } from './light';
import { SOFT_SHADOW } from '../../../../../arctic-engine/light/sun-shadow-filter.ts';
import { FLAT, HEIGHT_RANGE, SLOPE_RANGE, TRACK_DEPTH, TRACK_SPAN, type ReliefPrints } from '../../../../../arctic-engine/ice/relief-prints.ts';
import { SNOW_HIGH, SNOW_STEEP, snowPicture } from '../../../../../arctic-engine/ice/floe-pictures.ts';
import { reliefTexture, SNOW_LAYERS, snowPatterns, type SnowPattern } from './snow-pattern';

const fractOf = (v: Node<'float'>) => v.fract();

/** Grains of snow lie every way, so loose snow has no surface that mirrors a low sun: without this it burns out to an even white towards the sun. */
class SnowNodeMaterial extends MeshStandardNodeMaterial {
  /** Share of an ordinary surface's reflection. */
  mirrorNode: Node<'float'> | null = null;
  override setupSpecular() {
    super.setupSpecular();
    if (!this.mirrorNode) return;
    specularColor.assign(specularColor.mul(this.mirrorNode));
    specularColorBlended.assign(specularColorBlended.mul(this.mirrorNode));
    specularF90.assign(specularF90.mul(this.mirrorNode));
  }
}

/** How a print is lit: the share of the sun that its bottom loses, and the steepest slope that its shading may have: a little less under a low sun, which would cut every wall into one lit and one black half. */
const PRINT = { shade: 0.5, steepest: (rise: number) => Math.min(0.5, 0.38 + 0.25 * rise) } as const;
/** Light wanders through loose snow and evens a steep wall out. Shaded as steep as it is, the wall would lose all of the sun and only see the dark sea beyond the floe, as deep blue spots. */
const gentle = (slope: Node<'vec2'>, steepest: number) => slope.div(slope.dot(slope).div(steepest ** 2).add(1).sqrt());

/** Metres that one picture of wind-packed snow covers: its plates and ridges are a hand to an arm long. */
const PACKED = 3.4;
/** How much the height of `relief` changes in a metre, for a slope of 1. */
const RISE = 15.4;
/** Light that is thrown back is held between these two, before the exposure of the picture. Snow in full sun lies just below the first. */
const GLARE = { knee: 2.2, most: 4.8 } as const;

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
  private readonly relief = reliefTexture(); /** Snow as on the floes of the engine: plates with broken edges and ridges that lean into the wind. */ private readonly packed = snowPicture();
  private readonly owned: { mesh: Mesh; original: MeshStandardMaterial; material: MeshStandardNodeMaterial }[] = [];
  private readonly contacts;
  private readonly water = { time: uniform(0), origin: uniform(new Vector2()), active: uniform(0) };
  private readonly wetnessEnabled: boolean;

  constructor(
    floes: readonly Object3D[], seed: number, private readonly contact: Contact, detail: 'low' | 'medium' | 'high', features: SnowNodeFeatures = {},
    private readonly tracks?: ReliefPrints, private readonly light: LightProfile = DAYLIGHT,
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
        const material = this.make(original, patterns[i]!, detail, features, spans.get(mesh.geometry) ?? null, i);
        mesh.material = material;
        this.owned.push({ mesh, original, material });
      });
    }
  }

  private make(source: MeshStandardMaterial, pattern: SnowPattern, detail: 'low' | 'medium' | 'high', features: SnowNodeFeatures, span: readonly [number, number] | null, floe: number) {
    const m = new SnowNodeMaterial();
    // Standard material state (maps, transforms, colors, side, fog, depth etc.)
    // is copied without cloning shared GLB textures. Node graphs are set below.
    MeshStandardMaterial.prototype.copy.call(m, source);
    m.userData = { ...m.userData, [SOFT_SHADOW]: true };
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
    const { broad: [broadX, broadY], drift: [driftX, driftY] } = SNOW_LAYERS.across;
    const broadRelief = relief(p, broadX, broadY), driftRelief = relief(p.add(3.7), driftX, driftY), grain = relief(p, 2.9, 2.2);
    // Along the wind and across it: slopes of the packed snow, its height around 0, and where a hard plate lies on top.
    const crust = Fn(() => {
      const t = texture(this.packed, vec2(p.x.mul(place.z).add(p.y.mul(place.w)), p.y.mul(place.z).sub(p.x.mul(place.w))).div(PACKED).add(place.yx)).toVar(), slope = t.xy.mul(2).sub(1.004).mul(SNOW_STEEP).toVar();
      return vec4(slope.x.mul(place.z).sub(slope.y.mul(place.w)), slope.x.mul(place.w).add(slope.y.mul(place.z)), t.b.sub(0.58).mul(SNOW_HIGH * PACKED), t.a);
    })().toVar();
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
    const bridge = interior.mul(smoothstep(-0.06, 0.06, seam.w.sub(broad.mul(0.6)).sub(drift.mul(0.4))));
    const coverage = max(originalSnow, bridge);
    // Most floes have only one of the histories below. What did not happen to a floe is not worked out for it.
    const ifSwept = (pattern: () => Node<'vec3'>) => Fn(() => { const found = vec3(0.5).toVar(); If(past.x.greaterThan(0), () => { found.assign(pattern()); }); return found; })().toVar();
    const patch = ifSwept(() => relief(p.add(21.7), 0.21, 0.15)), chips = ifSwept(() => relief(p, 1.7, 1.3));
    const eye = cameraPosition.sub(positionWorld);
    // One looks into clear ice, so what is in it shifts against its surface: this far for the deepest that one sees.
    const inward = vec2(modelWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.normalize().dot(eye), modelWorldMatrix.mul(vec4(0, 0, 1, 0)).xyz.normalize().dot(eye))
      .div(max(abs(eye.y), eye.length().mul(0.35))).mul(-0.3);
    // Colour of the bare ice, and in w how many metres this place lies inside it: below 0 there is snow.
    const windswept = Fn(() => {
      const found = vec4(0, 0, 0, -1).toVar(), low = broad.toVar(), high = drift.toVar(), into = inward.toVar();
      If(past.x.greaterThan(0), () => {
        // The wind clears broad patches, and snow stays lying along the rim, where the edge of the floe has to be clear. The edge of the snow is as ragged as its plates.
        const patchy = patch.z.mul(0.72).add(low.mul(0.28));
        const over = mix(-0.60, 0.44, past.x).sub(patchy).sub(high.sub(0.5).mul(0.20)).sub(chips.z.sub(0.5).mul(0.11)).sub(crust.w.sub(0.35).mul(0.05)).sub(crust.z.mul(1.5))
          .sub(smoothstep(1.7, 2.3, p.length()).mul(0.16));
        // By how fast it changes here, this is a distance: the edge is then as sharp in a flat place as in a steep one.
        const swept = over.div(patch.xy.length().mul(0.72 * RISE).max(0.28)).toVar();
        // Old cracks in the bare ice run nearly straight, in three directions. Each is a white sheet that goes down into the ice: wide and white in
        // places, elsewhere only a hair, and gone where it has healed.
        const cracks = [0, 1, 2].map((i) => {
          const scale = 0.95 + 0.45 * i, turn = seam.x.add(0.5 + i * 1.15), way = vec2(turn.cos(), turn.sin()), along = p.y.mul(way.x).sub(p.x.mul(way.y)).toVar();
          const bend = texture(this.relief, vec2(along.mul(0.11), place.y.add(i * 0.37)));
          const lane = dot(p, way).mul(scale).add(place.x).add(bend.b.sub(0.5).mul(0.62)).add(bend.r.sub(0.5).mul(0.05)).toVar();
          const side = lane.fract().sub(0.5).toVar(), soft = fwidth(lane).max(0.003).toVar(), shift = into.dot(way).mul(scale).clamp(-0.4, 0.4).toVar();
          const story = texture(this.relief, vec2(along.mul(0.27).add(lane.floor().mul(0.31)), seam.y.add(i * 0.21))).toVar();
          const there = smoothstep(0.40, 0.62, story.b).toVar();
          // Mostly a hair, with a few wider, chipped places.
          const width = there.mul(smoothstep(0.52, 0.80, story.r)).mul(0.0052).add(there.mul(0.0018)).add(0.0008).toVar();
          const line = smoothstep(width, width.add(soft), abs(side)).oneMinus().mul(width.mul(2.2).div(soft).min(1)).mul(there.mul(0.5).add(0.5));
          // Share of the depth at which one sees the sheet here; it ends before the next crack begins, or that would cut it off along a straight line. It is broken into streaks and the deeper, the bluer.
          const deep = side.negate().mul(shift.sign()).div(abs(shift).max(0.002)).toVar();
          const streaks = height(along.mul(1.9).add(deep.mul(0.12)), deep.mul(0.05).add(i * 0.4)).toVar();
          const sheet = smoothstep(0, 0.05, deep).mul(deep.add(streaks.sub(0.5).mul(0.9)).clamp(0, 1).oneMinus().pow(1.7)).mul(smoothstep(0.25, 0.75, streaks).mul(0.75).add(0.25));
          return vec2(line, sheet.mul(there)).mul(smoothstep(0.22, 0.44, story.b));
        }).reduce((a, b) => max(a, b));
        const iceHue = mix(vec3(0.25, 0.53, 0.68), vec3(0.36, 0.57, 0.65), past.w);
        // Clouds of small bubbles froze into the ice well below its surface; between them it is clear and dark.
        const wisps = relief(p.add(into.mul(0.5)), 2.3, 1.3).z.sub(0.5).toVar();
        const cloud = smoothstep(0.22, 0.86, relief(p.add(into.mul(0.8)), 0.62, 0.27).z.add(wisps.mul(0.9))).toVar();
        // Gas that rose and was frozen in, one flat bubble above the other: they slide apart as one walks past.
        const bubbles = [[0.30, 0.0], [0.52, 0.37], [0.78, 0.71]].map(([depth, odd]) => {
          const at = p.add(into.mul(depth!)).mul(20).toVar(), cell = at.floor().toVar();
          const dice = vec3(cell.dot(vec2(12.98, 78.23)), cell.dot(vec2(39.34, 11.13)), cell.dot(vec2(73.15, 52.23))).sin().mul(43758.5453).fract().toVar();
          const size = fractOf(dice.z.mul(7.3).add(odd!)).pow(3).mul(0.24).add(0.05), away = at.sub(cell).sub(dice.xy.mul(0.4).add(0.3)).length();
          const blur = fwidth(at.x).add(fwidth(at.y)).max(0.05);
          return smoothstep(size, size.add(blur), away).oneMinus().mul(smoothstep(0.50, 0.95, dice.z.add(wisps.mul(1.6)))).mul(size.div(blur).min(1)).mul(1 - depth! * 0.75);
        }).reduce((a, b) => max(a, b)).mul(smoothstep(0.35, 0.75, cloud).oneMinus());
        // Only broad lanes are that clear: a small dark spot would look like a hole.
        const clear = mix(iceHue.mul(vec3(1.3, 1.2, 1.15)), mix(iceHue.mul(vec3(0.30, 0.47, 0.52)), iceHue.mul(vec3(0.90, 0.98, 0.98)), cloud), smoothstep(-0.02, 0.10, swept.add(wisps.mul(0.09))).mul(0.55).add(0.45));
        const filledIce = mix(mix(clear, vec3(0.60, 0.78, 0.85), bubbles.mul(0.34)), vec3(0.50, 0.75, 0.86), cracks.y.mul(0.8));
        found.assign(vec4(mix(filledIce, vec3(0.86, 0.93, 0.97), cracks.x.mul(0.85)), swept));
      });
      return found;
    })().toVar();
    const bareIce = windswept.rgb, swept = windswept.w;
    // Slope of the low edge that the wind has cut into the snow, and in z the small roughness of the snow there.
    const edge = Fn(() => {
      const found = vec3(0).toVar();
      If(past.x.greaterThan(0), () => {
        // A few centimetres thick, and broken off rather than melted.
        const band = smoothstep(-0.075, -0.015, swept).mul(smoothstep(-0.004, 0.008, swept).oneMinus());
        found.assign(vec3(patch.xy.div(patch.xy.length().max(0.01)).mul(0.62).add(chips.xy.mul(0.22)).mul(band), chips.z.sub(0.5).mul(0.35)));
      });
      return found;
    })().toVar();
    // The edge is as sharp as the picture can show it.
    const edgeSoft = fwidth(swept).clamp(0.006, 0.08);
    const bare = coverage.mul(smoothstep(edgeSoft.negate(), edgeSoft, swept))
      // Blown grains lie on the ice beside the snow, fewer and fewer, and in a few thin tongues on the ice itself.
      .mul(smoothstep(0.56, 0.62, grain.z.add(edge.z.mul(0.5)).sub(swept.max(0).mul(0.9)).add(smoothstep(0.62, 0.80, drift).mul(0.28))).mul(0.85).oneMinus());
    const track = this.tracks && this.trackAt(floe, p);
    // Loose snow takes a deep print, snow that the wind has packed only a flat one, and ice none.
    const snow = coverage.mul(bare.oneMinus());
    const fill = bridge.mul(originalSnow.oneMinus());
    // The sea washes over the rim of some floes and leaves grey, wet slush, in tongues of uneven length.
    const wet = coverage.mul(happened(past.z, () => smoothstep(2.05, 2.45,
      p.length().add(relief(p.add(13), 0.24, 0.27).z.sub(0.5).mul(0.9)).add(past.z.mul(0.25)))));
    // Dust lies in streaks and gathers where the snow is low. Two patterns that never line up, or their repeats would show.
    const dirt = coverage.mul(happened(past.y, () => smoothstep(0.38, 0.66, relief(p.add(31), 0.21, 0.07).z)
      .mul(smoothstep(0.30, 0.75, relief(p.add(2.2), 0.83, 0.19).z.mul(0.6)
        .add(height(p.x.mul(0.79).sub(p.y.mul(0.61)).mul(0.57), p.x.mul(0.61).add(p.y.mul(0.79)).mul(0.57)).mul(0.4))))));
    const hard = coverage.mul(dot(layers, vec3(...SNOW_LAYERS.soft)).oneMinus().mul(0.55).add(crust.w.mul(0.45))).toVar();
    const glaze = coverage.mul(smoothstep(0.74, 0.80, float(1.12).sub(broad.mul(0.7)).sub(drift.mul(0.3)).add(crust.w.mul(0.05))));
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
    const glazed = mix(drifted.mul(mix(vec3(1.05), vec3(0.70, 0.79, 0.87), hard)).mul(crust.z.mul(3.2).add(1).clamp(0.72, 1.1)).mul(grain.z.sub(0.5).mul(0.3).mul(coverage).add(1)), vec3(0.62, 0.79, 0.88), glaze.mul(0.55));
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
    const dryRoughness = mix(mix(mix(materialRoughness, 0.88, coverage.mul(0.55)), 0.62, hard.mul(0.6)), 0.46, glaze.mul(0.8));
    const washRoughness = mix(mix(dryRoughness, 0.27, wet.mul(0.85)), 0.46, wetSnow);
    const historyRoughness = mix(washRoughness, 0.14, bare.mul(0.94));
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
    let compact = float(0).mul(1), rim = vec2(0).mul(1), under = float(1).mul(1);
    // Snow is pushed up in lumps, not in a ring: this breaks the line of the rim and leaves gaps in it.
    const lumps = grain.z.mul(0.6).add(drift.mul(0.4)).sub(0.5).toVar();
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
        const off = radius.add(lumps.mul(0.55)).sub(0.62).div(0.13);
        // The dark line where the paw meets what it stands on, as narrow on snow as on ice.
        // The joint lies over the toes, and the foot reaches back from there.
        const foot = ellipse.mul(center.zw).add(vec2(0, i < 2 ? 0.02 : 0.052)).div(vec2(0.072, i < 2 ? 0.092 : 0.118)).length();
        under = under.mul(pressure.div(0.6).pow(2).mul(smoothstep(0.72, 1.22, foot).oneMinus()).mul(0.6).oneMinus());
        compact = max(compact, pressure.mul(weight));
        // Slope of the snow that the paw has pushed up, in world directions.
        rim = rim.sub(delta.add(1e-5).normalize().mul(off).mul(off.mul(off).negate().exp()).mul(pressure).mul(smoothstep(-0.10, 0.12, lumps)).mul(0.62));
      }
    }
    const loose = snow.mul(hard.mul(0.45).oneMinus()).mul(max(glaze.mul(0.5), wet.mul(0.6)).oneMinus()).mul(up).toVar();
    const pressed = track ? track.relief.z.negate().clamp(0, 1.2).toVar() : float(0), hole = pressed.mul(loose).toVar();
    const packed = max(compact.mul(snow), hole.mul(0.45));
    // Compression changes diffuse albedo and roughness, not gameplay height.
    // No persistent footprints here: VQ-09 owns their event-driven lifetime.
    const trodden = mix(snowColor, snowColor.mul(vec3(0.79, 0.85, 0.91)), packed.mul(0.65)).mul(mix(vec3(1), vec3(0.93, 0.965, 0.99), hole.clamp(0, 1)));
    // On bare ice only the claws leave a mark, and the pads a little of the snow that stuck to them.
    const scratches = track ? track.relief.w.mul(bare).mul(up) : float(0);
    m.colorNode = mix(trodden, vec3(0.80, 0.89, 0.93), track ? max(scratches.mul(0.55), pressed.mul(bare).mul(up).mul(smoothstep(0.42, 0.62, grain.z)).mul(0.28)) : float(0)).mul(vec3(under.pow(0.85), under.pow(0.95), under.pow(1.1)));
    if (track) m.receivedShadowNode = ((shadow: Node<'float'>) => shadow.mul(track.lit(loose))) as never;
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
    m.roughnessNode = mix(mix(powderRoughness, 0.27, crystals.mul(0.58)), 0.48, packed.mul(0.8)).add(scratches.mul(0.25)).min(1);
    m.mirrorNode = snow.mul(glaze.mul(0.35).oneMinus()).mul(crystals.oneMinus()).mul(0.68).oneMinus().mul(bare.mul(0.55).oneMinus());
    // The sun in bare ice is far brighter than the picture can show. It ends below plain white, and the grain stays in it.
    const most = GLARE.most / this.light.exposure, knee = GLARE.knee / this.light.exposure;
    const top = max(output.r, max(output.g, output.b)), over = top.sub(knee).max(0), room = grain.z.sub(0.5).mul(0.9).add(drift.sub(0.5).mul(0.9)).add(1).max(0.2).mul(most - knee);
    const held = min(top, knee).add(room.mul(over.div(room).negate().exp().oneMinus()));
    m.outputNode = vec4(mix(output.rgb, vec3(top), over.div(room).clamp(0, 1).mul(0.6)).mul(held.div(top.max(1e-4))), output.a);
    // The slopes come with the samples above. Glazed, bare and washed places are smooth; the snow in a crack is level.
    const mesoSlope = crust.xy.mul(0.8).add(driftRelief.xy.mul(0.12)).mul(powder.mul(0.30).oneMinus());
    const microSlope = grain.xy.mul(0.085).mul(hard.mul(1.4).add(1))
      .mul(powder.mul(0.60).oneMinus());
    const { x, y, z } = this.light.sun.direction, steepest = PRINT.steepest(y / Math.max(1e-4, Math.hypot(x, z)));
    const slope = mesoSlope.add(broadRelief.xy.mul(0.5)).add(microSlope)
      .add(cut.mul(0.3).mul(powder.mul(0.35).oneMinus()))
      .mul(max(glaze, wet).mul(0.75).oneMinus()).mul(bare.mul(0.88).oneMinus()).add(edge.xy.mul(coverage)).add(track ? gentle(track.relief.xy, steepest).mul(loose) : vec2(0));
    const pushed = gentle(rim, steepest);
    // From the floe's own directions to the world's: floes only drift and turn.
    const lean = modelWorldMatrix.mul(vec4(slope.x, 0, slope.y, 0)).xyz.add(vec3(pushed.x, 0, pushed.y).mul(loose));
    const level = mix(materialNormal as unknown as Node<'vec3'>, cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz, max(fill, bare).mul(0.85)).normalize();
    m.normalNode = level.sub(cameraViewMatrix.mul(vec4(lean, 0)).xyz.mul(coverage)).normalize();
    m.aoNode = materialAO.mul(mix(1, shade, up)).mul(hole.mul(0.15).oneMinus());
    return m;
  }

  /** The tracks at a place on a floe: slope in xy, height in z, scratches in w, and how much of the sun reaches the bottom of a print. */
  private trackAt(floe: number, p: Node<'vec2'>) {
    const map = this.tracks!.maps[floe]!, trodden = this.tracks!.trodden[floe]!, at = p.div(TRACK_SPAN).add(0.5);
    const relief = Fn(() => {
      const found = vec4(0).toVar();
      If(trodden.greaterThan(0), () => {
        const t = map.sample(at);
        found.assign(vec4(t.xy.sub(FLAT).mul(SLOPE_RANGE), t.z.sub(FLAT).mul(HEIGHT_RANGE), t.w));
      });
      return found;
    })().toVar();
    const { x, y, z } = this.light.sun.direction, level = Math.max(1e-4, Math.hypot(x, z)), rise = y / level;
    const lit = (loose: Node<'float'>) => Fn(() => {
      const light = float(1).toVar();
      If(trodden.greaterThan(0).and(loose.greaterThan(0.02)), () => {
        // The rim and the wall of a print stand between its bottom and a low sun. Light comes through the snow and off the other wall, so it never gets dark.
        const sun = vec3(x / level, 0, z / level), towards = vec2(modelWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.dot(sun), modelWorldMatrix.mul(vec4(0, 0, 1, 0)).xyz.dot(sun));
        const above = [0.03, 0.075].map((far) => map.sample(at.add(towards.mul(far / TRACK_SPAN))).level(int(0)).z.sub(FLAT).mul(HEIGHT_RANGE).sub(relief.z).mul(TRACK_DEPTH).sub(far * rise));
        light.assign(smoothstep(-0.012, 0.016, max(above[0]!, above[1]!)).mul(loose).mul(PRINT.shade).oneMinus());
      });
      return light;
    })();
    return { relief, lit };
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
    this.relief.dispose(); this.packed.dispose();
  }
}
