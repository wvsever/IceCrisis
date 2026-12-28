import { Color, NoColorSpace, type Texture } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { float, mix, positionWorld, smoothstep, texture, uniform } from 'three/tsl';

/** Linear working-space colours; metres, Y-up, seconds; never gameplay state. */
export interface SurfaceInputs {
  base: Color;
  upper: Color;
  lowerHeight: number;
  upperHeight: number;
  roughness: number;
  metalness: number;
  map?: Texture;
  /** Borrowed tangent-space normal map, linear data (glTF +Y convention). */
  normalMap?: Texture;
  /** Nonnegative tangent XY strength. Zero disables normal perturbation. */
  normalStrength?: number;
}

export function validateSurfaceInputs(input: SurfaceInputs): void {
  if (input.normalMap && input.normalMap.colorSpace !== NoColorSpace) {
    throw Error('Normal map must be linear data (NoColorSpace)');
  }
  if (input.normalStrength !== undefined &&
      (!input.normalMap || !Number.isFinite(input.normalStrength) || input.normalStrength < 0)) {
    throw Error('Normal strength requires a map and a finite nonnegative value');
  }
  for (const color of [input.base, input.upper]) {
    if (![color.r, color.g, color.b].every(value => Number.isFinite(value) && value >= 0)) {
      throw Error('Surface colour must be finite nonnegative linear RGB');
    }
  }
  if (!Number.isFinite(input.lowerHeight) || !Number.isFinite(input.upperHeight) || input.lowerHeight >= input.upperHeight) {
    throw Error('Surface height interval must be finite and increasing');
  }
  for (const value of [input.roughness, input.metalness]) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw Error('PBR inputs must be in [0, 1]');
  }
}

/** Ascending edges only, including for GLSL generation. */
// Accept any scalar graph node (including swizzles and uniforms), not only conversion nodes.
type ScalarNode = typeof positionWorld.y;

export const heightBlend = (height: ScalarNode, lower: ScalarNode, upper: ScalarNode) =>
  smoothstep(lower, upper, height);

/** Distance haze matching the legacy film curve. Exposure/output conversion belongs to the renderer. */
export const airAmount = (distance: ScalarNode) =>
  float(1).sub(distance.max(0).div(430).pow(1.35).negate().exp());

/**
 * A small shared PBR building block, not a domain material.
 * One graph serves both WebGPURenderer backends. Texture is borrowed and never disposed here.
 * Updating values preserves graph topology. Switching texture identity requires rebuilding the material.
 */
export function createSurface(input: SurfaceInputs) {
  validateSurfaceInputs(input);
  const base = uniform(input.base.clone()), upper = uniform(input.upper.clone());
  const lowerHeight = uniform(input.lowerHeight), upperHeight = uniform(input.upperHeight);
  const roughness = uniform(input.roughness), metalness = uniform(input.metalness);
  const map = input.map, normalMap = input.normalMap;
  const material = new MeshStandardNodeMaterial();
  const color = mix(base, upper, heightBlend(positionWorld.y, lowerHeight, upperHeight));
  material.colorNode = map ? color.mul(texture(map).rgb) : color;
  material.normalMap = normalMap ?? null;
  material.normalScale.setScalar(input.normalStrength ?? 1);
  material.roughnessNode = roughness;
  material.metalnessNode = metalness;
  return {
    material,
    update(next: SurfaceInputs) {
      validateSurfaceInputs(next);
      if (next.map !== map || next.normalMap !== normalMap) throw Error('Surface texture changes require a new material');
      material.normalScale.setScalar(next.normalStrength ?? 1);
      base.value.copy(next.base);
      upper.value.copy(next.upper);
      lowerHeight.value = next.lowerHeight;
      upperHeight.value = next.upperHeight;
      roughness.value = next.roughness;
      metalness.value = next.metalness;
    },
    dispose() { material.dispose(); },
  };
}
