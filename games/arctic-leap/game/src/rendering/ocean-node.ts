import { HdrTargetAccounting } from './hdr-target-accounting';
import { Color, HalfFloatType, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, Vector2, Vector3, Vector4, WebGPUCoordinateSystem, type BufferGeometry, type Object3D, type Scene } from 'three';
import { MeshBasicNodeMaterial, RenderTarget, type Node, type WebGPURenderer } from 'three/webgpu';
import {
  atan, cameraPosition, dFdx, dFdy, exp, float, Fn, If, int, length, Loop, max, min, mix, modelPosition, modelWorldMatrix, normalize, positionGeometry, positionWorld, pow, reflect, sin,
  smoothstep, texture, uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Course, FloePose } from '../simulation/course';
import type { Vec3 } from '../simulation/math';
import { FLOE_MODELS, ICE_EDGE } from '../simulation/shapes';
import { auroraSoftNode } from './aurora-node';
import { DAYLIGHT, underSky, type LightProfile, type Radiance } from './light';
import { clipAt } from './mirror-clip';
import { Patches, rippleTexture } from './ocean';
import { oceanSurfaceHeightNode, oceanFadedSwellNode } from './ocean-surface-node';
import { GLITTER, MOON_PATH, OCEAN } from './ocean-palette';
import type { Quality } from './quality';
import { HORIZON_RISE } from './sky';
import type { SwimWake } from './swim-wake';
import { daylightRadianceNode } from './webgpu-lighting';
import { SWELL_COMPONENTS } from './water-surface';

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

/** Direction at this angle from the wind, as in the shader of `ocean`. */
const along = (angle: number) => vec2(Math.sin(1.1 + angle), Math.cos(1.1 + angle));

/**
 * The water for WebGPU: the same waves, ripples, foam and mirror image as `Ocean`, by day and by night.
 * Keep the two recipes alike. Everything that the picture of the water needs is here; it changes nothing in the scene but `mesh`.
 */
export class NodeOcean {
  readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly patches: Patches;
  private readonly ripples = rippleTexture();
  private readonly time = uniform(0);
  /** Time of the northern lights that the water reflects. */
  private readonly auroraTime = uniform(0);
  /** Place of every floe, with the cosine and sine of its turn. */
  readonly floes: readonly Vector4[];
  private readonly swimmer = uniform(new Vector4());
  private readonly wake = uniform(new Vector3(0, 1, 0));
  private readonly mirror: RenderTarget | null;
  private readonly mirrorAccounting: HdrTargetAccounting | null;
  get targetAccounting() { return this.mirrorAccounting?.report() ?? null; }
  private readonly eye = new PerspectiveCamera();
  private readonly mirrorMatrix = uniform(new Matrix4());
  // Only a successfully submitted, correctly clipped image may contribute to the water.
  private readonly mirrorValid = uniform(0);
  private readonly mirrorEdgeWidth = uniform(new Vector2(reflectionEdgeWidth(1), reflectionEdgeWidth(1)));
  private readonly above = new Plane(new Vector3(0, 1, 0), -0.01);
  private readonly target = new Vector3();
  private readonly previousClear = new Color();
  private passes = 0;
  private skipped = 0;
  private offscreen = 0;
  private readonly frustumCorner = new Vector3();

  constructor(course: Course, private readonly quality: Quality, geometry: BufferGeometry, light: LightProfile = DAYLIGHT) {
    this.floes = course.floes.map(() => new Vector4());
    this.mirror = quality.mirror ? new RenderTarget(1, 1, {
      type: HalfFloatType, samples: quality.mirror === 1 ? 4 : 0, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, resolveDepthBuffer: false,
    }) : null;
    this.mirrorAccounting = this.mirror ? new HdrTargetAccounting(this.mirror.samples, true) : null;
    if (this.mirror) this.mirrorAccounting?.configured(this.mirror.width, this.mirror.height);
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const base = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
    material.positionNode = positionGeometry.add(vec3(0, oceanSurfaceHeightNode(base.xz, this.time, modelPosition.xz), 0));
    const water = this.water(course, light).toVar();
    material.colorNode = water.rgb;
    // The WebGL game mixes picture colours, here light is mixed before the film curve, where bright ice below the water weighs far more.
    material.opacityNode = water.a.oneMinus().pow(2).oneMinus();
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.patches = new Patches(geometry, ...quality.ocean);
  }

