import { BufferAttribute, BufferGeometry, DataTexture, Frustum, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, RepeatWrapping, ShaderMaterial, Sphere, Vector3, Vector4, WebGLRenderTarget, type Object3D, type Scene, type WebGLRenderer } from 'three';
import type { Course, FloePose } from '../simulation/course';
import { createRandom, type Vec3 } from '../simulation/math';
import { FLOE_MODELS, ICE_EDGE } from '../simulation/shapes';
import type { Quality } from './quality';
import { AURORA_GLSL } from './aurora';
import { DAYLIGHT, dimmed, type LightProfile, type Radiance } from './light';
import { clipAt } from './mirror-clip';
import { GLITTER, MOON_PATH, OCEAN } from './ocean-palette';
import { nightDefines, skyGlsl } from './sky';

import { SWELL_FADE, WAVES_GLSL } from './water-surface';
import type { SwimWake } from './swim-wake';
export { swellAt } from './water-surface';

const color = (c: Radiance) => `vec3(${c.map((n) => n.toFixed(3)).join(', ')})`;

/** Direction at this angle from the wind, which blows along the swell. */
const along = (angle: number) => `vec2(${Math.sin(1.1 + angle).toFixed(4)}, ${Math.cos(1.1 + angle).toFixed(4)})`;

const vertexShader = /* glsl */ `
${WAVES_GLSL}
varying vec3 vWorld;
varying float vHeight;
varying vec2 vSlope;
void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 slope;
  swell(world.xz, vHeight, slope);
  // Far away the surface is flat, so the horizon stays a clean line.
  world.y += vHeight * exp(-length(position.xz) * ${SWELL_FADE});
  vWorld = world;
  vSlope = slope;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const fragmentShader = (light: LightProfile) => /* glsl */ `
${WAVES_GLSL}
${skyGlsl(light)}${light.night ? AURORA_GLSL : ''}
uniform sampler2D uRipples;
uniform sampler2D uMirror;
uniform mat4 uMirrorMatrix;
uniform vec4 uFloes[FLOES];
uniform float uModels[FLOES];
uniform vec4 uEdge[EDGES]; // four numbers together, or each would take the place of four
uniform vec4 uSwimmer; // place, body heading, immersion blend
uniform vec3 uWake; // normalized travel direction (xz), propulsion strength
uniform vec3 uSunColor;
varying vec3 vWorld;
varying float vHeight;
varying vec2 vSlope;

/** Slope in xy, a cloudy pattern for foam in z. */
vec3 ripples(vec2 p) { vec4 t = texture2D(uRipples, p); return vec3((t.xy - 0.5) * 2.0, t.z); }
/** The same, running with the wind: turned by an angle from it, at a scale and a speed in metres per second. */
vec3 windRipples(vec2 p, vec2 turn, float scale, float speed) {
  vec3 r = ripples(vec2(dot(p, turn) - speed * uTime, turn.x * p.y - turn.y * p.x) * scale);
  return vec3(r.x * turn.x - r.y * turn.y, r.x * turn.y + r.y * turn.x, r.z);
}

