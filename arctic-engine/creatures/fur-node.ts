import { ClampToEdgeWrapping, CustomBlending, Data3DTexture, LinearFilter, MeshStandardMaterial, OneFactor, RGBAFormat, Vector3, ZeroFactor, type SkinnedMesh } from 'three';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type Node, type NodeBuilder } from 'three/webgpu';
import {
  attribute, cameraPosition, dFdx, dFdy, diffuseColor, Discard, exp, float, Fn, fract, fwidth, If, instanceIndex, int, ivec2, length, Loop, mat3, materialColor, materialNormal,
  materialRoughness, max, metalness, min, mix, modelViewMatrix, modelWorldMatrix, normalGeometry, normalize, normalView, normalWorld, output, positionGeometry, positionLocal, positionView,
  positionViewDirection, positionWorld, pow, property, reference, smoothstep, step, texture, texture3D, transpose, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Hair } from './fur.ts';
import { FUR_DIRECT_OPTICS, SNOW_LIGHT, type FurPart, type FurUniforms } from './fur-inputs.ts';
import { STRAND_TEXELS, STRAND_TILE, strandField } from './strands.ts';
import { FIBER_OPTICS, fiberAzimuthNode } from './fiber-optics.ts';

type Float = Node<'float'>;
type Vec3 = Node<'vec3'>;
type Vec4 = Node<'vec4'>;

/** Smaller versions of the cube of hair, each half as wide as the one before. */
const LEVELS = 5;
/** Room for the full cube, and beside it a column with all the others. Every cube has an edge of one texel that repeats its other side. */
const WIDE = STRAND_TEXELS + STRAND_TEXELS / 2 + 4, HIGH = STRAND_TEXELS + 2;
/** Where a version starts in the picture, in texels. */
export const levelPlace = (level: number) => (level === 0 ? [0, 0] as const : [HIGH, STRAND_TEXELS - 2 ** (1 - level) * STRAND_TEXELS + 2 * (level - 1)] as const);

/** The cube of hair with its smaller versions in one picture. Three makes no smaller versions of a cube for WebGPU, and without them hair flickers or turns to plastic from a few metres away. */
export function strandAtlas(field = strandField()): Uint8Array {
  const data = new Uint8Array(WIDE * HIGH * HIGH * 4);
  // Four values in one number, to copy them at once.
  const out = new Uint32Array(data.buffer);
  for (let level = 0, size = STRAND_TEXELS, values = field; level < LEVELS; level++) {
    const [x, y] = levelPlace(level), texels = new Uint32Array(values.buffer, values.byteOffset, size ** 3), wrap = size - 1;
    for (let k = -1; k <= size; k++) for (let j = -1; j <= size; j++) {
      const from = ((k & wrap) * size + (j & wrap)) * size, to = ((k + 1) * HIGH + y + j + 1) * WIDE + x + 1;
      out.set(texels.subarray(from, from + size), to);
      out[to - 1] = texels[from + wrap]!;
      out[to + size] = texels[from]!;
    }
    const half = size / 2, smaller = new Uint8Array(half ** 3 * 4), row = size * 4, sheet = row * size;
    for (let k = 0, o = 0; k < half; k++) for (let j = 0; j < half; j++) for (let i = 0; i < half; i++) {
      const at = 2 * (k * sheet + j * row + i * 4);
      for (let c = at; c < at + 4; c++) {
        smaller[o++] = (values[c]! + values[c + 4]! + values[c + row]! + values[c + row + 4]! + values[c + sheet]! + values[c + sheet + 4]! + values[c + sheet + row]! + values[c + sheet + row + 4]! + 4) >> 3;
      }
    }
    values = smaller;
    size = half;
  }
  return data;
}

function atlasTexture(): Data3DTexture {
  const picture = new Data3DTexture(strandAtlas(), WIDE, HIGH, HIGH);
  picture.format = RGBAFormat;
  picture.wrapS = picture.wrapT = picture.wrapR = ClampToEdgeWrapping;
  picture.magFilter = picture.minFilter = LinearFilter;
  picture.generateMipmaps = false;
  picture.needsUpdate = true;
  return picture;
}

/** What the coat hands on from its colour to its normal and its light, as in the shader of `fur-shader`. */
const seen = {
  /** Direction of the hair in view space. */
  tangent: property('vec3', 'furTangent'),
  /** 1 at the tips, 0 at the skin. */
  depth: property('float', 'furDepth'), tip: property('float', 'furTip'),
  /** Share of the light that reaches this depth, and how much passes through from behind. */
  light: property('float', 'furLight'), thin: property('float', 'furThin'),
  powder: property('float', 'furPowder'), wet: property('float', 'furWet'), shift: property('float', 'furShift'), soaked: property('float', 'furSoaked'), mass: property('float', 'furMassSeen'),
  relief: property('float', 'furRelief'), guard: property('float', 'furGuard'), far: property('float', 'furFar'),
  /** Share of hair, as against bare skin. */
  share: property('float', 'furShare'),
};

