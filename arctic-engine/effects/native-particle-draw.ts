import type { NativeCompute } from '../gpu/compute/native-compute.ts';
import { compactionLayout, NativeCompaction, type IndirectGeometry } from '../gpu/compute/native-compaction.ts';

const GROUP = 64;

/** Native storage uses the same vec4 layout as Swarm: position/age and velocity/life.
 * A slot is drawable iff its age is nonnegative and strictly below its finite life.
 * NaNs fail the comparisons; infinities must not be admitted as live particles. */
// Raw compute WGSL is needed for the borrowed native GPUBuffer binding ABI;
// TSL storage nodes own Three-managed bindings, not this NativeCompute contract.
const LIVENESS = `
@group(0) @binding(0) var<storage, read> positions: array<vec4f>;
@group(0) @binding(1) var<storage, read> velocities: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> flags: array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&flags)) { return; }
  let age = positions[i].w;
  let life = velocities[i].w;
  flags[i] = select(0u, 1u, age >= 0.0 && age < life && life <= 3.402823466e38);
}
`;

/** Experimental native particle draw preparation. Borrow exact-sized native
 * storage on the admitted device, never private Three-managed buffers.
 * Submit simulation first, then dispatch, then draw before the next dispatch.
 * Only the prefix of indices selected by indirectArgs is valid.
 * The caller owns particle state and the render pipeline. */
export class NativeParticleDraw {
  private disposed = false;
  private readonly compute: NativeCompute;
  private readonly name: string;
  private readonly groups: number;
  private readonly pipeline: GPUComputePipeline;
  private readonly bindings: GPUBindGroup;
  private readonly compact: NativeCompaction;
  readonly flags: GPUBuffer;

  private constructor(compute: NativeCompute, name: string, groups: number,
    pipeline: GPUComputePipeline, bindings: GPUBindGroup, flags: GPUBuffer, compact: NativeCompaction) {
    this.compute = compute; this.name = name; this.groups = groups;
    this.pipeline = pipeline; this.bindings = bindings; this.flags = flags; this.compact = compact;
  }
  get indices() { return this.compact.indices; }
  get visibleCount() { return this.compact.visibleCount; }
  get indirectArgs() { return this.compact.indirectArgs!; }

  static async create(compute: NativeCompute, device: GPUDevice, name: string,
    positions: GPUBuffer, velocities: GPUBuffer, capacity: number, geometry: IndirectGeometry) {
    const { groups, slots } = compactionLayout(capacity), caps = compute.capabilities;
    if (!name || name.startsWith('@ar01/') || positions === velocities ||
        [positions, velocities].some(buffer => buffer.size !== slots * 16 || !(buffer.usage & GPUBufferUsage.STORAGE)) ||
        groups > caps.maxComputeWorkgroupsPerDimension || GROUP > caps.maxComputeInvocationsPerWorkgroup ||
        GROUP > caps.maxComputeWorkgroupSizeX || caps.maxStorageBuffersPerShaderStage < 3)
      throw new RangeError('Unsupported native particle storage');
    const flags = compute.allocate(name + ':particle-flags', slots * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    let compact: NativeCompaction | undefined;
    try {
      const { pipeline } = await compute.compile(name + ':liveness', LIVENESS);
      const bindings = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries:
        [positions, velocities, flags].map((buffer, binding) => ({ binding, resource: { buffer } })) });
      compact = await NativeCompaction.create(compute, device, name + ':compact', flags, capacity, geometry);
      return new NativeParticleDraw(compute, name, groups, pipeline, bindings, flags, compact);
    } catch (error) {
      compact?.dispose();
      if (compute.snapshot().phase === 'ready') compute.release(name + ':particle-flags');
      throw error;
    }
  }

  dispatch() {
    if (this.disposed) throw new Error('Particle draw disposed');
    this.compute.assertReady();
    if (this.groups) this.compute.submit(this.name + ':liveness', encoder => {
      const pass = encoder.beginComputePass();
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, this.bindings);
      this.compute.dispatch(pass, this.groups);
      pass.end();
    });
    this.compact.dispatch();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.compact.dispose();
    if (this.compute.snapshot().phase === 'ready') this.compute.release(this.name + ':particle-flags');
  }
}
