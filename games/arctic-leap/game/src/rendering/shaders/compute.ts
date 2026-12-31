import { supportsShader, type ShaderCapabilities } from '../../../../../../arctic-engine/gpu/capabilities.ts';

/** Read these limits from the initialized device, never from adapter maxima. */
export interface StorageDispatchLimits {
  maxBufferSize: number;
  maxStorageBufferBindingSize: number;
  maxStorageBuffersPerShaderStage: number;
  maxComputeInvocationsPerWorkgroup: number;
  maxComputeWorkgroupSizeX: number;
  maxComputeWorkgroupsPerDimension: number;
}

export interface StorageDispatchRequest {
  count: number;
  strideBytes: number;
  workgroupSize: number;
  /** Owner-selected budget for this storage allocation, not total GPU memory. */
  budgetBytes: number;
  requiredFeatures?: readonly string[];
}

export type StorageDispatchPlan =
  | { status: 'ready'; count: number; workgroupSize: number; workgroups: number; storageBytes: number; paddedInvocations: number }
  | { status: 'empty' }
  | { status: 'unsupported' | 'rejected'; reason: string };

const positiveInteger = (n: number) => Number.isSafeInteger(n) && n > 0;
const rejected = (reason: string): StorageDispatchPlan => ({ status: 'rejected', reason });

/**
 * One-dimensional, single-storage-binding cosmetic dispatch. No allocation,
 * submission or GPU-readback authority. WGSL must use the planned workgroup
 * size, compatible storage layout and an explicit logical-count bounds guard.
 */
export function planStorageDispatch(caps: ShaderCapabilities, limits: StorageDispatchLimits | undefined,
  request: StorageDispatchRequest): StorageDispatchPlan {
  if (!supportsShader(caps, { compute: true, features: request.requiredFeatures }) || !limits) {
    return { status: 'unsupported', reason: 'Actual WebGPU device or required features unavailable' };
  }
  const { count, strideBytes, workgroupSize, budgetBytes } = request;
  if (!Number.isSafeInteger(count) || count < 0 || count > 0xffffffff ||
      !positiveInteger(strideBytes) || strideBytes % 4 !== 0 ||
      !positiveInteger(workgroupSize) || !positiveInteger(budgetBytes)) {
    return rejected('Invalid count, stride, workgroup size or allocation budget');
  }
  const values = [limits.maxBufferSize, limits.maxStorageBufferBindingSize, limits.maxStorageBuffersPerShaderStage,
    limits.maxComputeInvocationsPerWorkgroup, limits.maxComputeWorkgroupSizeX, limits.maxComputeWorkgroupsPerDimension];
  if (!values.every(positiveInteger)) return rejected('Invalid or incomplete initialized device limits');
  if (workgroupSize > Math.min(limits.maxComputeInvocationsPerWorkgroup, limits.maxComputeWorkgroupSizeX)) {
    return rejected('Workgroup exceeds initialized device limits');
  }
  if (count === 0) return { status: 'empty' };
  const storageBytes = count * strideBytes;
  if (!Number.isSafeInteger(storageBytes) ||
      storageBytes > Math.min(budgetBytes, limits.maxBufferSize, limits.maxStorageBufferBindingSize)) {
    return rejected('Storage allocation exceeds budget or initialized device binding limits');
  }
  const workgroups = Math.ceil(count / workgroupSize);
  const paddedInvocations = workgroups * workgroupSize;
  if (workgroups > limits.maxComputeWorkgroupsPerDimension || paddedInvocations > 0x100000000) {
    return rejected('Dispatch exceeds device workgroup count or u32 invocation range');
  }
  return { status: 'ready', count, workgroupSize, workgroups, storageBytes, paddedInvocations };
}
