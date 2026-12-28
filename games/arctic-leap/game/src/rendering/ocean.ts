import {
  BufferAttribute, BufferGeometry, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane,
  RepeatWrapping, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, type Object3D, type Scene, type WebGLRenderer,
} from 'three';
import type { Course, FloePose } from '../simulation/course';
import { createRandom, type Vec3 } from '../simulation/math';
import { ICE_EDGE } from '../simulation/shapes';
import type { Quality } from './quality';
import { SKY_GLSL, SUN_COLOR } from './sky';

/**
 * Length, height and direction of the swell. Decoration only: gameplay water is flat at height zero.
 * The heights add up to less than the 0.18 m between the water and the lip of the ice.
 */
const SWELL = [[23, 0.042, 0.4], [14.5, 0.032, 0.95], [9.1, 0.024, -0.15], [5.9, 0.016, 1.35], [3.7, 0.010, 0.2], [2.3, 0.006, -0.7]] as const;

const swell = SWELL.map(([length, height, heading]) => {
  const k = (2 * Math.PI) / length, f = (n: number) => n.toFixed(5);
  return `wave(p, vec2(${f(Math.sin(heading) * k)}, ${f(Math.cos(heading) * k)}), ${f(Math.sqrt(9.81 * k))}, ${f(height)}, h, slope);`;
}).join('\n  ');

/** Height of the swell, the same as the shader's, for what floats on it. */
export const swellAt = (x: number, z: number, time: number) => SWELL.reduce((sum, [length, height, heading]) => {
  const k = (2 * Math.PI) / length;
  return sum + height * Math.sin(k * (Math.sin(heading) * x + Math.cos(heading) * z) - Math.sqrt(9.81 * k) * time);
}, 0);

