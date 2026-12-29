import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three';
import { AURORA_GLSL } from './aurora';
import { atmosphericResponse, ATMOSPHERIC_SCATTERING_GLSL } from './atmospheric-scattering';
import { DAYLIGHT, dimmed, type LightProfile, type Radiance } from './light';

const vec = (v: Vector3) => `vec3(${v.toArray().map((n) => n.toFixed(5)).join(', ')})`;
const glslColor = (c: Radiance) => `vec3(${c.map(n => n.toFixed(5)).join(', ')})`;

export const sunGlsl = ({ sun }: LightProfile) => `const vec3 SUN = ${vec(sun.direction)};`;

/** Reference ray used for the distant water and painted land, above the waterline. */
export const HORIZON_RISE = 0.012;

/** Clear-air component of skyColor in linear radiance, for normalized direction inputs. */
export function clearSkyRadiance(x: number, y: number, z: number, light: LightProfile = DAYLIGHT): [number, number, number] {
  const { direction } = light.sun, { horizon, middle, zenith, glow: solar } = light.sky;
  const h = Math.max(y, 0), mu = x * direction.x + y * direction.y + z * direction.z;
  const a = 1 - Math.exp(-h * 8), b = 1 - Math.exp(-h * 1.5);
  const { molecular, aerosol } = atmosphericResponse(h, mu);
  const channel = (i: 0 | 1 | 2) => ((horizon[i] * (1 - a) + middle[i] * a) * (1 - b) + zenith[i] * b) * molecular + solar[i] * aerosol;
  return [channel(0), channel(1), channel(2)];
}

/** Directional horizon reference; the cloud layer begins above this elevation. */
export function horizonRadiance(heading: number, light: LightProfile = DAYLIGHT): [number, number, number] {
  const length = Math.hypot(1, HORIZON_RISE);
  return clearSkyRadiance(Math.sin(heading) / length, HORIZON_RISE / length, Math.cos(heading) / length, light);
}

/** Shared low-frequency sky radiance for the dome, environment map and water.
 * High-frequency cirrus detail is dome-only; the ocean uses the bounded broad layer.
 */
export const skyGlsl = (light: LightProfile) => /* glsl */ `
${sunGlsl(light)}
${ATMOSPHERIC_SCATTERING_GLSL}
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
vec3 skyColor(vec3 d, out float transmission) {
  transmission = 1.0;
  float h = max(d.y, 0.0), mu = dot(d, SUN), s = max(mu, 0.0);
  vec3 c = mix(${glslColor(light.sky.horizon)}, ${glslColor(light.sky.middle)}, 1.0 - exp(-h * 8.0));
  c = mix(c, ${glslColor(light.sky.zenith)}, 1.0 - exp(-h * 1.5));
  vec2 response = atmosphericResponse(h, mu);
  c = c * response.x + ${glslColor(light.sky.glow)} * response.y;
  // Continuous around the entire horizon; avoid atan seams and undefined reversed smoothstep.
  if (h > ${HORIZON_RISE.toFixed(3)} && h < 0.19) {
    vec2 p = d.xz * 5.0 + vec2(0.0, h * 26.0);
    float shape = 0.68 * skyNoise(p) + 0.32 * skyNoise(p * 2.13 + 7.3);
    float bank = smoothstep(0.42, 0.76, shape) * smoothstep(${HORIZON_RISE.toFixed(3)}, 0.035, h) *
      (1.0 - smoothstep(0.05, 0.19, h));
    vec3 lit = mix(${glslColor(light.sky.cloud)}, ${glslColor(light.sky.cloudAtSun)}, pow(s, 4.0));
    float opacity = bank * 0.60;
    c = mix(c, lit * 0.94, opacity);
    transmission = 1.0 - opacity;
  }
  return c;
}
// Retain the shared low-frequency radiance interface for water and horizon consumers.
vec3 skyColor(vec3 d) {
  float transmission;
  return skyColor(d, transmission);
}`;

