import { BackSide, CustomToneMapping, DirectionalLight, Mesh, Scene, SphereGeometry } from 'three';
import { MeshBasicNodeMaterial, PMREMGenerator, type Node, type WebGPURenderer } from 'three/webgpu';
import { agxToneMapping, cameraProjectionMatrix, float, Fn, fog, If, max, mix, modelViewMatrix, positionLocal, positionView, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { FILM_SHOULDER } from './film';
import { DAYLIGHT, type LightProfile, type Radiance } from './light';
import type { Quality } from './quality';
import { valueNoise2D } from './shaders/noise';
import { nodeNightRadiance, type NodeNightOptions } from './node-night-sky';
import { moonDiscNode } from './node-moon';
import { SCATTERING } from './atmospheric-scattering';

const rgb = (c: Radiance) => vec3(c[0], c[1], c[2]);

/** TSL counterpart of the CPU/GLSL scattering reference. */
export function atmosphericResponseNode(elevation: Node<'float'>, cosine: Node<'float'>) {
  const c = SCATTERING, mu = cosine.clamp(-1, 1);
  const phase = (g: number) => {
    const peak = (1 - g) ** 2;
    return float(peak).div(mu.oneMinus().mul(2 * g).add(peak)).pow(1.5);
  };
  const molecular = mu.mul(mu).add(1).mul(0.5 * c.rayleighStrength).add(c.rayleighBase);
  const aerosol = phase(c.broadG).mul(c.broadStrength).mul(elevation.max(0).mul(-c.horizonFalloff).exp())
    .add(phase(c.forwardG).mul(c.forwardStrength));
  return { molecular, aerosol };
}

/** Profile-authored angular edges in cosine space, matching the legacy sky.
 * Keep the default for existing daylight and profiles without an override. */
export function lightDiscEdges(light: LightProfile): readonly [number, number] {
  return light.sky.discEdge ?? [0.99955, 0.9998];
}

/** Linear lower-hemisphere water radiance, not a second ambient light.
 * Match the legacy sky's night attenuation before exposure or tone mapping.
 * Used by the display dome, environment bake and analytic ocean reflections. */
export function lowerSkyRadiance(light: LightProfile): Radiance {
  const fill = light.night?.fill ?? [1, 1, 1];
  return [0.006 * fill[0], 0.042 * fill[1], 0.066 * fill[2]];
}

/** Bounded quality-dependent cloud work, shared by dome and environment. */
export function cloudOctaves(detail: number) {
  const high = Number.isFinite(detail) ? Math.min(6, Math.max(0, Math.floor(detail))) : 0;
  return { cirrus: high, middle: high === 0 ? 0 : Math.min(4, Math.max(1, high - 2)) };
}

/** A stylized single-scattering cloud approximation: thicker optical depth
 * increases opacity while the sun-facing edge is lit more strongly.
 * No volumetric ray march, temporal jitter, textures or additional pass.
 */
function middleCloud(direction: Node<'vec3'>, elevation: Node<'float'>, sunAlignment: Node<'float'>,
  light: LightProfile, octaves: number, strength: Node<'float'>) {
  const projected = direction.xz.div(elevation.add(0.24));
  let p: Node<'vec2'> = vec2(projected.x.mul(1.7).add(projected.y.mul(0.42)),
    projected.y.mul(2.5).sub(projected.x.mul(0.28))).add(vec2(13.7, 7.1));
  let density: Node<'float'> = float(0);
  let weight = 0;
  for (let i = 0; i < octaves; i++) {
    const w = 0.5 ** (i + 1);
    density = density.add(valueNoise2D(p).mul(w));
    weight += w;
    p = vec2(p.x.mul(1.73).sub(p.y.mul(1.05)), p.x.mul(1.05).add(p.y.mul(1.73))).add(7.3);
  }
  const cover = smoothstep(0.32, 0.68, density.div(Math.max(weight, 0.001)));
  const envelope = smoothstep(0.025, 0.12, elevation).mul(smoothstep(0.42, 0.8, elevation).oneMinus());
  const opticalDepth = cover.mul(envelope).mul(strength.clamp(0, 1));
  const opacity = opticalDepth.mul(-1.7).exp().oneMinus();
  const rim = sunAlignment.pow(6).mul(cover.oneMinus()).mul(0.24);
  const shaded = rgb(light.sky.cloud).mul(mix(float(0.65), float(0.95), cover.oneMinus()));
  const color = mix(shaded, rgb(light.sky.cloudAtSun), sunAlignment.pow(4)).add(rgb(light.sky.glow).mul(rim));
  return { color, opacity };
}

/** Reference for independent optical layers, using the same bounded opacity law as the graph. */
export function cloudTransmission(opacities: readonly number[]): number {
  return opacities.reduce((remaining, opacity) => remaining * (1 - Math.min(1, Math.max(0, opacity))), 1);
}

export function cloudTransmissionNode(bank: Node<'float'>, cirrus: Node<'float'>, middle: Node<'float'>) {
  return bank.clamp(0, 1).oneMinus().mul(cirrus.clamp(0, 1).oneMinus()).mul(middle.clamp(0, 1).oneMinus());
}

/** Linear-radiance sky shared by the node dome and environment bake.
 * Pass a normalized world-space direction for ocean reflections.
 * The lower hemisphere is deliberately dark; the solar disc is optional
 * to avoid double-counting direct sunlight in the environment bake.
 */
export function daylightRadianceNode(direction = positionLocal.normalize(), light: LightProfile = DAYLIGHT, cloudDetail = 3, solarDisc = true, layeredStrength: Node<'float'> = float(1), nightOptions?: NodeNightOptions) {
  const d = direction;
  const octaves = cloudOctaves(cloudDetail);
  const h = d.y.max(0);
  const mu = d.dot(vec3(light.sun.direction.x, light.sun.direction.y, light.sun.direction.z));
  const s = mu.max(0);
  const response = atmosphericResponseNode(h, mu);
  const clear = mix(mix(rgb(light.sky.horizon), rgb(light.sky.middle), h.mul(-8).exp().oneMinus()),
    rgb(light.sky.zenith), h.mul(-1.5).exp().oneMinus()).mul(response.molecular)
    .add(rgb(light.sky.glow).mul(response.aerosol));
  const lit = mix(rgb(light.sky.cloud), rgb(light.sky.cloudAtSun), s.pow(4));
  const p = d.xz.mul(5).add(vec2(0, h.mul(26)));
  // Low clouds only exist in this band. Most rays that the water reflects pass above it, and its haze lies below.
  const bank = Fn(() => {
    const cover = float(0).toVar();
    If(h.greaterThan(0.012).and(h.lessThan(0.19)), () => {
      const shape = valueNoise2D(p).mul(0.68).add(valueNoise2D(p.mul(2.13).add(7.3)).mul(0.32));
      cover.assign(smoothstep(0.42, 0.76, shape).mul(smoothstep(0.012, 0.035, h)).mul(smoothstep(0.05, 0.19, h).oneMinus()));
    });
    return cover;
  })();
  const broad = mix(clear, lit.mul(0.94), bank.mul(0.60));
  // A bounded static graph (no time-driven flicker or extra render pass).
  // Avoid division by zero for below-horizon directions.
  const projected = d.xz.div(h.add(0.16));
  let sample: Node<'vec2'> = vec2(projected.x.mul(0.55).add(projected.y.mul(0.25)),
    projected.y.mul(1.5).sub(projected.x.mul(0.5)));
  let sum: Node<'float'> = float(0);
  for (let i = 0; i < octaves.cirrus; i++) {
    sum = sum.add(valueNoise2D(sample).mul(0.5 ** (i + 1)));
    sample = sample.mul(2.01).add(7.3);
  }
  const cirrus = smoothstep(0.56, 0.98, sum).mul(smoothstep(0.03, 0.22, h)).mul(0.55);
  const high = mix(broad, lit, cirrus);
  const layer = octaves.middle > 0 ? middleCloud(d, h, s, light, octaves.middle, layeredStrength) : null;
  const upper = layer ? mix(high, layer.color, layer.opacity) : high;
  // The direct disc is behind all cloud layers; do not add unattenuated sunlight
  // on top of a cloud. The broad atmospheric glow remains part of sky radiance.
  const transmission = cloudTransmissionNode(bank.mul(0.60), cirrus, layer?.opacity ?? float(0));
  const [discRim, discCore] = lightDiscEdges(light);
  const discMask = solarDisc
    ? (light.night ? moonDiscNode(d, s, light.sun.direction, discRim, discCore) : smoothstep(discRim, discCore, s))
    : float(0);
  const disc = rgb(light.sky.disc).mul(discMask).mul(light.sky.discStrength).mul(transmission);
  const celestial = light.night && nightOptions
    ? nodeNightRadiance(d, s, light.night, cloudDetail, nightOptions).mul(transmission)
    : vec3(0, 0, 0);
  return mix(upper.add(disc).add(celestial), rgb(lowerSkyRadiance(light)), smoothstep(-0.04, 0, d.y).oneMinus());
}

/** Shared atmospheric extinction scale in metres, matching the legacy film curve. */
export const DAYLIGHT_EXTINCTION = { distance: 430, exponent: 1.35 } as const;

/** CPU reference for regression and visual diagnostic measurements. */
export function daylightHazeFactor(distance: number): number {
  return -Math.expm1(-Math.pow(Math.max(distance, 0) / DAYLIGHT_EXTINCTION.distance, DAYLIGHT_EXTINCTION.exponent));
}

/** Same extinction law as the legacy film shader, for node-material consumers.
 * Distance is positive view-space metres, not normalized device depth.
 */
export function daylightHazeNode(distance: Node<'float'>) {
  return distance.max(0).div(DAYLIGHT_EXTINCTION.distance).pow(DAYLIGHT_EXTINCTION.exponent).negate().exp().oneMinus();
}

/** Scene-level aerial perspective, without a post-processing pass or depth texture.
 * Assign to the node renderer's scene.fogNode; the legacy scene is unchanged.
 * Materials with fog=false (sky, gameplay cues) opt out. Strength is a cosmetic
 * diagnostic/quality control, normally 1; pass a uniform to compare without rebuilding.
 * View depth deliberately matches the legacy extinction convention.
 */
export function createDaylightFog(light: LightProfile = DAYLIGHT, strength: Node<'float'> = float(1)) {
  return fog(vec3(light.haze.r, light.haze.g, light.haze.b),
    daylightHazeNode(positionView.z.negate()).mul(strength.clamp(0, 1)));
}

/** The sky never writes depth or casts shadows. The one in view lies at the far end of the depth range and is drawn after
 * the other solid objects, so that hidden sky costs nothing. The one for the environment is alone in its scene. */
export function createNodeSky(cloudDetail: number, light: LightProfile = DAYLIGHT, display = true, layeredStrength: Node<'float'> = float(1), time: Node<'float'> = float(0), nightStrength: Node<'float'> = float(1)) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, depthTest: display, toneMapped: display, fog: false });
  material.colorNode = Fn(() => {
    const direction = positionLocal.normalize().toVar(), color = rgb(lowerSkyRadiance(light)).toVar();
    // Everything below shows through the water in one colour.
    If(direction.y.greaterThan(-0.04), () => {
      color.assign(daylightRadianceNode(direction, light, cloudDetail, display, layeredStrength,
        light.night ? { time, strength: nightStrength, display } : undefined));
    });
    return color;
  })();
  if (display) {
    const place = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionLocal, 1)));
    material.vertexNode = vec4(place.xy, place.w, place.w);
  }
  const sky = new Mesh(new SphereGeometry(10, 48, 32), material);
  sky.frustumCulled = false;
  sky.renderOrder = display ? 1 : -1000;
  return sky;
}