/** Light that is stopped by pale hair is mostly scattered on, not lost: the paler the hair, the lighter and warmer its shade. After Jimenez and others, "Practical realtime strategies for accurate indirect occlusion" (2016). */
const scattered = (open: Float) => {
  const c = diffuseColor.rgb, a = c.mul(2.0404).sub(0.3324), b = c.mul(-4.7951).add(0.6417), d = c.mul(2.7552).add(0.6903);
  return max(vec3(open), a.mul(open).add(b).mul(open).add(d).mul(open));
};

/** Light goes round the body by this much inside the coat. Hair in front of the sun lets this share of it through, from this wide an angle. */
const ROUND = 0.14, THROUGH = 0.75, HALO = 3;
/** At its outline the coat is a thin fringe. The sun shines through it from behind, so it looks its shadow up this many metres further out. */
const FRINGE = 0.035;
/** Snow on the side that is turned from the sun lies in the shadow of the bear itself, and throws up this share. */
const SHADED_SNOW = 0.5;
/** Diffuse light of the sky enters the hollow, clear hairs from all sides and is scattered among them until it has lost the cream that a direct look at
 * a hair shows: under clouds the coat is white, and on its shaded side it takes the blue of the sky. */
const SKY_IN_HAIR = [1.25, 1.33, 1.50] as const;

const lambert = () => diffuseColor.rgb.mul(metalness.oneMinus()).div(Math.PI);
type Direct = Parameters<PhysicalLightingModel['direct']>[0];

class FurLight extends PhysicalLightingModel {
  /** How far the coat is turned to the first light, which is the sun by day. */
  private facing?: Float;
  private readonly bare: boolean;
  private readonly bounce: Vec3;
  constructor(bare: boolean, bounce: Vec3) { super(); this.bare = bare; this.bounce = bounce; }

  override direct(data: Direct, builder: NodeBuilder) {
    const l = data.lightDirection as Vec3, color = data.lightColor as Vec3, { directDiffuse, directSpecular } = data.reflectedLight as unknown as Record<'directDiffuse' | 'directSpecular', Vec3>;
    const { share, guard, wet, tangent: t } = seen, v = positionViewDirection, n = normalView;
    if (this.bare) {
      // Eyelids, lips and pads are skin like any other.
      const diffuse = vec3(0).toVar(), specular = vec3(0).toVar();
      super.direct({ ...data, reflectedLight: { ...data.reflectedLight, directDiffuse: diffuse, directSpecular: specular } }, builder);
      directDiffuse.addAssign(diffuse.mul(share.oneMinus()));
      directSpecular.addAssign(specular.mul(share.oneMinus()));
    }
    const nl = n.dot(l).toVar();
    this.facing ??= nl;
    const tl = t.dot(l).toVar();
    // Light goes round the body a little, inside the coat.
    const wrapped = nl.add(ROUND).div(1 + ROUND).clamp(0, 1), across = tl.mul(tl).oneMinus().max(0).sqrt();
    const diffuse = wrapped.mul(mix(1, across, 0.35));
    // Grazing light travels farther through buried fibers. Reuse local
    // coat openness and depth; no extra shadow map or strand lookup.
    const grazing = nl.clamp(0, 1).oneMinus().toVar();
    const directOpen = seen.light.mul(float(1).sub(seen.depth.oneMinus().mul(seen.light.oneMinus())
      .mul(grazing.mul(grazing)).mul(mix(FUR_DIRECT_OPTICS.grazingNear, FUR_DIRECT_OPTICS.grazingFar, seen.far)))).toVar();
    // Radial agreement about the fiber axis distinguishes surface reflection
    // from forward transmission, independently of longitudinal inclination.
    const azimuth = fiberAzimuthNode(tl, t.dot(v), l.dot(v), seen.far);
    const against = pow(v.negate().dot(l).clamp(0, 1), HALO), rim = pow(n.dot(v).clamp(0, 1).oneMinus(), 2);
    const transmitted = seen.thin.mul(THROUGH).mul(mix(0.35, 1, guard)).mul(wet.mul(0.6).oneMinus()).mul(seen.powder.mul(0.8).oneMinus()).mul(against).mul(rim).mul(azimuth.transmission);
    // Reserve a bounded share of the diffuse response for direct fiber glints.
    // These are artistic amplitude budgets, not a normalized cylinder BSDF.
    const primaryWeight = mix(mix(FIBER_OPTICS.dryUnder, FIBER_OPTICS.dryGuard, guard),
      seen.mass.clamp(0, 1).mul(mix(FIBER_OPTICS.wetMinimum, FIBER_OPTICS.wetMaximum, seen.soaked.clamp(0, 1))), wet).toVar();
    const reserve = primaryWeight.add(FIBER_OPTICS.secondary).mul(seen.powder.mul(0.75).oneMinus());
    directDiffuse.addAssign(color.mul(share).mul(mix(scattered(directOpen).mul(diffuse), vec3(1), transmitted)).mul(reserve.oneMinus()).mul(lambert()));
    // Two directional lobes: broader underfur, more defined guard hair.
    const half = l.add(v).toVar(), reach = half.dot(half).toVar(), h = half.div(reach.max(1e-6).sqrt()).toVar(), shift = seen.shift.mul(0.20);
    const lobe = (tangent: Vec3, power: Float) => {
      const th = tangent.dot(h).toVar();
      return smoothstep(-1, 0, th).mul(pow(th.mul(th).oneMinus().max(1e-6), power.mul(0.5)));
    };
    // Broaden subpixel directional glints and compensate peak amplitude
    // approximately for the wider lobe. Keep close-up response unchanged.
    const nearPower = mix(mix(16, 36, guard), 70, wet).toVar();
    const primaryPower = mix(nearPower, mix(FUR_DIRECT_OPTICS.farDryPower, FUR_DIRECT_OPTICS.farWetPower, wet), seen.far).toVar();
    const primaryScale = primaryPower.div(nearPower).sqrt();
    const first = lobe(normalize(t.sub(n.mul(shift.add(0.10)))), primaryPower), second = lobe(normalize(t.add(n.mul(shift.add(0.16)))), float(10));
    const shine = vec3(primaryWeight).mul(first).mul(primaryScale).mul(azimuth.reflection)
      .add(diffuseColor.rgb.mul(FIBER_OPTICS.secondary).mul(second).mul(azimuth.internal));
    directSpecular.addAssign(color.mul(share).mul(nl.mul(1.4).add(0.25).clamp(0, 1)).mul(directOpen).mul(step(1e-6, reach)).mul(shine).mul(seen.powder.mul(0.75).oneMinus()));
  }