  /** Distance from the ice edge, large when no floe is near. */
  private shore(course: Course) {
    const floes = uniformArray([...this.floes], 'vec4'), models = uniformArray(course.floes.map((f) => FLOE_MODELS.indexOf(f.model)), 'float');
    // The types of Three do not know what an element of an array is.
    const place = (i: Node<'int'>) => floes.element(i) as unknown as Node<'vec4'>, model = (i: Node<'int'>) => models.element(i) as unknown as Float, rim = (i: Node<'int'>) => edges.element(i) as unknown as Float;
    const edges = uniformArray(FLOE_MODELS.flatMap((id) => ICE_EDGE[id]), 'float');
    return Fn(([p]: [Vec2]) => {
      const closest = float(9).toVar();
      Loop(course.floes.length, ({ i }) => {
        const f = place(i).toVar(), d = p.sub(f.xy).toVar(), r2 = d.dot(d).toVar();
        If(r2.lessThan(30.25), () => {
          const local = vec2(d.x.mul(f.z).sub(d.y.mul(f.w)), d.x.mul(f.w).add(d.y.mul(f.z))).toVar();
          const turn = r2.greaterThan(1e-8).select(atan(local.y, local.x).div(2 * Math.PI).mul(32).add(32), float(32)).toVar();
          const a = int(turn).mod(32).toVar(), first = int(model(i)).mul(32).toVar();
          closest.assign(min(closest, r2.sqrt().sub(mix(rim(first.add(a)), rim(first.add(a.add(1).mod(32))), turn.fract()))));
        });
      });
      return closest;
    });
  }

