import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three';

/** Clear polar daylight: a fairly low sun from the right, just behind the bear, so that it is lit from the player's side. */
const ELEVATION = 0.5, AZIMUTH = -1.85;
export const SUN_DIRECTION = new Vector3(Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION));
export const SUN_COLOR = new Color(1, 0.93, 0.82);
/** Distance haze for solid objects; matches the sky just above the horizon. */
export const HAZE = new Color(0.48, 0.67, 0.83);

const vec = (v: Vector3) => `vec3(${v.toArray().map((n) => n.toFixed(5)).join(', ')})`;

export const SUN_GLSL = `const vec3 SUN = ${vec(SUN_DIRECTION)};`;

// Linear radiance, not display RGB. Shared by the CPU panorama and GLSL sky.
const HORIZON = [0.50, 0.70, 0.86] as const;
const MID_SKY = [0.17, 0.41, 0.76] as const;
const ZENITH = [0.075, 0.20, 0.46] as const;
const SOLAR_GLOW = [1.0, 0.88, 0.70] as const;
const glslColor = (c: readonly number[]) => `vec3(${c.map(n => n.toFixed(5)).join(', ')})`;

/** Reference ray used for the distant water and painted land, above the waterline. */
export const HORIZON_RISE = 0.012;

/** Clear-air component of skyColor in linear radiance, for normalized direction inputs. */
export function clearSkyRadiance(x: number, y: number, z: number): [number, number, number] {
  const h = Math.max(y, 0), s = Math.max(x * SUN_DIRECTION.x + y * SUN_DIRECTION.y + z * SUN_DIRECTION.z, 0);
  const a = 1 - Math.exp(-h * 8), b = 1 - Math.exp(-h * 1.5);
  const glow = 0.22 * s ** 6 * Math.exp(-h * 4) + 0.35 * s ** 60;
  const channel = (i: 0 | 1 | 2) => (HORIZON[i] * (1 - a) + MID_SKY[i] * a) * (1 - b) + ZENITH[i] * b + SOLAR_GLOW[i] * glow;
  return [channel(0), channel(1), channel(2)];
}

/** Directional horizon reference; the cloud layer begins above this elevation. */
export function horizonRadiance(heading: number): [number, number, number] {
  const length = Math.hypot(1, HORIZON_RISE);
  return clearSkyRadiance(Math.sin(heading) / length, HORIZON_RISE / length, Math.cos(heading) / length);
}

/** Shared low-frequency daylight radiance for the dome, environment map and water.
 * High-frequency cirrus detail is dome-only; the ocean uses the bounded broad layer.
 */
export const SKY_GLSL = /* glsl */ `
${SUN_GLSL}
// Two fixed-cost noise samples for the broad cloud bank, independent of quality.
float skyHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float skyNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skyHash(i), skyHash(i + vec2(1, 0)), f.x),
             mix(skyHash(i + vec2(0, 1)), skyHash(i + vec2(1, 1)), f.x), f.y);
}
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0), s = max(dot(d, SUN), 0.0);
  vec3 c = mix(${glslColor(HORIZON)}, ${glslColor(MID_SKY)}, 1.0 - exp(-h * 8.0));
  c = mix(c, ${glslColor(ZENITH)}, 1.0 - exp(-h * 1.5));
  float low = exp(-h * 4.0);
  c += ${glslColor(SOLAR_GLOW)} * (0.22 * pow(s, 6.0) * low + 0.35 * pow(s, 60.0));
  // Continuous around the entire horizon; avoid atan seams and undefined reversed smoothstep.
  if (h > ${HORIZON_RISE.toFixed(3)} && h < 0.19) {
    vec2 p = d.xz * 5.0 + vec2(0.0, h * 26.0);
    float shape = 0.68 * skyNoise(p) + 0.32 * skyNoise(p * 2.13 + 7.3);
    float bank = smoothstep(0.42, 0.76, shape) * smoothstep(${HORIZON_RISE.toFixed(3)}, 0.035, h) *
      (1.0 - smoothstep(0.05, 0.19, h));
    vec3 lit = mix(vec3(0.80, 0.86, 0.91), vec3(1.10, 1.03, 0.94), pow(s, 4.0));
    c = mix(c, lit * 0.94, bank * 0.60);
  }
  return c;
}`;

const vertexShader = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w;
}`;

const fragmentShader = /* glsl */ `
varying vec3 vDirection;
${SKY_GLSL}
float cloud(vec2 p) {
  float sum = 0.0, size = 0.5;
  for (int i = 0; i < CLOUD_DETAIL; i++) { sum += size * skyNoise(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.3; size *= 0.5; }
  return sum;
}
void main() {
  vec3 d = normalize(vDirection);
  vec3 color = skyColor(d);
  if (d.y > 0.0) {
    // Thin high cirrus, drawn out by the wind; the shared radiance supplies the low cloud bank.
    vec2 p = d.xz / (d.y + 0.16);
    float warp = cloud(p * 0.7 + 3.0);
    float streaks = smoothstep(0.56, 0.98, cloud(vec2(p.x * 0.55 + p.y * 0.25, p.y * 1.5 - p.x * 0.5) + warp * 1.6));
    float glow = pow(max(dot(d, SUN), 0.0), 4.0);
    vec3 lit = mix(vec3(0.80, 0.86, 0.91), vec3(1.10, 1.03, 0.94), glow);
    color = mix(color, lit, streaks * 0.55 * smoothstep(0.03, 0.22, d.y));
    color += vec3(1.0, 0.92, 0.78) * smoothstep(0.99955, 0.9998, dot(d, SUN)) * 14.0;
  } else {
    // Seen through the water, and as light from below.
    color = mix(color, vec3(0.006, 0.042, 0.066), (1.0 - smoothstep(-0.04, 0.0, d.y)));
  }
  // Screen-space dither is for display only, never baked into the environment map.
  #ifdef SKY_DISPLAY_DITHER
    color += (skyHash(gl_FragCoord.xy) - 0.5) / 255.0;
  #endif
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(cloudDetail: number, displayDither = true): Mesh {
  const material = new ShaderMaterial({ vertexShader, fragmentShader, side: BackSide, depthWrite: false, defines: { CLOUD_DETAIL: cloudDetail, ...(displayDither ? { SKY_DISPLAY_DITHER: '' } : {}) } });
  const sky = new Mesh(new SphereGeometry(10, 48, 32), material);
  sky.frustumCulled = false;
  // Drawn after the other solid objects, so that hidden sky costs nothing.
  sky.renderOrder = 1;
  return sky;
}

/** Light arriving from the whole sky, for physically based materials. */
export function skyLight(renderer: WebGLRenderer, cloudDetail: number): { texture: Texture; dispose(): void } {
  const scene = new Scene(), sky = createSky(cloudDetail, false), generator = new PMREMGenerator(renderer);
  scene.add(sky);
  const target = generator.fromScene(scene, 0, 0.1, 50);
  sky.geometry.dispose();
  (sky.material as ShaderMaterial).dispose();
  generator.dispose();
  return { texture: target.texture, dispose: () => target.dispose() };
}
