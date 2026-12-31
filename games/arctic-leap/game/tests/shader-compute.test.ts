import { describe, expect, it } from 'vitest';
import { shaderCapabilities } from '../../../../arctic-engine/gpu/capabilities.ts';
import { planStorageDispatch, type StorageDispatchLimits } from '../src/rendering/shaders/compute';

const webgpu = shaderCapabilities({ isWebGPUBackend: true }, ['shader-f16']);
const limits: StorageDispatchLimits = {
  maxBufferSize: 4096, maxStorageBufferBindingSize: 2048, maxStorageBuffersPerShaderStage: 4,
  maxComputeInvocationsPerWorkgroup: 64, maxComputeWorkgroupSizeX: 32, maxComputeWorkgroupsPerDimension: 8,
};
const request = { count: 65, strideBytes: 4, workgroupSize: 16, budgetBytes: 1024 };

describe('bounded cosmetic storage dispatch', () => {
  it('plans padded groups and exact logical allocation', () => {
    expect(planStorageDispatch(webgpu, limits, request)).toEqual({
      status: 'ready', count: 65, workgroupSize: 16, workgroups: 5, storageBytes: 260, paddedInvocations: 80,
    });
    expect(planStorageDispatch(webgpu, limits, { ...request, count: 0 })).toEqual({ status: 'empty' });
  });

  it('does not infer compute availability from requested backend or missing limits', () => {
    expect(planStorageDispatch(shaderCapabilities({ isWebGLBackend: true }), limits, request).status).toBe('unsupported');
    expect(planStorageDispatch(shaderCapabilities({}), limits, request).status).toBe('unsupported');
    expect(planStorageDispatch(webgpu, undefined, request).status).toBe('unsupported');
    expect(planStorageDispatch(webgpu, limits, { ...request, requiredFeatures: ['timestamp-query'] }).status).toBe('unsupported');
    expect(planStorageDispatch(webgpu, limits, { ...request, requiredFeatures: ['shader-f16'] }).status).toBe('ready');
  });

  it('rejects invalid counts, strides, sizes and unsafe arithmetic', () => {
    for (const invalid of [
      { count: -1 }, { count: 1.5 }, { count: 0x100000000 }, { count: NaN }, { strideBytes: 6 },
      { strideBytes: Number.MAX_SAFE_INTEGER - 3 }, { workgroupSize: 0 }, { budgetBytes: Infinity },
    ]) {
      expect(planStorageDispatch(webgpu, limits, { ...request, ...invalid }).status).toBe('rejected');
    }
  });

  it('checks individual workgroup, dispatch, binding and allocation limits', () => {
    for (const invalid of [{ workgroupSize: 64 }, { count: 129 }, { budgetBytes: 259 }]) {
      expect(planStorageDispatch(webgpu, limits, { ...request, ...invalid }).status).toBe('rejected');
    }
    for (const lower of [
      { maxBufferSize: 259 }, { maxStorageBufferBindingSize: 259 }, { maxStorageBuffersPerShaderStage: 0 },
      { maxComputeInvocationsPerWorkgroup: 15 }, { maxComputeWorkgroupsPerDimension: 4 },
      { maxComputeWorkgroupSizeX: 15 }, { maxComputeWorkgroupSizeX: NaN },
    ]) {
      expect(planStorageDispatch(webgpu, { ...limits, ...lower }, request).status).toBe('rejected');
    }
  });
});
