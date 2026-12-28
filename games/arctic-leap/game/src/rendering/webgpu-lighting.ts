import { AgXToneMapping, BackSide, DirectionalLight, Mesh, Scene, SphereGeometry } from 'three';
import { MeshBasicNodeMaterial, PMREMGenerator, type Node, type WebGPURenderer } from 'three/webgpu';
import { float, fog, mix, positionLocal, positionView, smoothstep, vec2, vec3 } from 'three/tsl';
import { DAYLIGHT, type LightProfile, type Radiance } from './light';
import type { Quality } from './quality';

const rgb = (c: Radiance) => vec3(c[0], c[1], c[2]);
const hash = (p: Node<'vec2'>) => p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract();
const noise = (p: Node<'vec2'>) => {
  const i = p.floor(), f = p.fract();
  const u = f.mul(f).mul(vec2(3, 3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x),
    mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
};

/** Linear-radiance sky shared by the node dome and environment bake.
 * Pass a normalized world-space direction for ocean reflections.
 * The lower hemisphere is deliberately dark; the solar disc is optional
 * to avoid double-counting direct sunlight in the environment bake.
 */
export function daylightRadianceNode(direction = positionLocal.normalize(), light: LightProfile = DAYLIGHT, cloudDetail = 3, solarDisc = true) {
  const d = direction;
  const h = d.y.max(0);
  const s = d.dot(vec3(light.sun.direction.x, light.sun.direction.y, light.sun.direction.z)).max(0);
  const clear = mix(mix(rgb(light.sky.horizon), rgb(light.sky.middle), h.mul(-8).exp().oneMinus()),
    rgb(light.sky.zenith), h.mul(-1.5).exp().oneMinus())
    .add(rgb(light.sky.glow).mul(s.pow(6).mul(h.mul(-4).exp()).mul(0.22).add(s.pow(60).mul(0.35))));
  const lit = mix(rgb(light.sky.cloud), rgb(light.sky.cloudAtSun), s.pow(4));
  const p = d.xz.mul(5).add(vec2(0, h.mul(26)));
  const shape = noise(p).mul(0.68).add(noise(p.mul(2.13).add(7.3)).mul(0.32));
  const bank = smoothstep(0.42, 0.76, shape).mul(smoothstep(0.012, 0.035, h))
    .mul(smoothstep(0.05, 0.19, h).oneMinus());
  const broad = mix(clear, lit.mul(0.94), bank.mul(0.60));
  // A bounded static graph (no time-driven flicker or extra render pass).
  // Avoid division by zero for below-horizon directions.
  const projected = d.xz.div(h.add(0.16));
  let sample: Node<'vec2'> = vec2(projected.x.mul(0.55).add(projected.y.mul(0.25)),
    projected.y.mul(1.5).sub(projected.x.mul(0.5)));
  let sum: Node<'float'> = float(0);
  for (let i = 0; i < Math.min(6, Math.max(0, Math.floor(cloudDetail))); i++) {
    sum = sum.add(noise(sample).mul(0.5 ** (i + 1)));
    sample = sample.mul(2.01).add(7.3);
  }
  const cirrus = smoothstep(0.56, 0.98, sum).mul(smoothstep(0.03, 0.22, h)).mul(0.55);
  const upper = mix(broad, lit, cirrus);
  const disc = solarDisc ? rgb(light.sky.disc).mul(smoothstep(0.99955, 0.9998, s)).mul(light.sky.discStrength) : vec3(0, 0, 0);
  return mix(upper.add(disc), vec3(0.006, 0.042, 0.066), smoothstep(-0.04, 0, d.y).oneMinus());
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

/** The sky draws before opaque geometry; it never writes depth or casts shadows. */
export function createNodeSky(cloudDetail: number, light: LightProfile = DAYLIGHT, display = true) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, depthTest: false, toneMapped: display, fog: false });
  material.colorNode = daylightRadianceNode(positionLocal.normalize(), light, cloudDetail, display);
  const sky = new Mesh(new SphereGeometry(10, 48, 32), material);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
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

/** Built-in node-compatible film response, not parity with the legacy custom GLSL curve. */
export function useNodeFilm(renderer: WebGPURenderer, light: LightProfile = DAYLIGHT) {
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = light.exposure;
}