float rim(int i) { return uEdge[i / 4][i % 4]; }
/** Distance from the ice edge, large when no floe is near. */
float shore(vec2 p) {
  // A more distant centre can have a closer edge. Use each nearby model's
  // measured radial waterline; skip candidates outside the existing 5.5 m range.
  float closest = 9.0;
  for (int i = 0; i < FLOES; i++) {
    vec4 f = uFloes[i];
    vec2 d = p - f.xy;
    float r2 = dot(d, d);
    if (r2 >= 30.25) continue;
    vec2 local = vec2(d.x * f.z - d.y * f.w, d.x * f.w + d.y * f.z);
    // atan(0, 0) is undefined on some GPUs.
    float turn = r2 > 1e-8 ? atan(local.y, local.x) / 6.2831853 * 32.0 + 32.0 : 32.0;
    int a = int(turn) % 32, b = (a + 1) % 32, first = int(uModels[i]) * 32;
    closest = min(closest, sqrt(r2) - mix(rim(first + a), rim(first + b), fract(turn)));
  }
  return closest;
}

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float distance = length(toEye);
  vec3 view = toEye / distance;
  vec2 p = vWorld.xz;

  #ifdef FINE
  float h; vec2 slope;
  swell(p, h, slope);
  #else
  vec2 slope = vSlope;
  #endif
  vec3 r1 = windRipples(p, ${along(0)}, 0.137, 0.75);
  // Smaller waves ride on the larger ones and cross them, so crests break up instead of running on as streaks.
  vec3 r2 = windRipples(p + r1.xy * 0.09, ${along(0.75)}, 0.39, 0.45);
  #ifdef FINE
  vec3 r3 = windRipples(p, ${along(-0.35)}, 0.031, 1.3);
  float gust = 0.40 + 1.15 * r3.z;
  vec3 r4 = windRipples(p + r2.xy * 0.035, ${along(-0.85)}, 1.05, 0.28);
  // Ripples of a few centimetres, for the water right below the camera only.
  vec3 r5 = windRipples(p + r2.xy * 0.03, ${along(0.35)}, 2.9, 0.20);
  slope += (r1.xy * 0.18 + r2.xy * 0.21 * exp(-distance * 0.015) + r3.xy * 0.12) * gust;
  // Calm patches keep their finest ripples; without them the water near the camera looks smeared.
  slope += (r4.xy * 0.27 * exp(-distance * 0.05) + r5.xy * 0.28 * exp(-distance * 0.08)) * (0.55 + 0.45 * gust);
  #else
  vec3 r4 = windRipples(p + r2.xy * 0.035, ${along(-0.85)}, 1.35, 0.28);
  slope += r1.xy * 0.17 + r2.xy * 0.20 * exp(-distance * 0.015) + r4.xy * 0.30 * exp(-distance * 0.06);
  #endif
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

  // Fresnel averaged over the waves that are too small to draw.
  float sigma = 0.10 + 0.10 * (1.0 - exp(-distance * 0.02));
  float facing = clamp(dot(normal, view), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));

  vec3 bounce = reflect(-view, normal);
  // A ray that a wave turns below the horizon meets another wave. A sharp fold here would show as flat patches with hard edges.
  bounce.y = sqrt(bounce.y * bounce.y + 0.025);
  vec3 reflected = skyColor(normalize(bounce))${light.night ? ' + auroraSoft(normalize(reflect(-view, normalize(vec3(-slope.x * 0.14, 1.0, -slope.y * 0.14)))))' : ''};
  #ifdef MIRROR
    vec4 q = uMirrorMatrix * vec4(p.x, 0.0, p.y, 1.0);
    // Reflected ice stands close to the water that mirrors it, so waves shift it less the further away it is.
    vec2 uv = q.xy / q.w + slope * vec2(0.12, 0.40) / (1.0 + distance * 0.05);
    // Objects only, already weighted by their coverage; the sky between them varies with every wave.
    vec4 objects = texture2D(uMirror, clamp(uv, 0.002, 0.998), 0.4);
    reflected = reflected * (1.0 - objects.a) + objects.rgb;
  #endif

  // Sun glitter, broader where the waves blur together.
  vec3 halfway = normalize(view + SUN);
  float a2 = mix(0.0018, 0.02, 1.0 - exp(-distance * 0.03)), nh = max(dot(normal, halfway), 0.0);
  float spread = nh * nh * (a2 - 1.0) + 1.0;
  float glitter = min(a2 / (3.14159 * spread * spread), 60.0) * (0.02 + 0.98 * pow(1.0 - max(dot(view, halfway), 0.0), 5.0));

  float edge = distance < 60.0 ? shore(p) : 9.0;
  float nearIce = exp(-max(edge, 0.0) * 1.5);
  // Light scattered back out of the water, stronger in the crests and beside the ice.
  vec3 body = ${color(OCEAN.deep)} + ${color(OCEAN.crest)} * clamp(0.45 + vHeight * 5.0, 0.0, 1.0) + ${color(OCEAN.shore)} * nearIce;
