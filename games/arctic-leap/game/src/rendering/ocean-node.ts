import { HdrTargetAccounting } from './hdr-target-accounting';
import { Color, HalfFloatType, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Vector2, Vector3, Vector4, WebGPUCoordinateSystem, type BufferGeometry, type Object3D, type Scene } from 'three';
import { MeshBasicNodeMaterial, RenderTarget, type Node, type WebGPURenderer } from 'three/webgpu';
import {
  cameraPosition, dFdx, dFdy, exp, exp2, float, floor, Fn, fract, If, length, max, min, mix, modelPosition, modelWorldMatrix, normalize, positionGeometry, positionWorld, pow, reflect, sin,
  smoothstep, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Course, FloePose } from '../simulation/course';
import type { Vec3 } from '../simulation/math';
import type { GameState } from '../simulation/simulation';
import { DAYLIGHT, type LightProfile, type Radiance } from './light';
import { horizonNode } from './horizon-node';
import { floeDistanceNode } from './floe-distance-node';
import { foamTexture } from './foam-texture';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { Patches, rippleTexture } from './ocean';
import { clipBelow, intoMirror } from '../../../../../arctic-engine/water/mirror-camera.ts';
import { oceanSurfaceHeightNode, oceanFadedSwellNode } from './ocean-surface-node';
import { GLITTER, MOON_PATH, OCEAN, waterLight } from './ocean-palette';
import type { Quality } from './quality';
import { daylightHazeNode } from './shaders/atmosphere';
import { valueNoise2D } from '../../../../../arctic-engine/tsl/value-noise.ts';
import { WaterCompute } from './water-compute';
import { daylightRadianceNode } from './webgpu-lighting';
import { SWELL_COMPONENTS } from './water-surface';
import { createTslSpectralBands, type TslSpectralBands } from '../../../../../arctic-engine/water/ocean-tsl-fft.ts';
import { SEA_STATES, type OceanWind } from '../../../../../arctic-engine/water/ocean-spectrum.ts';

type Float = Node<'float'>;
type Vec2 = Node<'vec2'>;

/** Width of the smooth transition in normalized texture space: at least four
 * texels, with a small resolution-independent floor and a bounded tiny-target case. */
export function reflectionEdgeWidth(size: number): number {
  return Math.min(0.05, Math.max(0.01, 4 / Math.max(1, size)));
}

/** Evaluate coverage before clamping the lookup coordinate. Outside the mirror
 * there is no scene information; fade to sky instead of stretching edge texels. */
export function reflectionEdgeCoverageNode(uv: Vec2, w: Float, width: Vec2) {
  const margin = min(uv, uv.oneMinus());
  const edge = smoothstep(vec2(0), width, margin);
  return edge.x.mul(edge.y).mul(w.greaterThan(0.0001).select(float(1), float(0)));
}

/** Candidate filter policy using the existing unresolved-wave slope sigma.
 * This is a bounded mip bias, not a calibrated roughness-to-BRDF convolution.
 * At the minimum sigma preserve the previous 0.4 bias and edge width. */
const REFLECTION_SIGMA_MIN = 0.10, REFLECTION_SIGMA_MAX = 0.20;
/** Share of the sway of unresolved waves, and of rings that the bear makes, that a pixel blurs the reflection by. Close to the camera one ripple
 * throws the reflection far to the side, so a sharp image would be torn into dark specks there. */
const WAVE_BLUR = { near: 1.6, far: 0.25 } as const;
const REFLECTION_BASE_BIAS = 0.4, REFLECTION_EXTRA_BIAS = 1;

/** CPU witness of the node policy; no renderer or allocation required. */
export function reflectionFilter(sigma: number) {
  const t = Number.isFinite(sigma) ? Math.min(1, Math.max(0,
    (sigma - REFLECTION_SIGMA_MIN) / (REFLECTION_SIGMA_MAX - REFLECTION_SIGMA_MIN))) : 0;
  return { bias: REFLECTION_BASE_BIAS + REFLECTION_EXTRA_BIAS * t, edgeScale: 1 + t };
}

export function reflectionFilterNode(sigma: Float) {
  const t = sigma.sub(REFLECTION_SIGMA_MIN).div(REFLECTION_SIGMA_MAX - REFLECTION_SIGMA_MIN).clamp(0, 1).toVar();
  return { bias: t.mul(REFLECTION_EXTRA_BIAS).add(REFLECTION_BASE_BIAS), edgeScale: t.add(1) };
}

