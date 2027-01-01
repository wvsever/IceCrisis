import type { BufferAttribute } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { NativeCompute } from './native-compute.ts';
import type { NativeCompaction } from './native-compaction.ts';
import { rendererAttributeBuffer } from '../three-internals.ts';

const WIDTH = 64;

// The explicit native GPUBuffer ABI links AR-11 compaction to Three-owned
// storage attributes; TSL cannot directly borrow those native GPUBuffer inputs.
// One invocation per live compacted slot, with no CPU-visible count.
// Matrices are column-major mat4 and the appearance payload is a packed vec2.
const SHADER = `
@group(0) @binding(0) var<storage, read> sourceMatrices: array<mat4x4f>;
@group(0) @binding(1) var<storage, read> sourceAppearance: array<vec2f>;
@group(0) @binding(2) var<storage, read> indices: array<u32>;
@group(0) @binding(3) var<storage, read> visibleCount: array<u32>;
@group(0) @binding(4) var<storage, read_write> matrices: array<mat4x4f>;
@group(0) @binding(5) var<storage, read_write> appearance: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> command: array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let slot = id.x;
  let count = min(visibleCount[0], arrayLength(&indices));
  if (slot == 0u) { command[1] = count; }
  if (slot >= count) { return; }
  let source = indices[slot];
  matrices[slot] = sourceMatrices[source];
  appearance[slot] = sourceAppearance[source];
}
`;

export interface InstanceGatherBin {
  readonly compact: NativeCompaction;
  readonly matrices: BufferAttribute;
  readonly appearance: BufferAttribute;
  /** Indexed (5 words) or non-indexed (4 words); firstInstance must be zero. */
  readonly indirect: BufferAttribute;
}

/** One immutable source allocation shared by every LOD bin. Destinations
 * remain renderer-owned. Call after Three has initialized the static storage
 * attributes with a zero-instance indirect draw. Do not mark them dirty.
 * This producer does not allocate or destroy Three's graphics memory. */
export class NativeInstanceGather {
  private disposed = false;
  private readonly compute: NativeCompute;
  private readonly prefix: string;
  private readonly pipeline: GPUComputePipeline;
  private readonly bindings: readonly GPUBindGroup[];
  private readonly groups: number;

  private constructor(compute: NativeCompute, prefix: string, pipeline: GPUComputePipeline,
    bindings: readonly GPUBindGroup[], groups: number) {
    this.compute = compute; this.prefix = prefix; this.pipeline = pipeline;
    this.bindings = bindings; this.groups = groups;
  }

  static async create(compute: NativeCompute, renderer: WebGPURenderer, device: GPUDevice, prefix: string,
    matrices: Float32Array, appearance: Float32Array, bins: readonly InstanceGatherBin[]) {
    const n = matrices.length / 16, groups = Math.ceil(n / WIDTH), caps = compute.capabilities;
    if (!prefix || prefix.startsWith('@ar01/') || !Number.isSafeInteger(n) || n < 1 ||
        appearance.length !== n * 2 || !bins.length || groups > caps.maxComputeWorkgroupsPerDimension ||
        WIDTH > caps.maxComputeInvocationsPerWorkgroup || WIDTH > caps.maxComputeWorkgroupSizeX ||
        caps.maxStorageBuffersPerShaderStage < 7 ||
        !matrices.every(Number.isFinite) || !appearance.every(Number.isFinite))
      throw new RangeError('Unsupported native instance gather workload');
    // Validate all renderer-owned buffers before allocating any native memory.
    const destinations = bins.map(bin => {
      const { compact, indirect } = bin;
      const args = indirect.array;
      const indexed = args.length === 5;
      if (compact.capacity !== n || bin.matrices.itemSize !== 16 || bin.appearance.itemSize !== 2 ||
          bin.matrices.count !== n || bin.appearance.count !== n ||
          !(args instanceof Uint32Array) || (!indexed && args.length !== 4) ||
          args[1] !== 0 || args[args.length - 1] !== 0)
        throw new RangeError('Invalid native instance bin layout');
      return [
        compact.indices, compact.visibleCount,
        rendererAttributeBuffer(renderer, device, bin.matrices, GPUBufferUsage.STORAGE, n * 64),
        rendererAttributeBuffer(renderer, device, bin.appearance, GPUBufferUsage.STORAGE, n * 8),
        rendererAttributeBuffer(renderer, device, indirect, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT, args.byteLength),
      ];
    });
    const output = destinations.flatMap(buffers => buffers.slice(2));
    if (new Set(output).size !== output.length) throw new Error('Instance gather bins must not alias outputs');
    const names: string[] = [];
    const alloc = (suffix: string, data: Float32Array) => {
      const id = prefix + ':' + suffix;
      const buffer = compute.allocate(id, data.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
      names.push(id); compute.initializeBuffer(buffer, new Float32Array(data).buffer); return buffer;
    };
    try {
      const sourceMatrices = alloc('matrices', matrices), sourceAppearance = alloc('appearance', appearance);
      const { pipeline } = await compute.compile(prefix + ':gather', SHADER);
      const bindings = destinations.map(buffers => device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [sourceMatrices, sourceAppearance, ...buffers].map((buffer, binding) => ({ binding, resource: { buffer } })),
      }));
      return new NativeInstanceGather(compute, prefix, pipeline, bindings, groups);
    } catch (error) {
      if (compute.snapshot().phase === 'ready') for (const id of names.reverse()) compute.release(id);
      throw error;
    }
  }

  dispatch() {
    if (this.disposed) throw new Error('Instance gather disposed');
    this.compute.assertReady();
    this.compute.submit(this.prefix + ':gather', encoder => {
      const pass = encoder.beginComputePass();
      pass.setPipeline(this.pipeline);
      for (const bindings of this.bindings) {
        pass.setBindGroup(0, bindings); this.compute.dispatch(pass, this.groups);
      }
      pass.end();
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.compute.snapshot().phase === 'ready')
      for (const suffix of ['appearance', 'matrices']) this.compute.release(this.prefix + ':' + suffix);
  }
}