${light.night ? `  body *= ${light.night.depth.toFixed(3)}${dimmed(light)};\n` : ''}  // Wave sides turned to the sun are brighter; this is what makes small waves visible from above.
  body *= clamp(1.0 + mix(2.0, 1.5, nearIce) * (dot(normal, SUN) - SUN.y), 0.55, 2.2);
  // Steeper ripples catch more light; this keeps the sea as dark as it was, so ice and bear stand out as before.
  body *= 0.80;
  vec3 color = mix(body, reflected, fresnel) + uSunColor * glitter * ${light.night ? `(${GLITTER} * mix(${light.night.path.near.toFixed(3)}, ${light.night.path.far.toFixed(3)}, smoothstep(${MOON_PATH[0].toFixed(1)}, ${MOON_PATH[1].toFixed(1)}, distance)))` : GLITTER};
  // Ice below the water shows beside the floe and sinks out of sight further out, before its outline ends.
  float cover = mix(0.985, 0.42, (1.0 - smoothstep(0.0, 0.62, edge + (r1.z - 0.5) * 0.18)));
  float closed = max(fresnel, 1.0 - exp(-distance * 0.03));
  cover = mix(cover, 1.0, closed);

  // Small waves and slush blur the line where the water meets the ice.
  color = mix(color, ${color(OCEAN.slush)}${dimmed(light)}, 0.42 * exp(-max(edge, 0.0) * 16.0) * smoothstep(0.25, 0.65, r2.z));

  // Foam washes against the ice and around a swimming bear.
  float wash = edge - 0.05 - 0.05 * sin(uTime * 1.3 + p.x * 1.7 + p.y * 1.1) - vHeight * 0.5;
  float band = exp(-max(wash, 0.0) * 6.5);
  if (uSwimmer.w > 0.0 && distance < 60.0) {
    // Body contact follows the bear's orientation. A propulsion wake follows
    // actual travel, even while the head and body are turning.
    vec2 off = p - uSwimmer.xy, ahead = vec2(sin(uSwimmer.z), cos(uSwimmer.z));
    float along = dot(off, ahead), aside = abs(off.x * ahead.y - off.y * ahead.x);
    float skin = length(vec2(aside, along - clamp(along, -0.30, 0.30))) - 0.115;
    // A resting bear still treads water, so its foam stays; only the wake needs speed.
    float contact = mix(0.68, 0.74, uWake.z) * exp(-abs(skin - 0.02) * 9.0);
    float trail = 0.0;
    if (uWake.z > 0.0) {
      // A widening, broken V, bounded to a few metres at full swim speed.
      float back = -dot(off, uWake.xy) - 0.25;
      float cross = abs(off.x * uWake.y - off.y * uWake.x);
      float reach = mix(0.35, 3.0, uWake.z);
      if (back > 0.0 && back < reach) {
        float width = 0.19 + back * 0.34;
        float taper = smoothstep(0.0, 0.12, back) * (1.0 - smoothstep(reach * 0.55, reach, back));
        trail = 0.66 * uWake.z * taper * exp(-abs(cross - width) * 11.0 - back * 0.65);
      }
    }
    band = max(band, uSwimmer.w * max(contact, trail) * smoothstep(-0.15, 0.12, edge));
    // Paddling clouds the water with bubbles: the legs still show just under the surface, and the body sinks out of sight below them.
    float churned = uSwimmer.w * (1.0 - smoothstep(0.08, 0.35, skin));
    cover = mix(cover, mix(0.58, 1.0, closed), churned);
    color = mix(color, ${color(OCEAN.churned)}${dimmed(light)}, 0.35 * churned);
  }
  // Thin foam lets the water through; it is white and closed only where it piles up.
  float foam = 0.0, froth = 0.0;
  if (band > 0.03) {
  float pattern = 0.36 * ripples(p * 0.63 + slope * 0.2 + uTime * 0.012).z + 0.34 * ripples(p * 1.7 - uTime * 0.02).z + 0.30 * ripples(p * 4.3 + slope * 0.3 + uTime * 0.03).z;
  float thick = pattern + band * 0.18 - (0.84 - band * 0.52), bubbles = ripples(p * 9.7 + slope * 0.2 - uTime * 0.02).z;
  foam = smoothstep(0.0, 0.16, thick) * smoothstep(0.03, 0.3, band);
  froth = smoothstep(0.02, 0.34, thick + (bubbles - 0.5) * 0.30);
  }
  color = mix(color, mix(${color(OCEAN.foam)}, ${color(OCEAN.froth)}, froth)${dimmed(light)}, foam * (0.45 + 0.45 * froth));
  cover = max(cover, foam * (0.6 + 0.4 * froth));

  if (distance > 25.0) {
    float haze = 1.0 - exp(-pow(distance / 230.0, 1.6));
    color = mix(color, skyColor(normalize(vec3(-view.x, 0.012, -view.z))), haze);
  }

  gl_FragColor = vec4(color, cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Repeating ripple slopes (red, green) and a cloudy pattern (blue), from seeded random waves. `spread`: radians to each side of the wind that they can run;
 * `least`: waves of the longest ones side by side in the picture. */
export function rippleTexture(size = 256, spread = 1, least = 1): DataTexture {
  const random = createRandom(41), slopes = new Float32Array(size * size * 2), pattern = new Float32Array(size * size);
  const table = Float32Array.from({ length: size }, (_, i) => Math.sin((2 * Math.PI * i) / size));
  const add = (from: number, reach: number, falloff: number, spread: number, write: (i: number, a: number, b: number, height: number, s: number, c: number) => void) => {
    const angle = (random() + random() - 1) * spread, k = from + reach * random() ** 1.6, a = Math.round(Math.cos(angle) * k), b = Math.round(Math.sin(angle) * k), phase = Math.floor(random() * size);
    if (!a && !b) return;
    const height = Math.hypot(a, b) ** -falloff;
    // The place in the table is (a x + b y + phase) modulo the size; going from one point to the next adds the same step.
    const step = ((a % size) + size) % size, quarter = size / 4;
    for (let y = 0; y < size; y++) {
      let i = (((b * y + phase) % size) + size) % size;
      for (let x = 0; x < size; x++) {
        const next = i + quarter;
        write(y * size + x, a, b, height, table[i]!, table[next < size ? next : next - size]!);
        i += step;
        if (i >= size) i -= size;
      }
    }
  };
  // Waves run with the wind. Their crests are more pointed than their troughs.
  for (let n = 0; n < 72; n++) add(least, 40, 1.35, spread, (i, a, b, h, s, c) => { const peaked = c * (1 + 0.75 * s); slopes[i * 2]! += a * h * peaked; slopes[i * 2 + 1]! += b * h * peaked; });
  for (let n = 0; n < 36; n++) add(1, 22, 0.9, Math.PI, (i, _a, _b, h, s) => { pattern[i]! += h * s; });
  const deviation = (values: Float32Array) => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
  const steep = deviation(slopes) * 3, deep = deviation(pattern) * 4.4, data = new Uint8Array(size * size * 4);
  const pack = (v: number) => Math.min(255, Math.max(0, Math.round((v * 0.5 + 0.5) * 255)));
  for (let i = 0; i < size * size; i++) data.set([pack(slopes[i * 2]! / steep), pack(slopes[i * 2 + 1]! / steep), pack((pattern[i]! / deep) * 2), 255], i * 4);
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Disc of rings that grow with distance: fine waves nearby, few triangles far away. */
export function surface(rings: number, spokes: number, radius: number): BufferGeometry {
  const positions = new Float32Array((rings * spokes + 1) * 3), index: number[] = [];
  for (let r = 0; r < rings; r++) {
    const reach = 0.25 * ((radius / 0.25) ** (r / (rings - 1)));
    for (let s = 0; s < spokes; s++) {
      const angle = (2 * Math.PI * (s + (r % 2) / 2)) / spokes, i = 1 + r * spokes + s, next = 1 + r * spokes + ((s + 1) % spokes);
      positions.set([Math.cos(angle) * reach, 0, Math.sin(angle) * reach], i * 3);
      if (!r) index.push(0, next, i);
      else index.push(i, i - spokes, next, next, i - spokes, next - spokes);
    }
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)).setIndex(index);
}

/** Spokes and rings of the water that are shown or left out together. */
const PATCH = 8;
/** Metres that waves can carry the water out of its place. */
const SWAY = 3;

/** Leaves out the water that the camera cannot see. The rest keeps its points and its order, so the picture is the same. */
export class Patches {
  private readonly all: ArrayLike<number>;
  private readonly spheres: Sphere[] = [];
  private readonly shown: boolean[] = [];
  private readonly frustum = new Frustum();
  private readonly seen = new Matrix4();
  private readonly sphere = new Sphere();
  private readonly across: number;

  constructor(private readonly geometry: BufferGeometry, private readonly rings: number, private readonly spokes: number) {
    this.across = Math.ceil(spokes / PATCH);
    this.all = geometry.index!.array.slice();
    const points: Vector3[][] = [], { position } = geometry.attributes;
    let from = 0;
    for (let r = 0; r < rings; r++) for (let s = 0; s < spokes; s++) {
      const mine = (points[this.patch(r, s)] ??= []);
      for (let end = from + (r ? 6 : 3); from < end; from++) mine.push(new Vector3().fromBufferAttribute(position!, this.all[from]!));
    }
    for (const mine of points) {
      const sphere = new Sphere().setFromPoints(mine);
      sphere.radius += SWAY;
      this.spheres.push(sphere);
      this.shown.push(true);
    }
  }

  private patch(ring: number, spoke: number) { return Math.floor(ring / PATCH) * this.across + Math.floor(spoke / PATCH); }

  look(camera: PerspectiveCamera, at: Vector3) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let changed = false;
    this.spheres.forEach((sphere, i) => {
      this.sphere.copy(sphere).center.add(at);
      const shown = this.frustum.intersectsSphere(this.sphere);
      changed ||= shown !== this.shown[i];
      this.shown[i] = shown;
    });
    if (!changed) return;
    const index = this.geometry.index!, into = index.array as Uint16Array;
    let from = 0, count = 0;
    for (let r = 0; r < this.rings; r++) for (let s = 0; s < this.spokes; s++) {
      const size = r ? 6 : 3;
      if (this.shown[this.patch(r, s)]) for (let i = 0; i < size; i++) into[count++] = this.all[from + i]!;
      from += size;
    }
    index.needsUpdate = true;
    this.geometry.setDrawRange(0, count);
  }
}

