import type { NativeCompute } from './native-compute.ts';

const WIDTH = 64;
// Bound the serial block-total scan pending representative profiling.
// This is an experimental algorithm admission limit, not a GPU budget.
export const MAX_COMPACTION_INSTANCES = WIDTH * 4096;

export function compactionLayout(count: number) {
  if (!Number.isSafeInteger(count) || count < 0 || count > MAX_COMPACTION_INSTANCES)
    throw new RangeError('Unsupported compaction count');
  const groups = Math.ceil(count / WIDTH), slots = Math.max(1, count), blocks = Math.max(1, groups);
  return { groups, slots, blocks, reservedBytes: (slots * 2 + blocks + 1) * 4 };
}

// Raw compute WGSL keeps the explicit native GPUBuffer ABI and uniform
// workgroup scan barriers without depending on Three-managed storage handles.
// Inclusive workgroup scan with uniform barriers; padded lanes contribute zero.
// Local ranks are exclusive and block totals are independent of execution order.
const LOCAL = `
@group(0) @binding(0) var<storage, read> flags: array<u32>;
@group(0) @binding(1) var<storage, read_write> ranks: array<u32>;
@group(0) @binding(2) var<storage, read_write> blocks: array<u32>;
var<workgroup> scan: array<u32, 64>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u,
        @builtin(local_invocation_index) lane: u32,
        @builtin(workgroup_id) group: vec3u) {
  var flag = 0u;
  if (id.x < arrayLength(&flags)) { flag = select(0u, 1u, flags[id.x] != 0u); }
  scan[lane] = flag;
  workgroupBarrier();
  for (var stride = 1u; stride < 64u; stride *= 2u) {
    var add = 0u;
    if (lane >= stride) { add = scan[lane - stride]; }
    workgroupBarrier();
    scan[lane] += add;
    workgroupBarrier();
  }
  if (id.x < arrayLength(&flags)) { ranks[id.x] = scan[lane] - flag; }
  if (lane == 63u) { blocks[group.x] = scan[lane]; }
}
`;

// One bounded scan of block totals, transforming them into exclusive offsets.
// A fully hierarchical block scan is a possible measured follow-up.
const TOTAL = `
@group(0) @binding(0) var<storage, read_write> blocks: array<u32>;
@group(0) @binding(1) var<storage, read_write> count: array<u32>;
@compute @workgroup_size(1)
fn main() {
  var sum = 0u;
  for (var i = 0u; i < arrayLength(&blocks); i++) {
    let n = blocks[i];
    blocks[i] = sum;
    sum += n;
  }
  count[0] = sum;
}
`;

const SCATTER = `
@group(0) @binding(0) var<storage, read> flags: array<u32>;
@group(0) @binding(1) var<storage, read> ranks: array<u32>;
@group(0) @binding(2) var<storage, read> blocks: array<u32>;
@group(0) @binding(3) var<storage, read_write> indices: array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) group: vec3u) {
  if (id.x >= arrayLength(&flags)) { return; }
  if (flags[id.x] != 0u) { indices[blocks[group.x] + ranks[id.x]] = id.x; }
}
`;

/** Immutable geometry range. Instance count is exclusively GPU-written.
 * firstInstance remains zero, so indirect-first-instance is not required. */
export type IndirectGeometry =
  | { indexed: false; vertexCount: number; firstVertex?: number }
  | { indexed: true; indexCount: number; firstIndex?: number; baseVertex?: number };

export function indirectTemplate(geometry: IndirectGeometry): ArrayBuffer {
  const count = geometry.indexed ? geometry.indexCount : geometry.vertexCount;
  const first = geometry.indexed ? geometry.firstIndex ?? 0 : geometry.firstVertex ?? 0;
  const base = geometry.indexed ? geometry.baseVertex ?? 0 : 0;
  if (![count, first].every(n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff) ||
      !Number.isInteger(base) || base < -0x80000000 || base > 0x7fffffff)
    throw new RangeError('Invalid indirect geometry range');
  const bytes = new ArrayBuffer(geometry.indexed ? 20 : 16);
  const view = new DataView(bytes);
  view.setUint32(0, count, true);
  view.setUint32(8, first, true);
  if (geometry.indexed) view.setInt32(12, base, true);
  return bytes;
}

type Stage = { pipeline: GPUComputePipeline; bindings: GPUBindGroup; groups: number };