  override indirect(builder: NodeBuilder) {
    super.indirect(builder);
    const { reflectedLight, irradiance } = (builder as unknown as { context: { reflectedLight: Record<'indirectDiffuse' | 'indirectSpecular', Vec3>; irradiance: Vec3 } }).context, { share, guard } = seen;
    reflectedLight.indirectDiffuse.mulAssign(mix(vec3(1), scattered(mix(mix(0.64, 0.84, seen.far), 1, seen.depth.add(seen.tip).mul(0.5)).mul(seen.light.mul(0.5).add(0.5))).mul(vec3(...SKY_IN_HAIR)), share));
    // Sunlit snow fills the half of the view below the horizon: an upright flank sees half as much of it as the belly. The sky light does not know about the ground.
    const down = normalWorld.y.mul(-0.5).add(0.5);
    reflectedLight.indirectDiffuse.addAssign(this.bounce.mul(this.facing ? mix(SHADED_SNOW, 1.1, smoothstep(-0.6, 0.5, this.facing)) : float(1)).mul(down).mul(scattered(mix(0.35, 1, seen.light))).mul(lambert()).mul(share));
    reflectedLight.indirectSpecular.mulAssign(mix(1, mix(mix(mix(0.12, 0.38, guard), 0.85, seen.soaked), 0.08, seen.powder), share));
    // A film of water on the hair mirrors the sky where one looks along it.
    const graze = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus();
    reflectedLight.indirectSpecular.addAssign(irradiance.div(Math.PI).mul(share).mul(seen.wet).mul(seen.mass).mul(mix(0.5, 1, seen.soaked)).mul(graze.mul(graze).mul(graze).mul(0.32).add(0.012)).mul(seen.powder.oneMinus()));
  }
}

class FurNodeMaterial extends MeshStandardNodeMaterial {
  bare = false;
  bounce: Vec3 = vec3(0);
  override setupLightingModel() { return new FurLight(this.bare, this.bounce); }
}

/** How a skinned mesh turns its surface at a point: Three hands on only the position and the normal. */
function skinTurn(mesh: SkinnedMesh) {
  const { skeleton } = mesh;
  if (!skeleton.boneTexture) skeleton.computeBoneTexture();
  const bones = texture(skeleton.boneTexture!), wide = skeleton.boneTexture!.image.width as number;
  const index = attribute<'uvec4'>('skinIndex', 'uvec4'), weight = attribute<'vec4'>('skinWeight', 'vec4');
  const bone = (i: Node<'uint'>) => {
    const first = int(i).mul(4).toVar(), at = (c: number) => bones.load(ivec2(first.mod(wide).add(c), first.div(wide))).xyz as Vec3;
    return mat3(at(0), at(1), at(2));
  };
  // Bones and bind matrices only turn and scale evenly, so their upper parts do.
  const turned = Fn(() => {
    const sum = bone(index.x).mul(weight.x).add(bone(index.y).mul(weight.y)).add(bone(index.z).mul(weight.z)).add(bone(index.w).mul(weight.w));
    return mat3(reference('bindMatrixInverse', 'mat4', mesh) as never).mul(sum as never).mul(mat3(reference('bindMatrix', 'mat4', mesh) as never));
  });
  return turned() as unknown as Node<'mat3'>;
}

/** The longest guard hairs reach this much further than the coat; the hair bends over towards its tip; the coat throws its shadow from this share of its height. */
const GUARD = 1.3, BEND = 1.4, SHADE = 0.6;
/** Large locks, sleek places and strings of wet hair repeat the tufts at these scales. */
const LOCK = 0.33, PATCH = 0.13, WET = 0.55, WET_STEP = 0.017;
/** Fine wisps repeat the hairs at this scale, drawn out over eight looks this far apart, in metres. Further apart than a hair is thick, the looks would show as beads on a string. */
const HAIR = 0.5, HAIR_STEP = 0.0019;

