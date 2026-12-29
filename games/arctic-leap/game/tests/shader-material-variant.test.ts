import { describe, expect, it } from 'vitest';
import { Color, DataTexture } from 'three';
import { defineMaterialVariants, admitMaterialVariant } from '../src/rendering/shaders/material-variant';
import { createSurface, surfaceVariant, SURFACE_VARIANTS } from '../src/rendering/shaders/surface';

const axes = [
  { name: 'noise', values: [1, 2] },
  { name: 'foam', values: [false, true] },
];
const contract = defineMaterialVariants('example', 1, axes, 4);
const choice = { noise: 2, foam: true };

describe('WG-03 deterministic material variant contracts', () => {
  it('canonicalizes declaration and selection order without conflating types or revisions', () => {
    const a = contract.select(choice);
    const b = defineMaterialVariants('example', 1, [...axes].reverse(), 4).select({ foam: true, noise: 2 });
    expect(a).toEqual(b);
    expect(contract.combinations).toBe(4);
    expect(contract.select({ noise: 1, foam: true }).key).not.toBe(a.key);
    expect(defineMaterialVariants('example', 2, axes, 4).select(choice).key).not.toBe(a.key);
    const typed = defineMaterialVariants('typed', 1, [{ name: 'axis', values: [1, '1', true] }], 3);
    expect(new Set([1, '1', true].map(axis => typed.select({ axis }).key)).size).toBe(3);
  });

  it('snapshots configuration and rejects undeclared, ambiguous or excessive variants', () => {
    const mutable = [{ name: 'option', values: [true, false] }];
    const frozen = defineMaterialVariants('frozen', 1, mutable, 2);
    mutable[0]!.values.push(true);
    mutable[0]!.name = 'changed';
    expect(frozen.select({ option: false }).choices).toEqual([['option', false]]);
    expect(Object.isFrozen(frozen.axes[0]!.values)).toBe(true);
    expect(Object.isFrozen(frozen.select({ option: false }).choices[0])).toBe(true);
    expect(() => contract.select({ noise: 2 })).toThrow();
    expect(() => contract.select({ ...choice, time: 1 })).toThrow();
    expect(() => contract.select({ noise: 3, foam: true })).toThrow();
    expect(() => contract.select(Object.assign(Object.create({ foam: true }), { noise: 2 }))).toThrow();
    expect(() => defineMaterialVariants('example', 1, axes, 3)).toThrow('exceeds');
    expect(() => defineMaterialVariants('example', 1, [...axes, axes[0]!], 8)).toThrow();
    for (const value of [NaN, Infinity, 0.1, -0, '']) {
      expect(() => defineMaterialVariants('bad', 1, [{ name: 'x', values: [value] }], 1)).toThrow();
    }
    expect(() => defineMaterialVariants('bad', 1, [{ name: 'x', values: [true, true] }], 2)).toThrow();
    expect(defineMaterialVariants('fixed', 1, [], 1).select({}).choices).toEqual([]);
  });

  it('gates features and binding reservations against the observed backend, not requested flags', () => {
    const variant = contract.select(choice);
    const gpu = { isWebGPUBackend: true }, gl = { isWebGLBackend: true };
    const limits = { sampledTextures: 8, samplers: 8 };
    const reserved = { sampledTextures: 6, samplers: 6 };
    const own = { sampledTextures: 2, samplers: 2 };
    const a = admitMaterialVariant(variant, gpu, [], {}, limits, reserved, own);
    const b = admitMaterialVariant(variant, gl, [], {}, limits, reserved, own);
    expect(a).toMatchObject({ status: 'admitted', backend: 'webgpu' });
    expect(b).toMatchObject({ status: 'admitted', backend: 'webgl2' });
    expect(a).not.toEqual(b);
    expect(admitMaterialVariant(variant, {}, [], {}, limits, reserved, own).status).toBe('unsupported');
    expect(admitMaterialVariant(variant, gpu, [], { features: ['shader-f16'] }, limits, reserved, own).status).toBe('unsupported');
    expect(admitMaterialVariant(variant, gpu, ['shader-f16'], { features: ['shader-f16'] }, limits, reserved, own).status).toBe('admitted');
    expect(admitMaterialVariant(variant, gl, ['shader-f16'], { compute: true }, limits, reserved, own).status).toBe('unsupported');
    expect(admitMaterialVariant(variant, gpu, [], {}, undefined, reserved, own).status).toBe('unsupported');
    expect(admitMaterialVariant(variant, gpu, [], {}, limits, reserved, { ...own, samplers: 3 }).status).toBe('rejected');
  });

  it('identifies all eight shared surface branch combinations independently of mutable values', () => {
    const map = new DataTexture(), replacement = new DataTexture();
    const input = { base: new Color(0.2, 0.3, 0.4), upper: new Color(0.5, 0.6, 0.7),
      lowerHeight: -1, upperHeight: 1, roughness: 0.8, metalness: 0 };
    try {
      const keys = new Set<string>();
      for (let mask = 0; mask < 8; mask++) {
        keys.add(surfaceVariant({ ...input, map: mask & 1 ? map : undefined,
          normalMap: mask & 2 ? map : undefined, ormMap: mask & 4 ? map : undefined }).key);
      }
      expect(keys.size).toBe(SURFACE_VARIANTS.combinations);
      const surface = createSurface({ ...input, map });
      try {
        const before = surface.variant.key;
        surface.update({ ...input, map, roughness: 0.2 });
        expect(surface.variant.key).toBe(before);
        expect(surfaceVariant({ ...input, map: replacement }).key).toBe(before);
        // Same declared topology does not grant resource substitution.
        expect(() => surface.update({ ...input, map: replacement })).toThrow('new material');
      } finally { surface.dispose(); }
    } finally { map.dispose(); replacement.dispose(); }
  });
});