  private water(course: Course, light: LightProfile) {
    const { sun, night } = light, own = (c: Radiance) => vec3(...underSky(light, ...c)), SUN = vec3(sun.direction.x, sun.direction.y, sun.direction.z), fine = this.mirror !== null, { time, auroraTime } = this;
    const skyColor = (d: Node<'vec3'>) => daylightRadianceNode(d, light, 0, false);
    const shore = this.shore(course), base = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz.xz;
    // Match the displaced mesh: the macro crest height and slope both fade
    // relative to the moving mesh origin. Low quality interpolates the same field.
    const surface = oceanFadedSwellNode(base, time, modelPosition.xz), height = varying(surface.height), coarse = varying(surface.slope);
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
      const fade = (reach: number) => exp(distance.mul(-reach));
      const r1 = wind(p, along(0), 0.137, 0.75);
      // Smaller waves ride on the larger ones and cross them, so crests break up instead of running on as streaks.
      const r2 = wind(p.add(r1.xy.mul(0.09)), along(0.75), 0.39, 0.45);
      if (fine) {
        const r3 = wind(p, along(-0.35), 0.031, 1.3), gust = r3.z.mul(1.15).add(0.40).toVar();
        const r4 = wind(p.add(r2.xy.mul(0.035)), along(-0.85), 1.05, 0.28);
        // Ripples of a few centimetres, for the water right below the camera only.
        const r5 = wind(p.add(r2.xy.mul(0.03)), along(0.35), 2.9, 0.20);
        slope.addAssign(r1.xy.mul(0.18).add(r2.xy.mul(fade(0.015)).mul(0.21)).add(r3.xy.mul(0.12)).mul(gust));
        // Calm patches keep their finest ripples; without them the water near the camera looks smeared.
        slope.addAssign(r4.xy.mul(fade(0.05)).mul(0.27).add(r5.xy.mul(fade(0.08)).mul(0.28)).mul(gust.mul(0.45).add(0.55)));
      } else {
        const r4 = wind(p.add(r2.xy.mul(0.035)), along(-0.85), 1.35, 0.28);
        slope.addAssign(r1.xy.mul(0.17).add(r2.xy.mul(fade(0.015)).mul(0.20)).add(r4.xy.mul(fade(0.06)).mul(0.30)));
      }
      const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();

      // Fresnel averaged over the waves that are too small to draw.
      const sigma = fade(0.02).oneMinus().mul(0.10).add(0.10).toVar(), facing = normal.dot(view).clamp(0, 1);
      const fresnel = pow(facing.oneMinus(), exp(sigma.mul(-2.69)).mul(5)).mul(0.98).div(pow(sigma, 1.5).mul(22.7).add(1)).add(0.02).toVar();

      const bounce = reflect(view.negate(), normal).toVar();
      // A ray that a wave turns below the horizon meets another wave. A sharp fold here would show as flat patches with hard edges.
      const reflected = skyColor(normalize(vec3(bounce.x, bounce.y.mul(bounce.y).add(0.025).sqrt(), bounce.z)).toVar()).toVar();
      // The curtains keep their shape on the water only if most of the waves are left out.
      if (night) reflected.addAssign(auroraSoftNode(normalize(reflect(view.negate(), normalize(vec3(slope.x.mul(-0.14), 1, slope.y.mul(-0.14))))), auroraTime, night.aurora));
      const mirror = this.mirror;
      if (mirror) If(this.mirrorValid.greaterThan(0.5), () => {
        const q = this.mirrorMatrix.mul(vec4(p.x, 0, p.y, 1)).toVar();
        // Reflected ice stands close to the water that mirrors it, so waves shift it less the further away it is.
        const uv = q.xy.div(max(q.w, float(0.0001))).add(slope.mul(vec2(0.12, 0.40)).div(distance.mul(0.05).add(1)));
        // Objects only, already weighted by their coverage; the sky between them varies with every wave.
        const sampleUV = vec2(uv.x, uv.y.oneMinus()).toVar();
        // Unresolved waves broaden reflection detail. Reuse the existing
        // mipmapped target and one filtered RGBA lookup; RGB and coverage
        // must be filtered together to avoid dark object silhouettes.
        const filter = reflectionFilterNode(sigma);
        const objects = texture(mirror.texture, sampleUV.clamp(0, 1)).bias(filter.bias).toVar();
        // Broader filtering also needs a wider sky transition at the capture
        // boundary. Do not extend coverage beyond the captured rectangle.
        const coverage = reflectionEdgeCoverageNode(sampleUV, q.w, this.mirrorEdgeWidth.mul(filter.edgeScale));
        reflected.assign(mix(reflected, reflected.mul(objects.a.oneMinus()).add(objects.rgb), coverage));
      });

      // Sun glitter, broader where the waves blur together.
      const halfway = normalize(view.add(SUN)).toVar(), nh = normal.dot(halfway).max(0).toVar(), a2 = mix(0.0018, 0.02, fade(0.03).oneMinus()).toVar();
      const spread = nh.mul(nh).mul(a2.sub(1)).add(1).toVar();
      const glitter = a2.div(spread.mul(spread).mul(Math.PI)).min(60).mul(pow(view.dot(halfway).max(0).oneMinus(), 5).mul(0.98).add(0.02));

      const edge = float(9).toVar();
      If(distance.lessThan(60), () => { edge.assign(shore(p)); });
      const nearIce = exp(edge.max(0).mul(-1.5)).toVar();
      // Light scattered back out of the water, stronger in the crests and beside the ice.
      const deep = own(OCEAN.deep).add(own(OCEAN.crest).mul(height.mul(5).add(0.45).clamp(0, 1))).add(own(OCEAN.shore).mul(nearIce)).mul(night?.depth ?? 1);
      // Wave sides turned to the sun are brighter; this is what makes small waves visible from above.
      // Steeper ripples catch more light; the last factor keeps the sea as dark as it was, so ice and bear stand out as before.
      const body = deep.mul(mix(2, 1.5, nearIce).mul(normal.dot(SUN).sub(SUN.y)).add(1).clamp(0.55, 2.2)).mul(0.80);
      // Around the bear the path of the moon would hide it.
      const shine = night ? mix(night.path.near, night.path.far, smoothstep(...MOON_PATH, distance)).mul(GLITTER) : float(GLITTER);
      const color = mix(body, reflected, fresnel).add(vec3(sun.color.r, sun.color.g, sun.color.b).mul(glitter).mul(shine)).toVar();
      // Ice below the water shows beside the floe and sinks out of sight further out, before its outline ends.
      const cover = mix(0.42, 0.985, smoothstep(0, 0.62, edge.add(r1.z.sub(0.5).mul(0.18)))).toVar(), closed = max(fresnel, fade(0.03).oneMinus()).toVar();
      cover.assign(mix(cover, 1, closed));
      // Small waves and slush blur the line where the water meets the ice.
      color.assign(mix(color, own(OCEAN.slush), exp(edge.max(0).mul(-16)).mul(0.42).mul(smoothstep(0.25, 0.65, r2.z))));

      // Foam washes against the ice and around a swimming bear.
      const wash = edge.sub(0.05).sub(sin(time.mul(1.3).add(p.x.mul(1.7)).add(p.y.mul(1.1))).mul(0.05)).sub(height.mul(0.5));
      const band = exp(wash.max(0).mul(-6.5)).toVar(), { swimmer, wake } = this;
      If(swimmer.w.greaterThan(0).and(distance.lessThan(60)), () => {
        // Body contact follows the bear's orientation. A propulsion wake follows actual travel, even while the head and body are turning.
        const off = p.sub(swimmer.xy).toVar(), ahead = vec2(swimmer.z.sin(), swimmer.z.cos()).toVar();
        const forward = off.dot(ahead).toVar(), aside = off.x.mul(ahead.y).sub(off.y.mul(ahead.x)).abs();
        const skin = length(vec2(aside, forward.sub(forward.clamp(-0.30, 0.30)))).sub(0.115).toVar();
        // A resting bear still treads water, so its foam stays; only the wake needs speed.
        const contact = mix(0.68, 0.74, wake.z).mul(exp(skin.sub(0.02).abs().mul(-9)));
        // A widening, broken V, bounded to a few metres at full swim speed.
        const back = off.dot(wake.xy).negate().sub(0.25).toVar(), cross = off.x.mul(wake.y).sub(off.y.mul(wake.x)).abs(), reach = mix(0.35, 3, wake.z).toVar();
        const taper = smoothstep(0, 0.12, back).mul(smoothstep(reach.mul(0.55), reach, back).oneMinus());
        const trail = wake.z.mul(0.66).mul(taper).mul(exp(cross.sub(back.mul(0.34).add(0.19)).abs().mul(-11).sub(back.max(0).mul(0.65))));
        band.assign(max(band, swimmer.w.mul(max(contact, trail)).mul(smoothstep(-0.15, 0.12, edge))));
        // Paddling clouds the water with bubbles: the legs still show just under the surface, and the body sinks out of sight below them.
        const churned = swimmer.w.mul(smoothstep(0.08, 0.35, skin).oneMinus()).toVar();
        cover.assign(mix(cover, mix(0.58, 1, closed), churned));
        color.assign(mix(color, own(OCEAN.churned), churned.mul(0.35)));
      });
      // Thin foam lets the water through; it is white and closed only where it piles up.
      If(band.greaterThan(0.03), () => {
        const cloud = (at: Vec2, scale: number) => texture(this.ripples, at).grad(px.mul(scale), py.mul(scale)).z;
        const pattern = cloud(p.mul(0.63).add(slope.mul(0.2)).add(time.mul(0.012)), 0.63).mul(0.36).add(cloud(p.mul(1.7).sub(time.mul(0.02)), 1.7).mul(0.34)).add(cloud(p.mul(4.3).add(slope.mul(0.3)).add(time.mul(0.03)), 4.3).mul(0.30));
        const thick = pattern.add(band.mul(0.18)).sub(float(0.84).sub(band.mul(0.52))).toVar(), bubbles: Float = cloud(p.mul(9.7).add(slope.mul(0.2)).sub(time.mul(0.02)), 9.7);
        const foam = smoothstep(0, 0.16, thick).mul(smoothstep(0.03, 0.3, band)).toVar(), froth = smoothstep(0.02, 0.34, thick.add(bubbles.sub(0.5).mul(0.30))).toVar();
        color.assign(mix(color, mix(own(OCEAN.foam), own(OCEAN.froth), froth), foam.mul(froth.mul(0.45).add(0.45))));
        cover.assign(max(cover, foam.mul(froth.mul(0.4).add(0.6))));
      });
      If(distance.greaterThan(25), () => {
        const haze = exp(pow(distance.div(230), 1.6).negate()).oneMinus();
        color.assign(mix(color, skyColor(normalize(vec3(view.x.negate(), HORIZON_RISE, view.z.negate())).toVar()), haze));
      });
      return vec4(color, cover);
    })();
  }

  /** `width` and `height` in drawn pixels. */
  resize(width: number, height: number) {
    if (!this.mirror) return;
    const scale = this.quality.mirror;
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    // Avoid touching target state when successive resolution updates round to the same size.
    if (this.mirror.width !== w || this.mirror.height !== h) {
      this.mirrorValid.value = 0;
      this.mirror.setSize(w, h);
      this.mirrorAccounting?.configured(this.mirror.width, this.mirror.height);
      this.mirrorEdgeWidth.value.set(reflectionEdgeWidth(w), reflectionEdgeWidth(h));
    }
  }

  update(time: number, at: Vec3, yaw: number, afloat: number, poses: readonly FloePose[], wake: SwimWake) {
    this.time.value = time;
    this.mesh.position.set(at.x, 0, at.z);
    poses.forEach((p, i) => this.floes[i]!.set(p.x, p.z, p.cos, p.sin));
    this.swimmer.value.set(at.x, at.z, yaw, afloat);
    this.wake.value.set(wake.x, wake.z, wake.strength);
  }

  /** Moves the northern lights on the water. The caller stops them for players who asked for less motion. */
  moveAurora(time: number) { this.auroraTime.value = time; }

  /** Call when the water and the camera have their places for this picture. */
  look(camera: PerspectiveCamera) { this.patches.look(camera, this.mesh.position); }

  /** Calls `draw` with everything set for the picture of what the water reflects: all that is above the surface, seen from below it, on a transparent ground. */
  private reflected<T>(renderer: WebGPURenderer, camera: PerspectiveCamera, hidden: readonly Object3D[], draw: (eye: PerspectiveCamera) => T): T | undefined {
    if (!this.mirror) return undefined;
    const { eye, target } = this;
    if (camera.coordinateSystem !== renderer.coordinateSystem) { camera.coordinateSystem = renderer.coordinateSystem; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    camera.getWorldDirection(target);
    camera.getWorldPosition(eye.position);
    eye.position.y *= -1;
    target.set(eye.position.x + target.x, eye.position.y - target.y, eye.position.z + target.z);
    eye.up.set(0, -1, 0);
    eye.lookAt(target);
    eye.updateMatrixWorld();
    eye.coordinateSystem = camera.coordinateSystem;
    eye.projectionMatrix.copy(camera.projectionMatrix);
    // Keep the unmodified projection for texture coordinates. Clipping only changes depth.
    this.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    if (!clipAt(eye, this.above)) return undefined;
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
    await this.reflected(renderer, camera, hidden, (eye) => renderer.compileAsync(scene, eye));
  }

  /** The geometry belongs to whoever made it. */
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.ripples.dispose();
    try { this.mirror?.dispose(); } finally { this.mirrorAccounting?.release(); }
  }
}
