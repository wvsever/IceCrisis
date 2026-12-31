import type { Frustum, Sphere } from 'three';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';

const GROUP = 64;
// Numeric input domain, not a scene-size or performance target. Reject
// out-of-domain workloads before GPU submission; retain the CPU path.
const MAX_COMPONENT = 1e7;
function bounded(n: number) {
  return Number.isFinite(n) && Math.abs(n) <= MAX_COMPONENT;
}

export function packCullSpheres(bounds: readonly Sphere[]) {
  const packed = new Float32Array(Math.max(1, bounds.length) * 4);
  bounds.forEach(({ center: { x, y, z }, radius }, i) => {
    if (![x, y, z, radius].every(bounded) || radius < 0) throw new RangeError('Invalid culling sphere');
    packed.set([x, y, z, radius], i * 4);
  });
  return packed;
}

export function packCullPlanes(frustum: Frustum, target = new Float32Array(24)) {
  if (target.length !== 24 || frustum.planes.length !== 6) throw new RangeError('Expected six planes');
  for (const [i, { normal: { x, y, z }, constant }] of frustum.planes.entries()) {
    if (![x, y, z, constant].every(bounded) || Math.abs(Math.hypot(x, y, z) - 1) > 1e-6)
      throw new RangeError('Expected finite normalized culling planes');
    target.set([x, y, z, constant], i * 4);
  }
  return target;
}

// One stable source-index flag per invocation. A conservative FP32 guard
// covers input rounding, dot/add operations and radius comparison for the
// bounded normalized input domain; near-tangent false positives are allowed.
// No atomics, compaction, readback or indirect draw yet.
const SHADER = `
@group(0) @binding(0) var<storage, read> spheres: array<vec4f>;
@group(0) @binding(1) var<uniform> planes: array<vec4f, 6>;
@group(0) @binding(2) var<storage, read_write> visible: array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&spheres)) { return; }
  let s = spheres[i];
  for (var p = 0u; p < 6u; p++) {
    let plane = planes[p];
    let d = dot(plane.xyz, s.xyz) + plane.w;
    // Use coordinate magnitude rather than products alone, to cover small
    // normal-component quantization and cancellation. Deliberately generous.
    let guard = 0.00001 * (abs(s.x) + abs(s.y) + abs(s.z) + abs(plane.w) + s.w + 1.0);
    if (d < -s.w - guard) { visible[i] = 0u; return; }
  }
  visible[i] = 1u;
}
`;

/** Experimental GPU visibility producer using the AR-01 admitted device.
 * Immutable input bounds must enclose all animated poses. Output belongs to
 * this view/submission sequence; consume it on the same queue before another
 * dispatch overwrites it. No playable consumer or automatic backend switch. */
export class NativeFrustum {
  private readonly scratch = new Float32Array(24);
  private disposed = false;

  private constructor(private readonly compute: NativeCompute, private readonly device: GPUDevice,
    private readonly prefix: string, readonly count: number, private readonly params: GPUBuffer,
    readonly visibility: GPUBuffer, private readonly pipeline: GPUComputePipeline,
    private readonly bindings: GPUBindGroup) {}

  static async create(compute: NativeCompute, device: GPUDevice, prefix: string, bounds: readonly Sphere[]) {
    const groups = Math.ceil(bounds.length / GROUP), caps = compute.capabilities;
    if (!prefix || groups > caps.maxComputeWorkgroupsPerDimension ||
        GROUP > caps.maxComputeInvocationsPerWorkgroup || GROUP > caps.maxComputeWorkgroupSizeX)
      throw new RangeError('Unsupported culling workload');
    const data = packCullSpheres(bounds);
    const names: string[] = [];
    const alloc = (suffix: string, bytes: number, usage: GPUBufferUsageFlags) => {
      const id = prefix + ':' + suffix;
      const buffer = compute.allocate(id, bytes, usage);
      names.push(id);
      return buffer;
    };
    try {
      const input = alloc('spheres', data.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
      const params = alloc('planes', 96, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
      const output = alloc('flags', Math.max(1, bounds.length) * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
      device.queue.writeBuffer(input, 0, data);
      const { pipeline } = await compute.compile(prefix + ':frustum', SHADER);
      const bindings = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: input } }, { binding: 1, resource: { buffer: params } },
        { binding: 2, resource: { buffer: output } },
      ] });
      return new NativeFrustum(compute, device, prefix, bounds.length, params, output, pipeline, bindings);
    } catch (error) {
      if (compute.snapshot().phase === 'ready') for (const name of names.reverse()) compute.release(name);
      throw error;
    }
  }

  dispatch(frustum: Frustum) {
    if (this.disposed || this.compute.snapshot().phase !== 'ready') throw new Error('Visibility workload unavailable');
    packCullPlanes(frustum, this.scratch);
    if (!this.count) return;
    this.device.queue.writeBuffer(this.params, 0, this.scratch);
    this.compute.submit(this.prefix + ':visibility', encoder => {
      const pass = encoder.beginComputePass();
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, this.bindings);
      this.compute.dispatch(pass, Math.ceil(this.count / GROUP));
      pass.end();
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.compute.snapshot().phase === 'ready')
      for (const suffix of ['flags', 'planes', 'spheres']) this.compute.release(this.prefix + ':' + suffix);
  }
}