/** Animated water surface with sky or scene reflections, and foam where it meets the ice. */
export class Ocean {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly patches: Patches;
  private readonly ripples = rippleTexture();
  /** Place of every floe, with the cosine and sine of its turn. */
  readonly floes: Vector4[];
  private readonly swimmer = new Vector4();
  private readonly wake = new Vector3(0, 1, 0);
  readonly mirror: WebGLRenderTarget | null;
  private readonly mirrorCamera = new PerspectiveCamera();
  private readonly mirrorMatrix = new Matrix4();
  private readonly above = new Plane(new Vector3(0, 1, 0), -0.01);
  private readonly target = new Vector3();

  constructor(course: Course, private readonly quality: Quality, light: LightProfile = DAYLIGHT) {
    this.floes = course.floes.map(() => new Vector4());
    this.mirror = quality.mirror ? new WebGLRenderTarget(1, 1, {
      type: HalfFloatType, samples: quality.mirror === 1 ? 4 : 0,
      // Waves send neighbouring pixels to distant spots of the picture. Without smaller versions to blend from, the thin dark ice edge breaks up into speckle.
      generateMipmaps: true, minFilter: LinearMipmapLinearFilter,
      // Nothing reads the depth of this picture, and merging its samples costs as much as merging the colours.
      resolveDepthBuffer: false,
    }) : null;
    const material = new ShaderMaterial({
      vertexShader, fragmentShader: fragmentShader(light), transparent: true, depthWrite: false,
      defines: { FLOES: course.floes.length, EDGES: FLOE_MODELS.length * 8, ...(this.mirror ? { MIRROR: '', FINE: '' } : {}), ...nightDefines(light, 1) },
      uniforms: {
        uTime: { value: 0 }, ...(light.night ? { uAurora: { value: 0 } } : {}),
        uRipples: { value: this.ripples },
        uMirror: { value: this.mirror?.texture ?? null },
        uMirrorMatrix: { value: this.mirrorMatrix },
        uFloes: { value: this.floes },
        uModels: { value: course.floes.map((f) => FLOE_MODELS.indexOf(f.model)) },
        uEdge: { value: FLOE_MODELS.flatMap((id) => Array.from({ length: 8 }, (_, i) => new Vector4(...ICE_EDGE[id].slice(i * 4, i * 4 + 4)))) },
        uSwimmer: { value: this.swimmer },
        uWake: { value: this.wake },
        uSunColor: { value: light.sun.color },
      },
    });
    this.mesh = new Mesh(surface(...quality.ocean, 1100), material);
    this.mesh.frustumCulled = false;
    this.patches = new Patches(this.mesh.geometry, ...quality.ocean);
  }

