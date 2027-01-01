import type { Sphere, Vector3 } from 'three';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { packCullSpheres } from './native-frustum';
import { PACK_FAR, PACK_FAR_EXIT } from './pack-ice';

const WIDTH = 64;

/** One source-index history per view. The existing pack geometry policy is
 * retained: distance to the sphere, 45 m enter / 47 m exit. A small FP32
 * guard retains finer geometry near a threshold instead of simplifying early.
 * Hidden instances keep their history. Separate bins are exact-size masks,
 * directly consumable by NativeCompaction without CPU staging. */
const SHADER = `
@group(0) @binding(0) var<storage, read> bounds: array<vec4f>;
@group(0) @binding(1) var<storage, read> visible: array<u32>;
@group(0) @binding(2) var<uniform> eye: vec4f;
@group(0) @binding(3) var<storage, read_write> detailed: array<u32>;
@group(0) @binding(4) var<storage, read_write> nearMask: array<u32>;
@group(0) @binding(5) var<storage, read_write> farMask: array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&bounds)) { return; }
  nearMask[i] = 0u;
  farMask[i] = 0u;
  if (visible[i] == 0u) { return; }
  let s = bounds[i];
  let d = max(0.0, length(s.xyz - eye.xyz) - s.w);
  let threshold = select(${PACK_FAR}.0, ${PACK_FAR_EXIT}.0, detailed[i] != 0u);
  let magnitude = abs(s.xyz) + abs(eye.xyz);
  let guard = 0.00001 * (magnitude.x + magnitude.y + magnitude.z + s.w + threshold + 1.0);
  let useDetailed = d < threshold + guard;
  detailed[i] = select(0u, 1u, useDetailed);
  nearMask[i] = detailed[i];
  farMask[i] = 1u - detailed[i];
}
`;

export function packLodEye(eye: Pick<Vector3, 'x' | 'y' | 'z'>, target = new Float32Array(4)) {
  if (target.length !== 4 || ![eye.x, eye.y, eye.z].every(n => Number.isFinite(n) && Math.abs(n) <= 1e7))
    throw new RangeError('Invalid pack LOD camera');
  target.set([eye.x, eye.y, eye.z, 0]);
  return target;
}

/** DEV-only pack LOD classifier. It borrows the producer mask, owns the
 * immutable source bounds, history and output buffers, and requires the same
 * admitted device. Queue classification after culling and both consumers
 * before reusing the outputs. No authoritative state or per-frame readback. */
export class NativePackLod {
  private disposed = false;
  private readonly scratch = new Float32Array(4);

  private constructor(private readonly compute: NativeCompute, private readonly device: GPUDevice,
    private readonly prefix: string, readonly count: number, private readonly eye: GPUBuffer,
    private readonly history: GPUBuffer, readonly nearMask: GPUBuffer, readonly farMask: GPUBuffer,
    private readonly pipeline: GPUComputePipeline, private readonly bindings: GPUBindGroup) {}

  static async create(compute: NativeCompute, device: GPUDevice, prefix: string,
    bounds: readonly Sphere[], visible: GPUBuffer) {
    const count = bounds.length, slots = Math.max(1, count), groups = Math.ceil(count / WIDTH), caps = compute.capabilities;
    if (!prefix || prefix.startsWith('@ar01/') || groups > caps.maxComputeWorkgroupsPerDimension ||
        WIDTH > caps.maxComputeInvocationsPerWorkgroup || WIDTH > caps.maxComputeWorkgroupSizeX ||
        caps.maxStorageBuffersPerShaderStage < 5 || visible.size !== slots * 4 ||
        !(visible.usage & GPUBufferUsage.STORAGE)) throw new RangeError('Unsupported pack LOD workload');
    const data = packCullSpheres(bounds), names: string[] = [];
    const alloc = (suffix: string, bytes: number, usage: GPUBufferUsageFlags) => {
      const id = prefix + ':' + suffix, buffer = compute.allocate(id, bytes, usage);
      names.push(id); return buffer;
    };
    try {
      const input = alloc('bounds', data.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
      const eye = alloc('eye', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
      const history = alloc('history', slots * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
      const near = alloc('near', slots * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
      const far = alloc('far', slots * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
      device.queue.writeBuffer(input, 0, data);
      compute.initializeBuffer(history, new ArrayBuffer(slots * 4));
      const { pipeline } = await compute.compile(prefix + ':classify', SHADER);
      const bindings = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries:
        [input, visible, eye, history, near, far].map((buffer, binding) => ({ binding, resource: { buffer } })) });
      return new NativePackLod(compute, device, prefix, count, eye, history, near, far, pipeline, bindings);
    } catch (error) {
      if (compute.snapshot().phase === 'ready') for (const id of names.reverse()) compute.release(id);
      throw error;
    }
  }

  dispatch(eye: Pick<Vector3, 'x' | 'y' | 'z'>) {
    this.live();
    packLodEye(eye, this.scratch);
    if (this.count) this.device.queue.writeBuffer(this.eye, 0, this.scratch);
    this.compute.submit(this.prefix + ':classify', encoder => {
      if (!this.count) { encoder.clearBuffer(this.nearMask); encoder.clearBuffer(this.farMask); return; }
      const pass = encoder.beginComputePass();
      pass.setPipeline(this.pipeline); pass.setBindGroup(0, this.bindings);
      this.compute.dispatch(pass, Math.ceil(this.count / WIDTH));
      pass.end();
    });
  }

  /** Reset on view replacement, not on normal camera motion. */
  reset() {
    this.live();
    this.compute.submit(this.prefix + ':reset', encoder => {
      encoder.clearBuffer(this.history); encoder.clearBuffer(this.nearMask); encoder.clearBuffer(this.farMask);
    });
  }

  private live() {
    if (this.disposed) throw new Error('Pack LOD workload disposed');
    this.compute.assertReady();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.compute.snapshot().phase === 'ready')
      for (const suffix of ['far', 'near', 'history', 'eye', 'bounds']) this.compute.release(this.prefix + ':' + suffix);
  }
}