const vertexShader = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w;
}`;

const NIGHT_GLSL = /* glsl */ `
${AURORA_GLSL}
uniform float uScreen; // height of the picture in pixels
/** One star at most in each cell of a cube around the viewer, never smaller than a pixel, so it does not twinkle as the camera turns. */
float stars(vec3 d) {
  vec3 a = abs(d), q = a.x > a.y && a.x > a.z ? vec3(d.yz / a.x, sign(d.x)) : a.y > a.z ? vec3(d.xz / a.y, 2.0 * sign(d.y)) : vec3(d.xy / a.z, 3.0 * sign(d.z));
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float size = i == 0 ? 26.0 : 61.0;
    vec2 p = q.xy * size, cell = floor(p) + q.z * 131.0 + float(i) * 57.0;
    float own = skyHash(cell), radius = max(0.026, 1.05 * size / uScreen);
    vec2 at = 0.2 + 0.6 * vec2(skyHash(cell + 3.1), skyHash(cell + 9.7));
    // Few are bright, many are faint.
    float power = pow(own, 11.0) * (i == 0 ? 1.0 : 0.45);
    sum += power * (1.0 - smoothstep(radius * 0.25, radius, length(fract(p) - at)));
  }
  return sum;
}
/** Dark plains on a bright disc. */
float moonFace(vec3 d) {
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), SUN)), up = cross(SUN, side);
  vec2 p = vec2(dot(d, side), dot(d, up)) / 0.0253;
  return 1.0 - 0.45 * smoothstep(0.42, 0.68, 0.7 * skyNoise(p * 1.7 + 4.0) + 0.3 * skyNoise(p * 4.6 + 1.0));
}`;
const NIGHT_SKY = (stars: number) => /* glsl */ `
    // Thin air near the horizon swallows the stars, and the moon outshines those around it.
    color += transmission * vec3(0.86, 0.93, 1.0) * stars(d) * ${stars.toFixed(2)} * smoothstep(0.03, 0.25, d.y) * (1.0 - smoothstep(0.98, 0.9995, dot(d, SUN)));
    // Anchor the integration offset to sky direction, not screen pixels. Camera
    // movement no longer resamples unrelated noise in the luminous curtains.
    float auroraJitter = 0.35 + 0.30 * skyNoise(d.xz * 16.0 + d.y * 11.0);
    color += transmission * aurora(d, auroraJitter);`;

const fragmentShader = (light: LightProfile) => /* glsl */ `
varying vec3 vDirection;
${skyGlsl(light)}
${light.night ? NIGHT_GLSL : ''}
float cloud(vec2 p) {
  float sum = 0.0, size = 0.5;
  for (int i = 0; i < CLOUD_DETAIL; i++) { sum += size * skyNoise(p); p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.3; size *= 0.5; }
  return sum;
}
void main() {
  vec3 d = normalize(vDirection);
  float transmission;
  vec3 color = skyColor(d, transmission);
  if (d.y > 0.0) {
    // Thin high cirrus, drawn out by the wind; the shared radiance supplies the low cloud bank.
    vec2 p = d.xz / (d.y + 0.16);
    float warp = cloud(p * 0.7 + 3.0);
    float streaks = smoothstep(0.56, 0.98, cloud(vec2(p.x * 0.55 + p.y * 0.25, p.y * 1.5 - p.x * 0.5) + warp * 1.6));
    float glow = pow(max(dot(d, SUN), 0.0), 4.0);
    vec3 lit = mix(${glslColor(light.sky.cloud)}, ${glslColor(light.sky.cloudAtSun)}, glow);
    float cirrusOpacity = streaks * 0.55 * smoothstep(0.03, 0.22, d.y);
    color = mix(color, lit, cirrusOpacity);
    transmission *= 1.0 - cirrusOpacity;
    ${light.night ? NIGHT_SKY(light.night.stars) : ''}
    #ifdef SKY_DIRECT_DISC
    color += transmission * ${glslColor(light.sky.disc)} * smoothstep(${(light.sky.discEdge ?? [0.99955])[0]}, ${(light.sky.discEdge ?? [0, 0.9998])[1]}, dot(d, SUN)) * ${light.sky.discStrength.toFixed(1)}${light.night ? ' * moonFace(d)' : ''};
    #endif
  } else {
    // Seen through the water, and as light from below.
    color = mix(color, vec3(0.006, 0.042, 0.066)${dimmed(light)}, (1.0 - smoothstep(-0.04, 0.0, d.y)));
  }
  // Screen-space dither is for display only, never baked into the environment map.
  #ifdef SKY_DISPLAY_DITHER
    color += (skyHash(gl_FragCoord.xy) - 0.5) / 255.0;
  #endif
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** What the shaders with northern lights in them need to be told. */
export const nightDefines = ({ night }: LightProfile, steps: number) => night ? { AURORA_STEPS: steps, AURORA_LIGHT: night.aurora.toFixed(3) } : {};

export function createSky(cloudDetail: number, light: LightProfile = DAYLIGHT, displayDither = true, steps = 18): Mesh<SphereGeometry, ShaderMaterial> {
  return createSkyForPurpose(cloudDetail, light, 'display', displayDither, steps);
}

/** The visible sky and the indirect-only lighting bake share the same radiance
 * model, but direct sunlight must not be baked into PMREM as well as a sun light. */
export function createSkyForPurpose(cloudDetail: number, light: LightProfile, purpose: 'display' | 'environment', displayDither = true, steps = 18): Mesh<SphereGeometry, ShaderMaterial> {
  const display = purpose === 'display';
  const material = new ShaderMaterial({ vertexShader, fragmentShader: fragmentShader(light), side: BackSide, depthWrite: false, toneMapped: display, defines: { CLOUD_DETAIL: cloudDetail, ...(display ? { SKY_DIRECT_DISC: '' } : {}), ...(display && displayDither ? { SKY_DISPLAY_DITHER: '' } : {}), ...nightDefines(light, steps) }, uniforms: light.night ? { uAurora: { value: 0 }, uScreen: { value: 720 } } : {} });
  const sky = new Mesh(new SphereGeometry(10, 48, 32), material);
  sky.frustumCulled = false;
  // Drawn after the other solid objects, so that hidden sky costs nothing.
  sky.renderOrder = 1;
  return sky;
}

/** Light arriving from the whole sky, for physically based materials. */
export function skyLight(renderer: WebGLRenderer, cloudDetail: number, light: LightProfile = DAYLIGHT): { texture: Texture; dispose(): void } {
  const scene = new Scene(), sky = createSkyForPurpose(cloudDetail, light, 'environment');
  try {
    const generator = new PMREMGenerator(renderer);
    try {
      scene.add(sky);
      const target = generator.fromScene(scene, 0, 0.1, 50);
      return { texture: target.texture, dispose: () => target.dispose() };
    } finally {
      generator.dispose();
    }
  } finally {
    scene.remove(sky);
    sky.geometry.dispose();
    sky.material.dispose();
  }
}