  resize(width: number, height: number, density: number) {
    const scale = density * this.quality.mirror;
    this.mirror?.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }

  update(time: number, at: Vec3, yaw: number, afloat: number, poses: readonly FloePose[], wake: SwimWake) {
    this.mesh.material.uniforms.uTime!.value = time;
    this.mesh.position.set(at.x, 0, at.z);
    poses.forEach((p, i) => this.floes[i]!.set(p.x, p.z, p.cos, p.sin));
    this.swimmer.set(at.x, at.z, yaw, afloat);
    this.wake.set(wake.x, wake.z, wake.strength);
  }

  /** Call when the water and the camera have their places for this picture. */
  look(camera: PerspectiveCamera) { this.patches.look(camera, this.mesh.position); }

  /** Draws the objects that the water reflects: everything above the surface, seen from below it, on a transparent ground. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hidden: readonly Object3D[]) {
    if (!this.mirror) return;
    const eye = this.mirrorCamera;
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.target);
    eye.position.set(camera.position.x, -camera.position.y, camera.position.z);
    this.target.set(camera.position.x + this.target.x, -(camera.position.y + this.target.y), camera.position.z + this.target.z);
    eye.up.set(0, -1, 0);
    eye.lookAt(this.target);
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    this.mirrorMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    clipAt(eye, this.above);

    const shown = [this.mesh, ...hidden].filter((o) => o.visible);
    for (const o of shown) o.visible = false;
    renderer.setRenderTarget(this.mirror);
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, eye);
    renderer.setRenderTarget(null);
    for (const o of shown) o.visible = true;
  }

  /** The mesh itself is released with the scene. */
  dispose() {
    this.ripples.dispose();
    this.mirror?.dispose();
  }
}