const WAVES_GLSL = /* glsl */ `
uniform float uTime;
void wave(vec2 p, vec2 k, float speed, float a, inout float h, inout vec2 slope) {
  float phase = dot(k, p) - speed * uTime;
  h += a * sin(phase);
  slope += a * k * cos(phase);
}
void swell(vec2 p, out float h, out vec2 slope) {
  h = 0.0; slope = vec2(0.0);
  ${swell}
}`;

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
  world.y += vHeight * exp(-length(position.xz) * 0.018);
  vWorld = world;
  vSlope = slope;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const fragmentShader = /* glsl */ `
${WAVES_GLSL}
${SKY_GLSL}
uniform sampler2D uRipples;
uniform sampler2D uMirror;
uniform mat4 uMirrorMatrix;
uniform vec4 uFloes[FLOES];
uniform float uModels[FLOES];
uniform float uEdge[64];
uniform vec4 uSwimmer; // place, heading, 1 while swimming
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

/** Distance from the ice edge, large when no floe is near. */
float shore(vec2 p) {
  // Floes stay well apart, so the closest centre decides.
  float closest = 30.25;
  int floe = -1;
  for (int i = 0; i < FLOES; i++) {
    vec2 d = p - uFloes[i].xy;
    float r2 = dot(d, d);
    if (r2 < closest) { closest = r2; floe = i; }
  }
  if (floe < 0) return 9.0;
  vec4 f = uFloes[floe];
  vec2 d = p - f.xy, local = vec2(d.x * f.z - d.y * f.w, d.x * f.w + d.y * f.z);
  float turn = atan(local.y, local.x) / 6.2831853 * 32.0 + 32.0;
  int a = int(turn) % 32, b = (a + 1) % 32, first = int(uModels[floe]) * 32;
  return sqrt(closest) - mix(uEdge[first + a], uEdge[first + b], fract(turn));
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
  slope += (r1.xy * 0.20 + r2.xy * 0.21 * exp(-distance * 0.015) + r4.xy * 0.17 * exp(-distance * 0.05) + r5.xy * 0.20 * exp(-distance * 0.11) + r3.xy * 0.09) * gust;
  #else
  slope += (r1.xy * 0.21 + r2.xy * 0.19 * exp(-distance * 0.015)) * 1.05;
  #endif
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

  // Fresnel averaged over the waves that are too small to draw.
  float sigma = 0.10 + 0.10 * (1.0 - exp(-distance * 0.02));
  float facing = clamp(dot(normal, view), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));

  vec3 bounce = reflect(-view, normal);
  // A ray that a wave turns below the horizon meets another wave. A sharp fold here would show as flat patches with hard edges.
  bounce.y = sqrt(bounce.y * bounce.y + 0.025);
  vec3 reflected = skyColor(normalize(bounce));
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
  vec3 body = vec3(0.006, 0.040, 0.076) + vec3(0.008, 0.050, 0.070) * clamp(0.45 + vHeight * 5.0, 0.0, 1.0) + vec3(0.020, 0.150, 0.165) * nearIce;
  // Wave sides turned to the sun are brighter; this is what makes small waves visible from above.
  body *= clamp(1.0 + mix(2.0, 1.0, nearIce) * (dot(normal, SUN) - SUN.y), 0.45, 2.2);
  vec3 color = mix(body, reflected, fresnel) + uSunColor * glitter * 0.9;
  // Ice below the water shows beside the floe and sinks out of sight further out, before its outline ends.
  float cover = mix(0.88, 0.40, smoothstep(0.75, 0.10, edge));
  cover = mix(cover, 1.0, max(fresnel, 1.0 - exp(-distance * 0.03)));

  // Foam washes against the ice and around a swimming bear.
  float wash = edge - 0.05 - 0.05 * sin(uTime * 1.3 + p.x * 1.7 + p.y * 1.1) - vHeight * 0.5;
  float band = exp(-max(wash, 0.0) * 6.5);
  if (uSwimmer.w > 0.0 && distance < 60.0) {
    // Broken water along the back and shoulders, and two lines of it that spread out behind.
    vec2 off = p - uSwimmer.xy, ahead = vec2(sin(uSwimmer.z), cos(uSwimmer.z));
    float along = dot(off, ahead), aside = abs(off.x * ahead.y - off.y * ahead.x), behind = -along - 0.25;
    float skin = length(vec2(aside, along - clamp(along, -0.42, 0.28))) - 0.17;
    float trail = behind > 0.0 ? exp(-abs(aside - 0.19 - behind * 0.34) * 11.0 - behind * 1.3) : 0.0;
    band = max(band, uSwimmer.w * max(0.62 * exp(-abs(skin - 0.02) * 9.0), 0.66 * trail));
  }
  // Thin foam lets the water through; it is white and closed only where it piles up.
  float foam = 0.0, froth = 0.0;
  if (band > 0.03) {
  float pattern = 0.36 * ripples(p * 0.63 + slope * 0.2 + uTime * 0.012).z + 0.34 * ripples(p * 1.7 - uTime * 0.02).z + 0.30 * ripples(p * 4.3 + slope * 0.3 + uTime * 0.03).z;
  float thick = pattern + band * 0.18 - (0.84 - band * 0.52), bubbles = ripples(p * 9.7 + slope * 0.2 - uTime * 0.02).z;
  foam = smoothstep(0.0, 0.16, thick) * smoothstep(0.03, 0.3, band);
  froth = smoothstep(0.02, 0.34, thick + (bubbles - 0.5) * 0.30);
  }
  color = mix(color, mix(vec3(0.42, 0.66, 0.78), vec3(1.02, 1.18, 1.28), froth), foam * (0.45 + 0.45 * froth));
  cover = max(cover, foam * (0.6 + 0.4 * froth));

  if (distance > 25.0) {
    float haze = 1.0 - exp(-pow(distance / 230.0, 1.6));
    color = mix(color, skyColor(normalize(vec3(-view.x, 0.012, -view.z))), haze);
  }

  gl_FragColor = vec4(color, cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Repeating ripple slopes (red, green) and a cloudy pattern (blue), from seeded random waves. */
function rippleTexture(size = 256): DataTexture {
  const random = createRandom(41), slopes = new Float32Array(size * size * 2), pattern = new Float32Array(size * size);
  const table = Float32Array.from({ length: size }, (_, i) => Math.sin((2 * Math.PI * i) / size));
  const add = (reach: number, falloff: number, spread: number, write: (i: number, a: number, b: number, height: number, s: number, c: number) => void) => {
    const angle = (random() + random() - 1) * spread, k = 1 + reach * random() ** 1.6, a = Math.round(Math.cos(angle) * k), b = Math.round(Math.sin(angle) * k), phase = Math.floor(random() * size);
    if (!a && !b) return;
    const height = Math.hypot(a, b) ** -falloff;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (((a * x + b * y + phase) % size) + size) % size;
      write(y * size + x, a, b, height, table[i]!, table[(i + size / 4) % size]!);
    }
  };
  // Waves run with the wind, within about 45 degrees. Their crests are more pointed than their troughs.
  for (let n = 0; n < 72; n++) add(40, 1.35, 1.0, (i, a, b, h, s, c) => { const peaked = c * (1 + 0.75 * s); slopes[i * 2]! += a * h * peaked; slopes[i * 2 + 1]! += b * h * peaked; });
  for (let n = 0; n < 36; n++) add(22, 0.9, Math.PI, (i, _a, _b, h, s) => { pattern[i]! += h * s; });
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
function surface(rings: number, spokes: number, radius: number): BufferGeometry {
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

/** Animated water surface with sky or scene reflections, and foam where it meets the ice. */
export class Ocean {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly ripples = rippleTexture();
  private readonly floes: Vector4[];
  private readonly swimmer = new Vector4();
  private readonly mirror: WebGLRenderTarget | null;
  private readonly mirrorCamera = new PerspectiveCamera();
  private readonly mirrorMatrix = new Matrix4();
  private readonly above = [new Plane(new Vector3(0, 1, 0), -0.01)];
  private readonly target = new Vector3();

  constructor(course: Course, private readonly quality: Quality) {
    this.floes = course.floes.map(() => new Vector4());
    this.mirror = quality.mirror ? new WebGLRenderTarget(1, 1, {
      type: HalfFloatType, samples: quality.mirror === 1 ? 4 : 0,
      // Waves send neighbouring pixels to distant spots of the picture. Without smaller versions to blend from, the thin dark ice edge breaks up into speckle.
      generateMipmaps: true, minFilter: LinearMipmapLinearFilter,
    }) : null;
    const material = new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false,
      defines: { FLOES: course.floes.length, ...(this.mirror ? { MIRROR: '', FINE: '' } : {}) },
      uniforms: {
        uTime: { value: 0 },
        uRipples: { value: this.ripples },
        uMirror: { value: this.mirror?.texture ?? null },
        uMirrorMatrix: { value: this.mirrorMatrix },
        uFloes: { value: this.floes },
        uModels: { value: course.floes.map((f) => (f.model === 'ice-floe-a' ? 0 : 1)) },
        uEdge: { value: [...ICE_EDGE['ice-floe-a'], ...ICE_EDGE['ice-floe-b']] },
        uSwimmer: { value: this.swimmer },
        uSunColor: { value: SUN_COLOR },
      },
    });
    this.mesh = new Mesh(surface(...quality.ocean, 1100), material);
    this.mesh.frustumCulled = false;
  }

  resize(width: number, height: number, density: number) {
    const scale = density * this.quality.mirror;
    this.mirror?.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }

  update(time: number, at: Vec3, yaw: number, afloat: number, poses: readonly FloePose[]) {
    this.mesh.material.uniforms.uTime!.value = time;
    this.mesh.position.set(at.x, 0, at.z);
    poses.forEach((p, i) => this.floes[i]!.set(p.x, p.z, p.cos, p.sin));
    this.swimmer.set(at.x, at.z, yaw, afloat);
  }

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

    const shown = [this.mesh, ...hidden].filter((o) => o.visible);
    for (const o of shown) o.visible = false;
    renderer.clippingPlanes = this.above;
    renderer.setRenderTarget(this.mirror);
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, eye);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = [];
    for (const o of shown) o.visible = true;
  }

  /** The mesh itself is released with the scene. */
  dispose() {
    this.ripples.dispose();
    this.mirror?.dispose();
  }
}