/** The coat for WebGPU, with the same recipe as `fur-shader`. Keep the two alike. */
export function nodeHair(): Hair {
  const strands = atlasTexture();
  const layers = uniform(1), wetness = uniform(0), line = uniform(0), snow = uniform(0), coatSnow = uniform(0), bounce = uniform(1), ground = uniform(SNOW_LIGHT.clone()), sea = uniform(new Vector3()), lap = uniform(0);
  // Two regional guide vectors, bound once. GPU vertex evaluation performs
  // local projection, wet/snow attenuation and root-anchored interpolation.
  const shortMotion = uniform(new Vector3()), longMotion = uniform(new Vector3()), motionDetail = uniform(0);
  const uniforms = {
    uStrands: { value: strands }, uLayers: layers, uWet: wetness, uWetLine: line, uSnow: snow, uCoatSnow: coatSnow, uBounce: bounce, uGround: ground, uSea: sea, uLap: lap,
  } as unknown as FurUniforms;

  /** One version of the cube of hair. */
  const cube = (root: Vec3, level: Float) => {
    const size = level.negate().exp2().mul(STRAND_TEXELS).toVar(), small = step(0.5, level);
    const place = vec3(small.mul(HIGH), small.mul(size.mul(-2).add(STRAND_TEXELS).add(level.sub(1).mul(2))), 0);
    return texture3D(strands, fract(root).mul(size).add(place).add(1).div(vec3(WIDE, HIGH, HIGH))).level(float(0)) as unknown as Vec4;
  };
  /** The hair at a place, `detail` being the version for a scale of 1. */
  const strand = (root: Vec3, detail: Float, scale = 1) => {
    const level = detail.add(Math.log2(scale)).clamp(0, LEVELS - 1).toVar(), first = level.floor().min(LEVELS - 2).toVar();
    return mix(cube(root, first), cube(root, first.add(1)), level.sub(first)).toVar();
  };

  const material = (source: MeshStandardMaterial, part: FurPart, soft: boolean, steps: number, mesh: SkinnedMesh) => {
    const m = new FurNodeMaterial(), shell = part === 'shell', lock = part === 'lock', skin = part === 'skin';
    MeshStandardMaterial.prototype.copy.call(m, source);
    m.alphaTest = 0;
    // Only fiber-only materials replace the authored roughness scalar.
    // The skin's materialRoughness must still include its original scalar/map.
    if (!skin) m.roughness = 1;
    m.bare = skin;
    m.bounce = (ground as unknown as Vec3).mul(bounce);
    if (soft) {
      m.alphaToCoverage = true;
      // The alpha of a pixel only says how much of it is hair; the picture itself stays opaque.
      Object.assign(m, { blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
    }
    if (shell) m.normalMap = null;

    // Vertices.
    const turn = mesh.isSkinnedMesh ? skinTurn(mesh) : null, turned = (v: Vec3) => (turn ? turn.mul(v) as unknown as Vec3 : v);
    const furLock = lock ? attribute<'vec2'>('furLock', 'vec2') : vec2(0), groom = attribute<'vec2'>('uv2', 'vec2');
    const hair = lock ? vec3(0) : vec3(attribute<'vec2'>('uv1', 'vec2'), groom.x), rest = lock ? float(0) : hair.dot(normalGeometry).max(0);
    const wetAt = wetness.mul(smoothstep(line.sub(0.04), line.add(0.05), positionGeometry.y).oneMinus());
    // Wet hair loses its loft.
    const standAt = rest.mul(wetAt.mul(0.35).oneMinus()).mul(GUARD), flowAt = hair.sub(normalGeometry.mul(rest)).mul(1.1);
    const layerAt = shell ? float(instanceIndex).div(layers).oneMinus() : float(lock ? 1 : 0);
    let moved: Vec3, along: Vec3;
    if (shell) {
      // A little further out, because the simplified skin that the layers follow cuts through the real one here and there.
      moved = normalGeometry.mul(standAt.mul(layerAt).add(smoothstep(0.002, 0.006, standAt).mul(0.0025))).add(flowAt.mul(pow(layerAt, BEND)));
      along = normalGeometry.mul(standAt).add(flowAt.mul(BEND).mul(pow(layerAt, BEND - 1)));
      // Restrict motion to the tangent plane and to existing groom length.
      // Root is stationary; the slope is the matching derivative at each layer.
      const guide = mix(shortMotion, longMotion, smoothstep(0.006, 0.025, rest));
      const tangent = guide.sub(normalGeometry.mul(guide.dot(normalGeometry)));
      const burden = wetAt.mul(0.45).oneMinus().mul(coatSnow.mul(0.2).oneMinus());
      const sway = tangent.mul(standAt).mul(burden).mul(motionDetail);
      moved = moved.add(sway.mul(layerAt.mul(layerAt)));
      along = along.add(sway.mul(layerAt).mul(2));
    } else {
      // Loose tufts stick to the wet body. The skin is lowered under its coat, because the simplified skin that the layers follow lies deeper here and there.
      moved = normalGeometry.mul(lock ? wetAt.mul(-0.022).mul(smoothstep(0, 0.6, furLock.x)) : min(standAt.mul(0.4), 0.010).mul(step(0.5, layers)).negate());
      along = normalGeometry.mul(standAt).add(flowAt.mul(1.3));
    }
    m.positionNode = positionLocal.add(turned(moved));
    // The shadow of a skin with its coat, without the layers: the skin, moved out to where most hair ends.
    if (skin) m.castShadowPositionNode = positionLocal.add(turned(normalGeometry.mul(rest.mul(SHADE))));
    const buried = lock ? float(0.03) : standAt.mul(float(SHADE / GUARD).sub(layerAt).max(0));
    // Deeper layers look their shadow up out where the coat throws it, or they would lie in that of their own coat.
    const outwards = normalize(mat3(modelWorldMatrix as never).mul(turned(normalGeometry)) as unknown as Vec3).toVar();
    const edge = pow(outwards.dot(normalize(cameraPosition.sub(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz))).abs().oneMinus(), 2);
    // Smoothed edges take a pixel's values from its middle, even where that lies outside a narrow triangle, and then look the shadow up in the wrong place:
    // bright dots in the shade. Taken from the covered part of the pixel they are right.
    m.receivedShadowPositionNode = varying(positionWorld.add(outwards.mul(skin ? buried : buried.add(edge.mul(FRINGE))))).setInterpolation('perspective', 'centroid');
    const root = varying(positionGeometry), restNormal = varying(normalGeometry), flow = varying(flowAt), stand = varying(standAt), layer = varying(layerAt), clumping = varying(lock ? float(0.5) : groom.y).clamp(0, 1), wet = varying(wetAt);
    const lockAt = varying(furLock), hairSeen = varying(mat3(modelViewMatrix as never).mul(turned(along)) as unknown as Vec3);
    const eyeAway = transpose(mat3(modelWorldMatrix as never)).mul(cameraPosition.sub(modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz)) as unknown as Vec3;
    const eye = varying(turn ? transpose(turn).mul(eyeAway) as unknown as Vec3 : eyeAway);
    // Metres under the water. Small waves lap up and down the coat, so the water does not cut the body off along a straight line.
    const sunk = varying(sea.x.add(sea.y.mul(positionWorld.x)).add(sea.z.mul(positionWorld.z)).sub(positionWorld.y)
      .add(positionWorld.x.mul(17).add(positionWorld.z.mul(11)).sub(lap.mul(3.1)).sin().mul(0.013))
      .add(positionWorld.z.mul(29).sub(positionWorld.x.mul(13)).sub(lap.mul(4.3)).sin().mul(0.008)));

    m.colorNode = Fn(() => {
      const color = vec3(materialColor.rgb).toVar(), alpha = float(1).toVar();
      seen.wet.assign(wet);
      seen.powder.assign(0);
      seen.relief.assign(0);
      // Skin/fur partition is based on the dry authored groom. Wet loft
      // changes coverage but must not turn a short-haired region into skin.
      // Match the existing dark-anatomy exclusion in the shell pass.
      const skinShare = smoothstep(0.0004, 0.003, stand.div(wet.mul(0.35).oneMinus()))
        .mul(smoothstep(0.12, 0.40, color.r));
      seen.share.assign(lock ? 1 : skin ? skinShare : smoothstep(0.0004, 0.003, stand));
      const tone = float(0.5).toVar(), at = root.div(STRAND_TILE).toVar();
      // At the outline a pixel covers a long but narrow strip of the coat. Judged by its width, single hairs stay visible there.
      const pixel = min(length(dFdx(at)), length(dFdy(at))).mul(2).toVar(), detail = pixel.mul(STRAND_TEXELS / 2).max(1e-6).log2().toVar();
      // From afar the gaps between hairs are too fine to look dark.
      const far = seen.far;
      far.assign(smoothstep(0.0008, 0.0064, pixel.mul(STRAND_TILE)));
      const dry = stand.div(wet.mul(0.35).oneMinus()).toVar();
      if (lock) {
        // Softened by hand: the picture's own edge is one texel wide.
        const length1 = lockAt.x.toVar(), a = (source.map ? texture(source.map).a : float(1)).toVar();
        const near = a.sub(0.42).div(fwidth(a).clamp(0.02, 0.4)).add(0.5).clamp(0, 1);
        // Small in the picture, a tuft is many hairs and gaps in one pixel, and `a` is already the share of hair among them. Cut at a threshold it would
        // fall apart into single bright dots along the outline; as it is, it stays a thin veil that the sun shines through.
        alpha.assign(mix(near, a.mul(1.3).clamp(0, 1), far).mul(smoothstep(0, 0.2, length1)));
        // The ends thin out into the air.
        alpha.mulAssign(far.mul(0.75).mul(smoothstep(0.45, 1, length1)).oneMinus());
        const px = dFdx(positionView).toVar(), py = dFdy(positionView).toVar(), u = uv().x, ux = dFdx(u), uy = dFdy(u), vx = dFdx(length1), vy = dFdy(length1);
        seen.tangent.assign(normalize(py.mul(ux).sub(px.mul(uy)).mul(ux.mul(vy).sub(uy.mul(vx)).add(1e-12).sign()).add(1e-9)));
        // A card seen along its edge is a sliver narrower than a pixel, which the samples of the picture hit or miss.
        alpha.mulAssign(mix(1, smoothstep(0.04, 0.32, normalize(px.cross(py)).dot(positionViewDirection).abs()), far));
        tone.assign(strand(at.mul(LOCK), detail, LOCK).a);
        // A lock that shows low in the coat lies where the hair around it is short.
        seen.depth.assign(lockAt.y.div(GUARD).clamp(0.32, 1));
        seen.tip.assign(length1.max(0.5));
        seen.thin.assign(length1);
      } else {
        seen.tangent.assign(normalize(hairSeen.add(1e-9)));
        const n = normalize(restNormal).toVar(), v = normalize(eye).toVar(), facing = n.dot(v).toVar();
        if (shell) {
          // Bare roots must not draw coincident shells over eyes, lips or pads.
          Discard(stand.lessThanEqual(0.0004));
          const long = smoothstep(0.006, 0.020, dry).toVar(), clump = long.mul(mix(clumping.mul(0.6), 0.55, wet)).toVar();
          const underHeight = mix(0.52, 0.38, long).toVar(), underDensity = mix(0.96, 0.86, long).toVar();
          // Large locks: the same tufts several times wider, drawn out along the hair.
          const bend = flow.mul(LOCK * 0.4 / STRAND_TILE).toVar(), ahead = strand(at.mul(LOCK).add(bend), detail, LOCK), behind = strand(at.mul(LOCK).sub(bend), detail, LOCK);
          const middle = ahead.b.oneMinus().mul(behind.b.oneMinus()).oneMinus();
          // Wet hair sticks together in long points.
          const parted = mix(clumping.mul(0.4).add(0.32), 0.55, wet).mul(long).toVar(), top = parted.mul(smoothstep(0.1, 0.95, middle).oneMinus()).oneMinus().toVar();
          // Between this layer and the next one further in, the eye passes over the roots of other hairs. Looking for those too makes a few layers look like many.
          const looks = far.greaterThan(0.85).select(int(1), int(steps)).toVar(), stride = float(1).div(layers.mul(float(looks))).toVar();
          const inward = flow.mul(BEND).mul(pow(layer.max(1e-6), BEND - 1)).add(n.mul(facing).sub(v).mul(stand).div(facing.max(0.3))).mul(stride).div(STRAND_TILE).toVar();
          // The layers of short hair lie too close together to draw a hair out to its length.
          inward.addAssign(flow.div(length(flow).add(1e-5)).mul(long.oneMinus()).mul(0.0011 / STRAND_TILE));
          // Looking along the coat, the longest of many hairs decides how far it reaches.
          const grazing = smoothstep(0, 0.5, facing).oneMinus().mul(0.9).toVar();
          const cover = float(0).toVar(), hit = layer.sub(float(1).div(layers)).toVar(), reached = float(1).toVar(), place = at.add(inward.mul(0.5)).toVar();
          Loop(looks, ({ i }) => {
            const h = layer.sub(float(i).add(0.5).mul(stride)).toVar(), s = strand(place, detail), limit = clump.mul(s.b.oneMinus()).oneMinus().toVar();
            const mean = s.r.mul(limit).toVar(), uneven = s.g.sub(s.r.mul(s.r)).max(0).sqrt().mul(limit).toVar();
            const guard = mean.add(grazing.mul(uneven)).mul(top).sub(h).div(uneven.mul(top).mul(2.2).add(0.06)).add(0.5).clamp(0, 1);
            // A dense undercoat fills gaps between sparse guard hairs without following their deep partings.
            const under = underHeight.add(s.r.sub(0.5).mul(0.12)).toVar(), a = max(guard, underDensity.mul(smoothstep(under.sub(0.10), under.add(0.10), h).oneMinus())).toVar();
            If(a.greaterThan(cover), () => { cover.assign(a); hit.assign(h); tone.assign(s.a); reached.assign(max(mean.mul(top), under)); });
            place.addAssign(inward);
          });
          Discard(cover.lessThan(0.02));
          seen.depth.assign(hit.clamp(0, 1));
          seen.thin.assign(seen.depth);
          seen.tip.assign(hit.div(mix(0.5, reached, 0.5).max(0.05)).clamp(0, 1));
          // Single hairs stand out by their length; from afar they are one surface.
          tone.assign(mix(tone, ahead.a.add(behind.a).mul(0.5), 0.5).add(reached.sub(top.mul(0.5)).mul(far.oneMinus()).mul(1.2)));
          seen.relief.assign(behind.b.sub(ahead.b).mul(parted));
          // No hair grows on dark skin, such as the lips and the pads.
          alpha.assign(cover.mul(seen.share).mul(smoothstep(0.12, 0.40, color.r)));
        } else {
          // Short hair hides its skin only in part, so there the skin has to look like hair. Without layers it is all there is to see.
          seen.depth.assign(layers.lessThan(0.5).select(float(1), mix(mix(0.6, 0.3, wet), mix(0.6, 0.15, smoothstep(0.1, 0.5, facing)), smoothstep(0.004, 0.012, stand))));
          seen.thin.assign(0);
          seen.tip.assign(seen.depth);
        }
      }
      if (!soft && !skin) Discard(alpha.lessThan(0.5));

      const mass = float(0.72).toVar(), broad = float(0).toVar(), locks = float(0.72).toVar();
      if (!lock && source.aoMap) {
        // From the distance of the game camera only broad locks are left to see. The model brings them, in the shade between the hairs.
        broad.assign(far.mul(smoothstep(0.004, 0.016, dry)));
        locks.assign(smoothstep(0.50, 1, texture(source.aoMap).r));
        mass.assign(mix(mass, locks, broad));
      }
      // Water lays most of the coat flat: the shade between the broad locks fades, and only here and there does the hair part into strings.
      mass.assign(mix(mass, 0.80, wet.mul(0.6)));
      const strings = vec3(1, 0, 0.5).toVar(), wisp = float(0).toVar();
      if (!lock) If(far.lessThan(0.95), () => {
        // Up close the coat is made of single hairs. The same hair looked for at a few places along its way becomes a line.
        const way = flow.div(length(flow).add(1e-5)).mul(HAIR_STEP / STRAND_TILE * HAIR).toVar(), from = at.mul(HAIR).toVar(), level = detail.add(Math.log2(HAIR)).clamp(0, LEVELS - 1).round().toVar();
        const sum = [3.5, 2.5, 1.5, 0.5, -0.5, -1.5, -2.5, -3.5].map((k) => cube(from.add(way.mul(k)), level).r).reduce((a, b) => a.add(b) as typeof a);
        wisp.assign(sum.mul(0.125).sub(0.55).mul(9).clamp(-1, 1).mul(far.oneMinus()).mul(seen.share));
      });
      If(wet.greaterThan(0.01).or(seen.share.greaterThan(0.5)), () => {
        // Hair hangs together in strings: 1 on a string, 0 in the parting between two; the slope along the hair; a shade per string.
        const way = flow.div(length(flow).max(0.004)).mul(WET_STEP / STRAND_TILE * WET).toVar(), wetRoot = at.mul(WET).toVar();
        const [a, b, c, d] = [1.5, 0.5, -0.5, -1.5].map((k) => strand(wetRoot.add(way.mul(k)), detail, WET)) as unknown as [Vec4, Vec4, Vec4, Vec4], sum = a.add(b).add(c).add(d).mul(0.25).toVar();
        const hung = vec3(smoothstep(0.10, 0.62, sum.b), c.b.add(d.b).sub(a.b).sub(b.b).mul(0.5), sum.a);
        // Dry, they are loose wisps that only catch the light a little differently.
        const loose = smoothstep(0.001, 0.008, length(flow).add(stand)).toVar();
        if (!lock) { wisp.addAssign(hung.x.sub(0.6).mul(1.3).mul(loose)); seen.relief.addAssign(hung.y.mul(0.5).mul(loose).mul(wet.oneMinus())); }
        strings.assign(mix(strings, hung, wet.mul(loose)));
        const sleek = wet.mul(mix(0.05, 0.35, smoothstep(0.25, 0.75, strand(at.mul(PATCH).add(0.37), detail, PATCH).b)));
        strings.assign(mix(strings, vec3(0.85, 0, strings.z), sleek));
        seen.relief.assign(seen.relief.mul(wet.mul(0.6).oneMinus()).add(strings.y.mul(1.8)));
        tone.assign(mix(tone, strings.z, wet.mul(0.6)));
      });
      // From afar the wet strings are these locks, drawn together.
      strings.x.assign(mix(strings.x, smoothstep(0.05, 0.95, mass), broad.mul(0.6)));
      wisp.assign(wisp.clamp(-1, 1));
      seen.shift.assign(tone.sub(0.5).add(wisp.mul(0.25)).clamp(-0.5, 0.5));
      seen.guard.assign(smoothstep(0.48, 0.88, seen.depth));
      // Only the backs of the wet strings shine; a thin wet tuft has little surface to shine with.
      seen.mass.assign(lock ? 0.15 : mass.mul(mix(1, strings.x.mul(strings.x), wet)));
      // Dense undercoat is warmer and more scattering than translucent guard tips.
      const optical = seen.depth.oneMinus().mul(mix(1.35, 0.65, far)), { share } = seen;
      seen.light.assign(mix(1, mix(0.32, 1, exp(optical.negate())), share).mul(mix(0.66, 1.11, mass)).mul(wisp.mul(0.34).add(0.96)).clamp(0, 1));
      // Painted colour may be strong; hair scatters light until only a hint of it is left.
      color.assign(mix(color, vec3(1, 0.97, 0.91).mul(max(color.r, max(color.g, color.b))), share.mul(0.6)));
      // Hair is warm at the root and pale at the tip, and no two tufts have quite the same colour.
      const tint = mix(vec3(0.94, 0.905, 0.845), vec3(0.98, 0.965, 0.935), mix(seen.guard, seen.tip, 0.35)).mul(seen.shift.mul(0.08).mul(far.mul(0.65).oneMinus()).add(0.96));
      color.mulAssign(mix(vec3(1), tint.mul(mix(vec3(1), mix(vec3(0.70, 0.69, 0.67), vec3(1.10, 1.09, 1.07), strings.x), wet)), share));
      // Bare skin gets as dark as the wet hair around it, or it shows as a pale ring around the eyes.
      color.mulAssign(mix(vec3(1), vec3(0.78, 0.75, 0.70), wet.mul(share.oneMinus())));
      // Just above the water the coat is soaked, and a little darker still. The band stays narrow, and a swimming polar bear stays nearly white. Water climbs a little further along one lock than along the next; more than a little looks like stripes.
      const string = mix(strings.x, locks.mul(0.3).add(0.35), broad).toVar(), climb = mix(0.080, 0.045, string);
      seen.soaked.assign(wet.mul(smoothstep(climb.negate(), -0.01, sunk)));
      // Out of the water it drains downwards: legs and belly stay soaked the longest.
      seen.soaked.assign(max(seen.soaked, wet.mul(wet).mul(wet).mul(0.35).mul(smoothstep(0.22, 0.52, root.y.add(string.mul(0.14))).oneMinus())));
      color.mulAssign(wet.mul(0.04).oneMinus().mul(mix(vec3(1), vec3(0.78, 0.78, 0.76), seen.soaked)));
      // One retained-powder mask drives reflectance and optical response.
      // Card normals are not anatomical normals: use a conservative height
      // proxy and the existing coverage/tip coordinate for loose locks.
      const exposed = lock ? float(0.55) : smoothstep(0.15, 0.75, normalize(restNormal).y);
      const pale = lock ? smoothstep(0.42, 0.90, alpha) : skin ? float(1) : smoothstep(0.12, 0.40, materialColor.r);
      const tip = lock ? lockAt.x.clamp(0, 1) : seen.tip;
      const patchTone = mix(tone, 0.5, far);
      const paws = snow.mul(smoothstep(0.02, 0.17, root.y).oneMinus()).mul(smoothstep(0.55, 0.95, tip)).mul(smoothstep(0.40, 0.75, patchTone));
      const upper = coatSnow.mul(exposed).mul(smoothstep(0.17, 0.36, root.y)).mul(smoothstep(0.35, 0.85, tip)).mul(smoothstep(0.40, 0.72, patchTone));
      seen.powder.assign(paws.mul(0.9).add(upper.mul(0.75)).mul(share).mul(pale).mul(wet.oneMinus()).clamp(0, 0.9));
      color.assign(mix(color, vec3(0.93, 0.96, 1), seen.powder));
      return vec4(color, alpha);
    })();
    // The authored roughness stays where no hair grows, as on the muzzle and the pads.
    m.roughnessNode = mix(materialRoughness, mix(mix(mix(0.94, 0.72, seen.guard).add(seen.shift.mul(0.08)), mix(0.58, 0.40, seen.soaked), seen.wet).clamp(0.38, 1), 0.98, seen.powder), seen.share);
    // Locks lie over one another like shingles: their ends turn down towards the tip, their backs towards the root.
    if (!lock) m.normalNode = Fn(() => {
      const n = vec3(materialNormal as unknown as Vec3).toVar();
      return normalize(n.add(seen.tangent.sub(n.mul(seen.tangent.dot(n))).mul(seen.relief).mul(seen.share).mul(mix(0.9, 0.7, seen.wet))));
    })();
    // Light is lost on its way through the water. The film that laps over the hair has the colour of the sea around it, as bright as the light on the bear; deeper down it gets dark.
    m.outputNode = Fn(() => {
      const c = output.rgb.toVar(), deep = sunk.max(0).toVar(), lit = c.dot(vec3(2, 5, 1)).clamp(0.02, 1);
      const sea = mix(vec3(0.002, 0.028, 0.050), vec3(0.040, 0.150, 0.205), exp(deep.mul(-40))).mul(lit);
      const below = mix(sea, c.mul(vec3(0.28, 0.50, 0.56)), exp(deep.mul(-13)).mul(0.7));
      return vec4(mix(c, below, smoothstep(-0.012, 0.010, sunk)), output.a);
    })();
    return m;
  };
  return { pipeline: 'webgpu-tsl', uniforms, strands, material,
    motion(sample) {
      shortMotion.value.set(sample?.short[0] ?? 0, 0, sample?.short[1] ?? 0);
      longMotion.value.set(sample?.long[0] ?? 0, 0, sample?.long[1] ?? 0);
    },
    motionDetail(scale) { motionDetail.value = scale; },
  };
}
