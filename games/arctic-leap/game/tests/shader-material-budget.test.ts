import { describe, expect, it } from 'vitest';
import { Color, DataTexture, SRGBColorSpace } from 'three';
import { surfaceBindings, validateSurfaceInputs } from '../src/rendering/shaders/surface';
import { checkMaterialBindings } from '../src/rendering/shaders/binding-budget';

const input = { base: new Color(0.4, 0.4, 0.4), upper: new Color(0.4, 0.4, 0.4),
  lowerHeight: -1, upperHeight: 1, roughness: 0.8, metalness: 0.5 };
const limits = { sampledTextures: 16, samplers: 12 };
const reserved = { sampledTextures: 10, samplers: 9 };
const gpu = { isWebGPUBackend: true };

describe('packed ORM contract', () => {
  it('requires linear packed data and finite bounded AO strength', () => {
    const map = new DataTexture();
    try {
      expect(() => validateSurfaceInputs({ ...input, ormMap: map, occlusionStrength: 0 })).not.toThrow();
      expect(() => validateSurfaceInputs({ ...input, ormMap: map, occlusionStrength: 1 })).not.toThrow();
      for (const occlusionStrength of [-1, 1.1, Infinity, NaN]) {
        expect(() => validateSurfaceInputs({ ...input, ormMap: map, occlusionStrength })).toThrow();
      }
      expect(() => validateSurfaceInputs({ ...input, occlusionStrength: 1 })).toThrow();
      map.colorSpace = SRGBColorSpace;
      expect(() => validateSurfaceInputs({ ...input, ormMap: map })).toThrow('linear data');
    } finally { map.dispose(); }
  });

  it('conservatively counts slots rather than assuming texture deduplication', () => {
    const map = new DataTexture();
    try {
      expect(surfaceBindings(input)).toEqual({ sampledTextures: 0, samplers: 0 });
      expect(surfaceBindings({ ...input, map, normalMap: map, ormMap: map }))
        .toEqual({ sampledTextures: 3, samplers: 3 });
    } finally { map.dispose(); }
  });
});

describe('explicit material binding budget', () => {
  it('admits exact available capacity for either observed backend', () => {
    for (const backend of [gpu, { isWebGLBackend: true }]) {
      expect(checkMaterialBindings(backend, limits, reserved, { sampledTextures: 6, samplers: 3 }))
        .toEqual({ status: 'within-budget', sampledTextures: 6, samplers: 3 });
    }
  });

  it('fails closed on missing backend or limits and rejects independent overages', () => {
    const material = { sampledTextures: 3, samplers: 3 };
    expect(checkMaterialBindings({}, limits, reserved, material).status).toBe('unsupported');
    expect(checkMaterialBindings(gpu, undefined, reserved, material).status).toBe('unsupported');
    for (const bad of [{ sampledTextures: 7, samplers: 3 }, { sampledTextures: 3, samplers: 4 },
      { sampledTextures: -1, samplers: 0 }, { sampledTextures: NaN, samplers: 0 },
      { sampledTextures: Number.MAX_SAFE_INTEGER, samplers: 0 }]) {
      expect(checkMaterialBindings(gpu, limits, reserved, bad).status).toBe('rejected');
    }
    expect(checkMaterialBindings(gpu, limits, { sampledTextures: 17, samplers: 0 }, material).status).toBe('rejected');
  });
});