/** Backend-neutral directional source. The scene owner moves the target as the bear moves. */
export function createDaylightSun(quality: Quality, light: LightProfile = DAYLIGHT) {
  const sun = new DirectionalLight(light.sun.color, light.sun.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = (32 / quality.shadowSize) * 1.5;
  sun.shadow.bias = -0.0001;
  return sun;
}

/** Call only after renderer.init(). Owns the PMREM target, not the renderer. */
export function createNodeSkyLight(renderer: WebGPURenderer, cloudDetail: number, light: LightProfile = DAYLIGHT) {
  const scene = new Scene(), sky = createNodeSky(cloudDetail, light, false);
  const generator = new PMREMGenerator(renderer);
  scene.add(sky);
  try {
    const target = generator.fromScene(scene, 0, 0.1, 50);
    return { texture: target.texture, dispose: () => target.dispose() };
  } finally {
    generator.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
  }
}

/** The film curve of `film` as a node: AgX by itself is flat and never reaches white, so contrast and brightness are put back, and the brightest values are rolled off together. */
export const filmNode = (color: Node<'vec3'>, exposure: Node<'float'>) => {
  const { knee, peak, width, divisor } = FILM_SHOULDER;
  const c = vec3(agxToneMapping(color, exposure) as Node<'vec3'>).clamp(0, 1).pow(vec3(1.9)).mul(1.2).toVar(), top = max(c.r, max(c.g, c.b)).toVar();
  const over = top.sub(knee).clamp(0, width), reduction = top.sub(peak).max(0).add(over.mul(over).div(divisor));
  return c.mul(reduction.div(top.max(knee)).oneMinus());
};

/** The same picture colours as the WebGL game. */
export function useNodeFilm(renderer: WebGPURenderer, light: LightProfile = DAYLIGHT) {
  if (!renderer.library.getToneMappingFunction(CustomToneMapping)) renderer.library.addToneMapping(filmNode as never, CustomToneMapping);
  renderer.toneMapping = CustomToneMapping;
  renderer.toneMappingExposure = light.exposure;
}
