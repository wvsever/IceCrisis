import { Color, NoColorSpace, type Texture } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { float, mix, positionWorld, smoothstep, texture, uniform } from 'three/tsl';
import { packedOrm } from './orm';
import type { MaterialBindingBudget } from './binding-budget';
import { defineMaterialVariants } from './material-variant';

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
  /** Borrowed packed linear occlusion/roughness/metalness map, one UV transform. */
  ormMap?: Texture;
  occlusionStrength?: number;
}

export function validateSurfaceInputs(input: SurfaceInputs): void {
  if (input.ormMap && input.ormMap.colorSpace !== NoColorSpace) {
    throw Error('ORM map must be linear data (NoColorSpace)');
  }
  if (input.occlusionStrength !== undefined &&
      (!input.ormMap || !Number.isFinite(input.occlusionStrength) ||
        input.occlusionStrength < 0 || input.occlusionStrength > 1)) {
    throw Error('Occlusion strength requires a map and a value in [0, 1]');
  }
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

/** Conservative explicit fragment texture slots, before renderer reservations. */
export function surfaceBindings(input: SurfaceInputs): MaterialBindingBudget {
  const count = Number(!!input.map) + Number(!!input.normalMap) + Number(!!input.ormMap);
  return { sampledTextures: count, samplers: count };
}

/** Declared application-level graph branches; not a complete Three pipeline key. */
export const SURFACE_VARIANTS = defineMaterialVariants('shared-surface', 1, [
  { name: 'baseMap', values: [false, true] },
  { name: 'normalMap', values: [false, true] },
  { name: 'ormMap', values: [false, true] },
], 8);

export function surfaceVariant(input: SurfaceInputs) {
  return SURFACE_VARIANTS.select({
    baseMap: !!input.map, normalMap: !!input.normalMap, ormMap: !!input.ormMap,
  });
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
  const map = input.map, normalMap = input.normalMap, ormMap = input.ormMap;
  const aoStrength = uniform(input.occlusionStrength ?? 1);
  const material = new MeshStandardNodeMaterial();
  const color = mix(base, upper, heightBlend(positionWorld.y, lowerHeight, upperHeight));
  material.colorNode = map ? color.mul(texture(map).rgb) : color;
  material.normalMap = normalMap ?? null;
  material.normalScale.setScalar(input.normalStrength ?? 1);
  if (ormMap) {
    const orm = packedOrm(texture(ormMap).rgb, roughness, metalness, aoStrength);
    material.aoNode = orm.ao;
    material.roughnessNode = orm.roughness;
    material.metalnessNode = orm.metalness;
  } else {
    material.roughnessNode = roughness;
    material.metalnessNode = metalness;
  }
  return {
    material,
    variant: surfaceVariant(input),
    update(next: SurfaceInputs) {
      validateSurfaceInputs(next);
      if (next.map !== map || next.normalMap !== normalMap || next.ormMap !== ormMap) throw Error('Surface texture changes require a new material');
      material.normalScale.setScalar(next.normalStrength ?? 1);
      base.value.copy(next.base);
      upper.value.copy(next.upper);
      lowerHeight.value = next.lowerHeight;
      upperHeight.value = next.upperHeight;
      aoStrength.value = next.occlusionStrength ?? 1;
      roughness.value = next.roughness;
      metalness.value = next.metalness;
    },
    dispose() { material.dispose(); },
  };
}