/** Stable GPU-resident source-index compaction; no atomic append or CPU readback.
 * The borrowed mask must be exact-sized, remain alive, and be produced on this
 * admitted device before dispatch. Consumers use only indices[0..visibleCount).
 * Tail contents are deliberately unspecified. Separate overlapping views own
 * separate workloads. Optional indirect arguments are GPU-resident; the
 * renderer consumer must submit before dispatching again. No playable activation. */
export class NativeCompaction {
  private disposed = false;
  private readonly compute: NativeCompute;
  private readonly prefix: string;
  readonly capacity: number;
  readonly indices: GPUBuffer;
  readonly visibleCount: GPUBuffer;
  private readonly stages: readonly Stage[];
  readonly indirectArgs?: GPUBuffer;
  private constructor(compute: NativeCompute, prefix: string,
    capacity: number, indices: GPUBuffer, visibleCount: GPUBuffer,
    stages: readonly Stage[], indirectArgs?: GPUBuffer) {
    this.compute = compute; this.prefix = prefix; this.capacity = capacity;
    this.indices = indices; this.visibleCount = visibleCount; this.stages = stages;
    this.indirectArgs = indirectArgs;
  }

  static async create(compute: NativeCompute, device: GPUDevice, prefix: string, mask: GPUBuffer, count: number, geometry?: IndirectGeometry) {
    const { groups, slots, blocks } = compactionLayout(count), caps = compute.capabilities;
    if (!prefix || prefix.startsWith('@ar01/') || groups > caps.maxComputeWorkgroupsPerDimension ||
        WIDTH > caps.maxComputeInvocationsPerWorkgroup || WIDTH > caps.maxComputeWorkgroupSizeX ||
        caps.maxComputeWorkgroupStorageSize < WIDTH * 4 || caps.maxStorageBuffersPerShaderStage < 4 ||
        mask.size !== slots * 4 || !(mask.usage & GPUBufferUsage.STORAGE))
      throw new RangeError('Unsupported compaction workload or mask');
    const template = geometry === undefined ? undefined : indirectTemplate(geometry);
    const names: string[] = [];
    const alloc = (suffix: string, bytes: number, usage: GPUBufferUsageFlags) => {
      const id = prefix + ':' + suffix, buffer = compute.allocate(id, bytes, usage);
      names.push(id);
      return buffer;
    };
    try {
      const ranks = alloc('ranks', slots * 4, GPUBufferUsage.STORAGE);
      const totals = alloc('blocks', blocks * 4, GPUBufferUsage.STORAGE);
      const indices = alloc('indices', slots * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
      const visibleCount = alloc('count', 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
      const indirectArgs = template ? alloc('indirect', template.byteLength, GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST) : undefined;
      if (indirectArgs && template) compute.initializeBuffer(indirectArgs, template);
      const stages: Stage[] = [];
      if (groups) {
        const stage = async (label: string, code: string, buffers: GPUBuffer[], n: number) => {
          const { pipeline } = await compute.compile(prefix + ':' + label, code);
          const bindings = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0),
            entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
          stages.push({ pipeline, bindings, groups: n });
        };
        await stage('local', LOCAL, [mask, ranks, totals], groups);
        await stage('total', TOTAL, [totals, visibleCount], 1);
        await stage('scatter', SCATTER, [mask, ranks, totals, indices], groups);
      }
      return new NativeCompaction(compute, prefix, count, indices, visibleCount, stages, indirectArgs);
    } catch (error) {
      if (compute.snapshot().phase === 'ready') for (const id of names.reverse()) compute.release(id);
      throw error;
    }
  }

  dispatch() {
    if (this.disposed) throw new Error('Compaction workload disposed');
    this.compute.assertReady();
    this.compute.submit(this.prefix + ':compact', encoder => {
      if (!this.capacity) encoder.clearBuffer(this.visibleCount);
      for (const stage of this.stages) {
        const pass = encoder.beginComputePass();
        pass.setPipeline(stage.pipeline);
        pass.setBindGroup(0, stage.bindings);
        this.compute.dispatch(pass, stage.groups);
        pass.end();
      }
      // A copy after the scan writes only instanceCount (byte offset 4).
      // The immutable geometry range and zero firstInstance remain untouched.
      if (this.indirectArgs) this.compute.copy(encoder, this.visibleCount, this.indirectArgs, 4, 0, 4);
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.compute.snapshot().phase === 'ready') {
      if (this.indirectArgs) this.compute.release(this.prefix + ':indirect');
      for (const suffix of ['count', 'indices', 'blocks', 'ranks']) this.compute.release(this.prefix + ':' + suffix);
    }
  }
}