// The ocean geometry starts at world y=0. Radial attenuation never increases the
// sum of the wave amplitudes; include a small numerical guard for GPU arithmetic.
const WATER_BOUND = SWELL_COMPONENTS.reduce((sum, wave) => sum + Math.abs(wave.amplitude), 0) + 0.001;

/** A perspective frustum is the convex hull of its eight corners. If every
 * corner is strictly on one side of the entire displaced water slab, no water
 * fragment can see the mirror. Unknown/nonfinite projections fail open. */
export function waterMayBeVisible(camera: PerspectiveCamera, corner: Vector3): boolean {
  camera.updateWorldMatrix(true, false);
  const near = camera.coordinateSystem === WebGPUCoordinateSystem ? 0 : -1;
  let above = true, below = true;
  for (const z of [near, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) {
    corner.set(x, y, z).unproject(camera);
    if (!Number.isFinite(corner.x) || !Number.isFinite(corner.y) || !Number.isFinite(corner.z)) return true;
    above &&= corner.y > WATER_BOUND;
    below &&= corner.y < -WATER_BOUND;
    if (!above && !below) return true;
  }
  return !above && !below;
}

/** Where the wind blows to. */
const WIND = [Math.sin(1.1), Math.cos(1.1)] as const;
/** Direction at this angle from the wind, as in the shader of `ocean`. */
const along = (angle: number) => vec2(Math.sin(1.1 + angle), Math.cos(1.1 + angle));

/** Wind waves run up to this many radians to each side of the wind. In a fjord the sea is short: no crest is much longer than the way to the next one,
 * and from a low camera long ones would lie on the water as parallel stripes. */
const SPREAD = 1.9;

/** The mirror image is wider than the picture by this factor, and has as many more columns: waves near the sides of the picture reflect what stands beyond them. */
export const MIRROR_WIDER = 1.14;
/** Metres above the water from which things are in the mirror image, so that no waterline shows. */
const ABOVE = 0.01;

/**
 * The water for WebGPU, by day and by night: swell, wind waves, foam, mirror image, and water that moves by itself around the bear.
 * It began as the recipe of `Ocean` and shares its swell and palette with it. Everything that the picture of the water needs is here; it changes nothing in the scene but `mesh`.
 */
export class NodeOcean {
  readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly patches: Patches;
  private readonly ripples = rippleTexture(256, SPREAD, 3);
  private readonly lace = foamTexture();
  /** Null only where nothing can compute, as in a test. */
  private readonly interactive: WaterCompute | null;
  /** Renderer-session-owned spectral microfacet detail; never changes the support height. */
  private readonly spectral: TslSpectralBands | null;
  private readonly time = uniform(0);
  /** Place of every floe, with the cosine and sine of its turn. */
  readonly floes: readonly Vector4[];
  private readonly swimmer = uniform(new Vector4());
  private readonly mirror: RenderTarget | null;
  private readonly mirrorAccounting: HdrTargetAccounting | null;
  get targetAccounting() { return this.mirrorAccounting?.report() ?? null; }
  private readonly eye = new PerspectiveCamera();
  private readonly mirrorMatrix = uniform(new Matrix4());
  // Only a successfully submitted, correctly clipped image may contribute to the water.
  private readonly mirrorValid = uniform(0);
  private readonly mirrorEdgeWidth = uniform(new Vector2(reflectionEdgeWidth(1), reflectionEdgeWidth(1)));
  /** Size of the mirror image in pixels. */
  private readonly mirrorSize = uniform(new Vector2(1, 1));
  private readonly previousClear = new Color();
  private passes = 0;
  private skipped = 0;
  private offscreen = 0;
  private readonly frustumCorner = new Vector3();

  constructor(course: Course, private readonly quality: Quality, geometry: BufferGeometry, light: LightProfile = DAYLIGHT, compute?: NativeCompute,
    /** Northern lights in a direction, for the water to mirror. */
    northern: ((direction: Node<'vec3'>) => Node<'vec3'>) | null = null) {
    this.spectral = compute ? createTslSpectralBands(compute, 'ocean-spectral', course.seed >>> 0, SEA_STATES.rough) : null;
    this.interactive = compute ? new WaterCompute(compute, course, this.spectral ?? undefined) : null;
    this.floes = course.floes.map(() => new Vector4());
    this.mirror = quality.mirror ? new RenderTarget(1, 1, {
      type: HalfFloatType, samples: quality.mirror === 1 ? 4 : 0, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, resolveDepthBuffer: false,
    }) : null;
    this.mirrorAccounting = this.mirror ? new HdrTargetAccounting(this.mirror.samples, true) : null;
    if (this.mirror) this.mirrorAccounting?.configured(this.mirror.width, this.mirror.height);
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const base = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
    // The surface follows the moving water where its triangles are small enough, right around the bear, and never far: a deep hollow would stand there as a funnel.
    const stirred = (height: Float) => {
      if (!this.interactive) return height;
      const out = length(positionGeometry.xz), sunk = this.interactive.height(base.xz).toVar();
      // It never falls away from the bear itself, whose wet coat below the water would lie dry in the hollow.
      const moved = max(sunk, sunk.mul(smoothstep(0.6, 1.5, out))).toVar();
      return height.add(moved.div(moved.abs().mul(9).add(1)).mul(smoothstep(2.5, 5, out).oneMinus()));
    };
    material.positionNode = positionGeometry.add(vec3(0, stirred(oceanSurfaceHeightNode(base.xz, this.time, modelPosition.xz)), 0));
    const water = this.water(course, light, northern).toVar();
    material.colorNode = water.rgb;
    // The WebGL game mixes picture colours, here light is mixed before the film curve, where bright ice below the water weighs far more.
    material.opacityNode = water.a.oneMinus().pow(2).oneMinus();
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.patches = new Patches(geometry, ...quality.ocean);
  }

  private water(course: Course, light: LightProfile, northern: ((direction: Node<'vec3'>) => Node<'vec3'>) | null) {
    const { sun, night } = light, SUN = vec3(sun.direction.x, sun.direction.y, sun.direction.z), fine = this.mirror !== null, { time } = this;
    // The colours of the palette under the light of this time of day.
    const lit = waterLight(light), own = (c: Radiance) => vec3(c[0] * lit.body[0], c[1] * lit.body[1], c[2] * lit.body[2]);
    /** 0 with a sun in the sky, towards 1 under a closed one. Its light is the same from all sides, so what is left are broad, faint reflections. */
    const soft = night ? 0 : Math.min(1, Math.max(0, 1.2 - 1.6 * lit.direct));
    const skyColor = (d: Node<'vec3'>) => daylightRadianceNode(d, light, 0, false);
    const shore = floeDistanceNode(course, this.floes), base = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz.xz;
    // Match the displaced mesh: the macro crest height and slope both fade
    // relative to the moving mesh origin. Low quality interpolates the same field.
    const surface = oceanFadedSwellNode(base, time, modelPosition.xz), height = varying(surface.height), coarse = varying(surface.slope);
    // Treat the FFT field as normal-map detail, not another displacement field.
    // The existing CPU/TSL swell remains the sole macro-height contract. Sample
    // storage at vertices, then interpolate slopes to avoid fragment storage.
    const spectral = this.spectral?.sampleSlopes(base);
    const longSlope = spectral ? varying(spectral.long) : null;
    const shortSlope = spectral ? varying(spectral.short) : null;
    return Fn(() => {
      const toEye = cameraPosition.sub(positionWorld).toVar(), distance = length(toEye).toVar(), view = toEye.div(distance).toVar(), p = positionWorld.xz.toVar();
      // Steps between pixels, taken where every pixel comes by: the foam below is only computed near ice.
      const px = dFdx(p).toVar(), py = dFdy(p).toVar();
      /** Slope in xy, a cloudy pattern for foam in z, running with the wind: turned by an angle from it, at a scale and a speed in metres per second. */
      const wind = (at: Vec2, turn: Vec2, scale: number, speed: number) => {
        const t = texture(this.ripples, vec2(at.dot(turn).sub(time.mul(speed)), turn.x.mul(at.y).sub(turn.y.mul(at.x))).mul(scale)).toVar(), s = t.xy.sub(0.5).mul(2).toVar();
        return vec3(s.x.mul(turn.x).sub(s.y.mul(turn.y)), s.x.mul(turn.y).add(s.y.mul(turn.x)), t.z).toVar();
      };
      const slope = (fine ? oceanFadedSwellNode(p, time, modelPosition.xz).slope : coarse).toVar();
      // Do not sample distant, undersampled vertices as sharp microfacets.
      if (longSlope) slope.addAssign(longSlope.mul(smoothstep(12, 45, distance).oneMinus()));
      if (shortSlope) slope.addAssign(shortSlope.mul(smoothstep(4, 12, distance).oneMinus()));
      const fade = (reach: number) => exp(distance.mul(-reach));
      // Gusts roughen patches of the sea and leave calm ones between them, from the size of a floe to that of an iceberg.
      const broad = wind(p, along(0.5), 0.0083, 0.9), r3 = fine ? wind(p, along(-0.62), 0.031, 1.3) : null;
      const gust = smoothstep(0.24, 0.76, r3 ? broad.z.mul(0.62).add(r3.z.mul(0.38)) : broad.z).toVar(), strength = gust.mul(1.05).add(0.42).toVar();
      // Two seas that cross, each bent by the longer waves: neither can run on in long parallel streaks.
      const r1 = wind(p.add(broad.xy.mul(1.4)).add(r3 ? r3.xy.mul(0.6) : vec2(0)), along(0.26), 0.137, 0.75);
      const r2 = wind(p.add(r1.xy.mul(0.16)), along(-0.95), 0.33, 0.45);
      // Waves come in groups. Each sea is high where the pattern of the other says so, so its crests end after a few metres.
      const group = (z: Float) => smoothstep(0.18, 0.82, z).mul(1.15).add(0.40);
      if (r3) {
        const r4 = wind(p.add(r2.xy.mul(0.035)), along(0.85), 1.05, 0.28);
        // Ripples of a few centimetres, for the water right below the camera only.
        const r5 = wind(p.add(r2.xy.mul(0.03)), along(-0.35), 2.9, 0.20);
        slope.addAssign(r1.xy.mul(0.15).mul(group(r2.z)).add(r2.xy.mul(fade(0.010)).mul(0.24).mul(group(r1.z))).add(r3.xy.mul(0.10)).mul(strength));
        // Calm patches keep their finest ripples; without them the water near the camera looks smeared.
        slope.addAssign(r4.xy.mul(fade(0.022)).mul(0.25).add(r5.xy.mul(fade(0.05)).mul(0.25)).mul(strength.mul(0.5).add(0.5)));
      } else {
        const r4 = wind(p.add(r2.xy.mul(0.035)), along(0.85), 1.35, 0.28);
        slope.addAssign(r1.xy.mul(0.17).mul(group(r2.z)).add(r2.xy.mul(fade(0.015)).mul(0.20).mul(group(r1.z))).mul(strength).add(r4.xy.mul(fade(0.06)).mul(0.30).mul(strength.mul(0.5).add(0.5))));
      }
      if (soft) slope.mulAssign(1 - 0.45 * soft);
      // Rings around the bear, the fish and the ice, a little steeper than they are, so that they show among the wind waves. These die down on a clean ring, and boil where the water is full of air.
      const moved = this.interactive ? this.interactive.seen(p).toVar() : vec4(0), heave = this.interactive ? this.interactive.height(p) : float(0), steep = length(moved.xy).toVar();
      slope.assign(slope.mul(steep.mul(1.6).sub(moved.z.mul(3)).clamp(-0.9, 0.45).oneMinus()).add(moved.xy.mul(1.8).div(steep.mul(1.3).add(1))));
      const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();

      // Fresnel averaged over the waves that are too small to draw. They are higher in a gust, so it lies on the far sea as a dark patch between bright calm ones.
      const sigma = fade(0.02).oneMinus().mul(0.10).add(0.10 + 0.05 * soft).mul(gust.mul(0.62 - 0.30 * soft).add(0.66 + 0.15 * soft)).toVar(), facing = normal.dot(view).clamp(0, 1);
      const fresnel = pow(facing.oneMinus(), exp(sigma.mul(-2.69)).mul(5)).mul(0.98).div(pow(sigma, 1.5).mul(22.7).add(1)).add(0.02).toVar();

      const bounce = reflect(view.negate(), normal).toVar();
      // A ray that a wave turns below the horizon meets another wave. A sharp fold here would show as flat patches with hard edges.
      const reflected = skyColor(normalize(vec3(bounce.x, bounce.y.mul(bounce.y).add(gust.mul(0.034).add(0.008)).sqrt(), bounce.z)).toVar()).toVar();
      // The curtains keep their shape on the water only if most of the waves are left out.
      if (northern) reflected.addAssign(northern(normalize(reflect(view.negate(), normalize(vec3(slope.x.mul(-0.14), 1, slope.y.mul(-0.14))))) as Node<'vec3'>));
      const mirror = this.mirror;
      if (mirror) If(this.mirrorValid.greaterThan(0.5), () => {
        const q = this.mirrorMatrix.mul(vec4(p.x, 0, p.y, 1)).toVar();
        const still = q.xy.div(max(q.w, float(0.0001))).toVar(), sway = vec2(0.12 / MIRROR_WIDER, 0.40).div(distance.mul(0.05).add(1)).toVar();
        // Reflected ice stands close to the water that mirrors it, so waves shift it less the further away it is.
        const uv = still.add(slope.mul(sway));
        // Objects only, already weighted by their coverage; the sky between them varies with every wave.
        const sampleUV = vec2(uv.x, uv.y.oneMinus()).toVar();
        // Unresolved waves broaden reflection detail. Reuse the existing
        // mipmapped target and one filtered RGBA lookup; RGB and coverage
        // must be filtered together to avoid dark object silhouettes.
        const filter = reflectionFilterNode(sigma);
        // How much of the image one pixel sees: that of level water, and what the waves within the pixel spread. Left to the graphics card it would follow
        // the difference between neighbours, which jumps with every ripple: sharp and blurred squares of two by two pixels.
        const size = this.mirrorSize, seen = max(length(dFdx(still).mul(size)), length(dFdy(still).mul(size))).add(length(sway.mul(size)).mul(sigma.add(steep).mul(mix(WAVE_BLUR.near, WAVE_BLUR.far, smoothstep(8, 30, distance)))));
        const objects = texture(mirror.texture, sampleUV.clamp(0, 1)).level(max(seen, 1).log2().add(filter.bias).add(1.4 * soft)).toVar();
        // Broader filtering also needs a wider sky transition at the capture
        // boundary. Do not extend coverage beyond the captured rectangle.
        const coverage = reflectionEdgeCoverageNode(sampleUV, q.w, this.mirrorEdgeWidth.mul(filter.edgeScale));
        reflected.assign(mix(reflected, reflected.mul(objects.a.oneMinus()).add(objects.rgb), coverage));
      });

      // Sun glitter, broader where the waves blur together.
      const halfway = normalize(view.add(SUN)).toVar(), nh = normal.dot(halfway).max(0).toVar(), a2 = mix(0.0018, 0.02, fade(0.03).oneMinus()).mul(gust.mul(0.8).add(0.6)).add(0.10 * soft).toVar();
      const spread = nh.mul(nh).mul(a2.sub(1)).add(1).toVar(), sunFresnel = pow(view.dot(halfway).max(0).oneMinus(), 5).mul(0.98).add(0.02).toVar();
      const glitter = a2.div(spread.mul(spread).mul(Math.PI)).min(60).toVar();
      // From near by it breaks into points: single facets, scattered over the water, that catch the sun for a moment. A point is as
      // large as a pixel, whatever its distance; the facets lie further apart where a pixel covers more water.
      // Under a closed sky there is nothing so bright to catch.
      if (light.sky.discStrength > 0) If(glitter.greaterThan(0.12).and(distance.lessThan(140)), () => {
        const size = exp2(max(length(px), length(py)).mul(2.6).max(0.05).log2().add(r2.z.sub(0.5).mul(0.8)).ceil()).toVar(), field = floor(p.div(size)).toVar();
        const lot = fract(sin(vec3(field.dot(vec2(127.1, 311.7)), field.dot(vec2(269.5, 183.3)), field.dot(vec2(419.2, 371.9))).add(size.mul(17))).mul(43758.5453)).toVar();
        const off = p.sub(field.add(lot.xy.mul(0.6).add(0.2)).mul(size)).toVar(), area = px.x.mul(py.y).sub(px.y.mul(py.x)).toVar();
        const pixels = vec2(off.x.mul(py.y).sub(off.y.mul(py.x)), px.x.mul(off.y).sub(px.y.mul(off.x))).div(area.abs().max(1e-9));
        const tilt = vec2(sin(lot.z.mul(40).add(time.mul(lot.x.mul(3).add(2)))), sin(lot.y.mul(50).sub(time.mul(lot.z.mul(3).add(2))))).mul(gust.mul(0.10).add(0.05));
        const facet = normalize(vec3(slope.x.negate().sub(tilt.x), 1, slope.y.negate().sub(tilt.y))).dot(halfway).max(0);
        const point = exp(pixels.dot(pixels).mul(-0.9)).mul(smoothstep(0.9965, 0.9995, facet)).mul(140);
        const broken = smoothstep(0.12, 0.6, glitter).mul(smoothstep(80, 140, distance).oneMinus()).toVar();
        glitter.assign(glitter.mul(broken.mul(-0.45).add(1)).add(point.mul(broken)));
      });

      const ice = vec3(9, 0, 0).toVar();
      If(distance.lessThan(60), () => { ice.assign(shore(p)); });
      const edge = ice.x, nearIce = exp(edge.max(0).mul(-1.5)).toVar();
      const crest = height.add(heave).mul(5).add(0.45).clamp(0, 1).toVar();
      // Light scattered back out of the water, stronger in the crests and beside the ice.
      const deep = own(OCEAN.deep).add(own(OCEAN.crest).mul(crest)).add(own(OCEAN.shore).mul(nearIce)).toVar();
      // A low sun behind a thin crest shines through the side that faces the eye.
      const behind = view.xz.dot(vec2(-sun.direction.x, -sun.direction.z)).div(Math.hypot(sun.direction.x, sun.direction.z)).max(0), through = behind.mul(behind).mul(normal.xz.dot(view.xz).max(0)).mul(crest);
      deep.addAssign(own(OCEAN.shore).mul(through.mul(1.9 * Math.min(1, lit.direct))));
      // Wave sides turned to the sun are brighter; this is what makes small waves visible from above.
      // Steeper ripples catch more light; the last factor keeps the sea as dark as it was, so ice and bear stand out as before.
      const sunny = normal.dot(SUN).sub(SUN.y).mul(lit.direct).toVar();
      const body = deep.mul(night?.depth ?? 1).mul(mix(2, 1.5, nearIce).mul(sunny).add(1).clamp(0.55, 2.2)).mul(0.80);
      // Around the bear the path of the moon would hide it.
      const shine = night ? mix(night.path.near, night.path.far, smoothstep(...MOON_PATH, distance)).mul(GLITTER) : float(GLITTER * lit.sun);
      const color = mix(body, reflected, fresnel).add(vec3(sun.color.r, sun.color.g, sun.color.b).mul(glitter.mul(sunFresnel)).mul(shine)).toVar();
      // Ice below the water shows beside the floe and sinks out of sight further out, before its outline ends.
      const cover = mix(0.42, 0.985, smoothstep(0, 0.62, edge.add(r1.z.sub(0.5).mul(0.18)))).toVar(), closed = max(fresnel, fade(0.03).oneMinus()).toVar();
      cover.assign(mix(cover, 1, closed));
      // Small waves and slush blur the line where the water meets the ice.
      color.assign(mix(color, own(OCEAN.slush), exp(edge.max(0).mul(-16)).mul(0.34).mul(smoothstep(0.35, 0.75, r2.z))));

      // Foam: how much of it lies here, from 0 to a little over 1. The sea washes it against the side of a floe that meets the wind. On the
      // other side it drifts off in streaks, and in between there is none, so no floe has a white outline.
      const [wx, wz] = WIND, foam = moved.z.toVar();
      If(edge.lessThan(3.2), () => {
        const against = ice.y.mul(-wx).add(ice.z.mul(-wz)).toVar(), wash = edge.sub(sin(time.mul(1.3).add(p.x.mul(1.7)).add(p.y.mul(1.1))).mul(0.05)).sub(height.mul(0.5)).toVar();
        const patch = smoothstep(0.36, 0.70, r1.z.mul(0.6).add(broad.z.mul(0.4)).add(against.mul(0.20))).toVar();
        const pile = exp(wash.max(0).mul(mix(11, 3.6, patch).negate())).mul(patch.mul(0.86).add(0.10));
        const run = vec2(p.x.mul(wx).add(p.y.mul(wz)).sub(time.mul(0.08)).mul(0.045), p.y.mul(wx).sub(p.x.mul(wz)).mul(0.42)).toVar();
        const streak = smoothstep(0.46, 0.80, texture(this.ripples, run).grad(px.mul(0.3), py.mul(0.3)).z).mul(exp(wash.max(0).mul(-0.9))).mul(smoothstep(2, 3.2, edge).oneMinus()).mul(smoothstep(0.1, 0.8, against.negate())).mul(0.46);
        foam.assign(max(foam, max(pile, streak)));
      });
      const { swimmer } = this;
      If(swimmer.w.greaterThan(0).and(distance.lessThan(60)), () => {
        const off = p.sub(swimmer.xy).toVar(), ahead = vec2(swimmer.z.sin(), swimmer.z.cos()).toVar();
        const forward = off.dot(ahead).toVar(), aside = off.x.mul(ahead.y).sub(off.y.mul(ahead.x)).abs();
        const skin = length(vec2(aside, forward.sub(forward.clamp(-0.30, 0.30)))).sub(0.115).toVar();
        // A resting bear still treads water, so its foam stays. The rest of its wake lies in the moving water.
        foam.assign(max(foam, swimmer.w.mul(0.52).mul(exp(skin.sub(0.03).abs().mul(-8))).mul(smoothstep(-0.15, 0.12, edge))));
        // The paws push the foam away, so the bear is never lost in the white of its own splash.
        foam.mulAssign(swimmer.w.mul(smoothstep(0.10, 0.42, skin).oneMinus()).mul(0.62).oneMinus());
        // Paddling clouds the water with bubbles: the legs still show just under the surface, and the body sinks out of sight below them.
        const churned = swimmer.w.mul(smoothstep(0.08, 0.35, skin).oneMinus()).toVar();
        cover.assign(mix(cover, mix(0.58, 1, closed), churned));
        color.assign(mix(color, own(OCEAN.churned), churned.mul(0.35)));
      });
      If(foam.greaterThan(0.02), () => {
        // Bubbles below the surface make the water milky before any of them float on it.
        // They scatter so much light that nothing is mirrored there any more; the clouds of them have edges of their own.
        const air = smoothstep(0.10, 0.85, foam.add(r2.z.sub(0.5).mul(0.35))).toVar();
        color.assign(mix(color, mix(own(OCEAN.churned).mul(1.25), vec3(...lit.foam).mul(vec3(0.24, 0.46, 0.52)), air).mul(sunny.mul(1.6).add(1).clamp(0.6, 1.6)), foam.min(1).mul(0.34).max(air.mul(0.80))));
        cover.assign(max(cover, air.mul(0.9)));
        const net = (at: Vec2, scale: number) => texture(this.lace, at.mul(scale)).grad(px.mul(scale), py.mul(scale));
        const at = p.sub(vec2(wx, wz).mul(time.mul(0.05))).add(slope.mul(0.05)).add(r2.xy.mul(0.05)).toVar(), wide = net(at, 0.36), close = net(vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8))).add(0.37), 1.17).toVar();
        // Thinner foam keeps only the threads of its net, and around them a film with holes as small as bubbles.
        const left = wide.x.mul(0.56).add(close.x.mul(0.44)).sub(foam.mul(0.94).oneMinus()).toVar(), holes = smoothstep(0.10, 0.62, close.y.mul(0.55).add(left.mul(1.5)).add(0.12)).toVar();
        const sheet = smoothstep(0, 0.14, left).mul(holes), film = smoothstep(-0.24, 0.05, left).mul(close.x.mul(0.26)), thick = smoothstep(0.06, 0.46, left.add(close.y.sub(0.5).mul(0.16))).toVar();
        // Light falls on it as on snow, and comes back weaker and bluer where water shows between the bubbles.
        const shade = sunny.mul(1.5).add(1).clamp(0.6, 1.35).mul(close.y.mul(0.22).add(0.83));
        const white = vec3(...lit.foam).mul(mix(vec3(0.62, 0.74, 0.82), vec3(1, 1, 1), thick)).mul(shade), veil = max(sheet.mul(thick.mul(0.50).add(0.42)), film).toVar();
        color.assign(mix(color, white, veil));
        cover.assign(max(cover, veil));
      });
      If(distance.greaterThan(25), () => {
        // The same air as before the ice that floats here and the land behind it. Smoke lies on the water in the bays where it hides the foot of the land
        // (`createFjordNodeMaterial`); off the other shores the sea stays dark up to the ice along them.
        const away = view.negate().toVar(), at = away.xz.normalize(), bay = smoothstep(0.24, 0.92, valueNoise2D(at.mul(11).add(vec2(40, 60))));
        const wisps = valueNoise2D(p.mul(0.011).add(vec2(time.mul(-0.010), time.mul(-0.005)))).toVar();
        const smoke = smoothstep(260, 900, distance).mul(bay).mul(wisps.mul(0.9).add(0.45)).min(1);
        const haze = daylightHazeNode(distance).mul(smoothstep(500, 1080, distance).mul(0.24).add(0.80)).min(1).toVar();
        color.assign(mix(color, horizonNode(away, light), haze.oneMinus().mul(smoke.oneMinus()).oneMinus()));
      });
      return vec4(color, cover);
    })();
  }

  /** `width` and `height` in drawn pixels. */
  resize(width: number, height: number) {
    if (!this.mirror) return;
    const scale = this.quality.mirror;
    const w = Math.max(1, Math.round(Math.round(width * scale) * MIRROR_WIDER)), h = Math.max(1, Math.round(height * scale));
    // Avoid touching target state when successive resolution updates round to the same size.
    if (this.mirror.width !== w || this.mirror.height !== h) {
      this.mirrorValid.value = 0;
      this.mirror.setSize(w, h);
      this.mirrorAccounting?.configured(this.mirror.width, this.mirror.height);
      this.mirrorSize.value.set(w, h);
      this.mirrorEdgeWidth.value.set(reflectionEdgeWidth(w), reflectionEdgeWidth(h));
    }
  }

  /** Once for every tick of the game, whether it is drawn or not. */
  advance(state: GameState) { this.interactive?.advance(state); }

  /** Forgets the previous run. */
  reset() { this.interactive?.reset(); }

  /** Explicit visual weather event, on the same presentation clock as update. */
  setSpectralWind(wind: OceanWind, seconds: number, duration = 4) {
    // Consume queued ticks under the old weather before retargeting the spectrum.
    this.interactive?.prepare();
    this.spectral?.setWind(wind, seconds, duration);
  }

  /** Submits compute work, so call it before any pass begins. */
  update(time: number, at: Vec3, yaw: number, afloat: number, poses: readonly FloePose[]) {
    this.interactive?.prepare();
    this.spectral?.prepare(time);
    this.time.value = time;
    this.mesh.position.set(at.x, 0, at.z);
    poses.forEach((p, i) => this.floes[i]!.set(p.x, p.z, p.cos, p.sin));
    this.swimmer.value.set(at.x, at.z, yaw, afloat);
  }


  /** Call when the water and the camera have their places for this picture. */
  look(camera: PerspectiveCamera) { this.patches.look(camera, this.mesh.position); }

  /** Calls `draw` with everything set for the picture of what the water reflects: all that is above the surface, seen from below it, on a transparent ground. */
  private reflected<T>(renderer: WebGPURenderer, camera: PerspectiveCamera, hidden: readonly Object3D[], draw: (eye: PerspectiveCamera) => T): T | undefined {
    if (!this.mirror) return undefined;
    const { eye } = this;
    if (camera.coordinateSystem !== renderer.coordinateSystem) { camera.coordinateSystem = renderer.coordinateSystem; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    intoMirror(eye, camera);
    for (const i of [0, 4, 8, 12]) eye.projectionMatrix.elements[i]! /= MIRROR_WIDER;
    // Keep the unmodified projection for texture coordinates. Clipping only changes depth.
    this.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    if (!clipBelow(eye, ABOVE)) return undefined;
    const shown = [this.mesh, ...hidden].filter((o) => o.visible), before = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.previousClear);
    try {
      for (const o of shown) o.visible = false;
      renderer.setRenderTarget(this.mirror);
      renderer.setClearColor(0x000000, 0);
      return draw(eye);
    } finally {
      try {
        renderer.setRenderTarget(before);
        renderer.setClearColor(this.previousClear, alpha);
      } finally {
        for (const o of shown) o.visible = true;
      }
    }
  }

  reflect(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, hidden: readonly Object3D[]) {
    if (!this.mirror) return;
    this.mirrorValid.value = 0;
    // Use the actual backend's depth convention before testing the main frustum.
    if (camera.coordinateSystem !== renderer.coordinateSystem) {
      camera.coordinateSystem = renderer.coordinateSystem;
      camera.updateProjectionMatrix();
    }
    if (!waterMayBeVisible(camera, this.frustumCorner)) {
      this.skipped++;
      this.offscreen++;
      return;
    }
    const submitted = this.reflected(renderer, camera, hidden, (eye) => {
      renderer.render(scene, eye);
      return true;
    });
    if (submitted) {
      this.passes++;
      this.mirrorValid.value = 1;
    } else this.skipped++;
  }

  /** Size of the mirror image and how often it was drawn; null where only the sky is reflected. */
  get reflection() { return this.mirror && { source: 'scene' as const, dimensions: [this.mirror.width, this.mirror.height] as const, passes: this.passes, valid: this.mirrorValid.value === 1, skipped: this.skipped, offscreen: this.offscreen }; }

  /** Makes the pipelines of the mirror image. What has to be drawn is settled before this returns. */
  async prepare(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, hidden: readonly Object3D[]) {
    this.spectral?.prepare(this.time.value);
    await this.reflected(renderer, camera, hidden, (eye) => renderer.compileAsync(scene, eye));
  }

  /** The geometry belongs to whoever made it. */
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.ripples.dispose();
    this.lace.dispose();
    this.interactive?.dispose();
    try { this.mirror?.dispose(); } finally { this.mirrorAccounting?.release(); }
  }
}
