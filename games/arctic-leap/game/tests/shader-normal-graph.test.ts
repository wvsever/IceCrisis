import { describe, expect, it, vi } from 'vitest';
import { Color, DataTexture, SRGBColorSpace } from 'three';
import { validateSurfaceInputs } from '../src/rendering/shaders/surface';
import { inspectGraphBuild } from '../src/rendering/shaders/graph-diagnostics';

const input = { base: new Color(0.4, 0.4, 0.4), upper: new Color(0.4, 0.4, 0.4),
  lowerHeight: -1, upperHeight: 1, roughness: 0.8, metalness: 0 };

describe('shared normal input contract', () => {
  it('accepts linear tangent-space data and nonnegative strength', () => {
    const normalMap = new DataTexture();
    try {
      expect(() => validateSurfaceInputs({ ...input, normalMap, normalStrength: 0 })).not.toThrow();
      expect(() => validateSurfaceInputs({ ...input, normalMap, normalStrength: 2 })).not.toThrow();
      for (const normalStrength of [-1, NaN, Infinity]) {
        expect(() => validateSurfaceInputs({ ...input, normalMap, normalStrength })).toThrow();
      }
      normalMap.colorSpace = SRGBColorSpace;
      expect(() => validateSurfaceInputs({ ...input, normalMap })).toThrow('linear data');
      expect(() => validateSurfaceInputs({ ...input, normalStrength: 1 })).toThrow();
    } finally { normalMap.dispose(); }
  });
});

describe('graph build diagnostic', () => {
  it('rejects fallback and unknown before invoking the operation', async () => {
    const compile = vi.fn(async () => {});
    for (const backend of [{ isWebGLBackend: true }, {}]) {
      expect((await inspectGraphBuild('webgpu', backend, 'test', compile)).status).toBe('rejected');
    }
    expect(compile).not.toHaveBeenCalled();
  });

  it('preserves failures and distinguishes promise completion from execution', async () => {
    const backend = { isWebGPUBackend: true };
    expect(await inspectGraphBuild('webgpu', backend, 'good', async () => {}))
      .toEqual({ status: 'completed', actual: 'webgpu', label: 'good' });
    expect(await inspectGraphBuild('webgpu', backend, 'bad', async () => { throw Error('graph error'); }))
      .toEqual({ status: 'failed', actual: 'webgpu', label: 'bad', reason: 'graph error' });
  });
});
