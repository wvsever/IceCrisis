import type { WebGPURenderer } from 'three/webgpu';
import { observedBackend } from './shaders/capabilities';

type ComputeNode = Parameters<WebGPURenderer['compute']>[0];
type Phase = 'ready' | 'lost' | 'disposed';
type Reservation = { bytes: number; buffer?: GPUBuffer; node?: ComputeNode };

/** A logical reservation, not a measurement of driver VRAM. A single session owns it. */
export class ComputeBudget {
  private used = 0;
  private high = 0;
  constructor(readonly limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 4) throw new RangeError('Invalid compute budget');
  }
  reserve(bytes: number) {
    if (!Number.isSafeInteger(bytes) || bytes < 4 || bytes % 4 || bytes > this.limit - this.used)
      throw new RangeError('Compute allocation exceeds budget or alignment');
    this.used += bytes;
    this.high = Math.max(this.high, this.used);
  }
  release(bytes: number) {
    if (!Number.isSafeInteger(bytes) || bytes < 4 || bytes % 4 || bytes > this.used)
      throw new RangeError('Invalid compute release');
    this.used -= bytes;
  }
  snapshot() { return { limit: this.limit, reservedBytes: this.used, peakReservedBytes: this.high }; }
}

export function checkDispatch(groups: readonly number[], limit: number) {
  if (groups.length !== 3 || groups.some(n => !Number.isSafeInteger(n) || n < 1 || n > limit))
    throw new RangeError('Invalid compute dispatch dimensions');
}

export function computeAvailable(backend: unknown): boolean {
  return observedBackend(backend) === 'webgpu';
}

/**
 * Native-only, renderer-session-owned compute services. No additional device,
 * no simulation ownership, no implicit readbacks. All producers submit on
 * the renderer's device queue before their consumers are encoded.
 */
export class NativeCompute {
  private phase: Phase = 'ready';
  private readonly resources = new Map<string, Reservation>();
  private readonly budget: ComputeBudget;
  private submissions = 0;
  private tslDispatches = 0;
  private lastCpuSubmitMs: number | null = null;
  private errorCount = 0;
  private lastError: string | null = null;

  constructor(private readonly renderer: WebGPURenderer, private readonly device: GPUDevice, limit: number) {
    if (!computeAvailable(renderer.backend) ||
        (renderer.backend as unknown as { device?: GPUDevice }).device !== device)
      throw new Error('Compute requires the admitted native WebGPU device');
    this.budget = new ComputeBudget(limit);
    device.addEventListener('uncapturederror', this.onError);
    void device.lost.then(() => this.invalidate());
  }
  private onError = (event: Event) => {
    this.errorCount++;
    this.lastError = (event as GPUUncapturedErrorEvent).error.message;
  };
  private ready() {
    if (this.phase !== 'ready') throw new Error('Compute session is ' + this.phase);
  }
  private unique(id: string) {
    this.ready();
    if (!id || this.resources.has(id)) throw new Error('Invalid or duplicate compute resource: ' + id);
  }
  get capabilities() {
    const l = this.device.limits;
    return { backend: 'webgpu' as const, features: Array.from(this.device.features).sort(),
      maxBufferSize: l.maxBufferSize, maxStorageBufferBindingSize: l.maxStorageBufferBindingSize,
      maxStorageBuffersPerShaderStage: l.maxStorageBuffersPerShaderStage,
      maxComputeWorkgroupsPerDimension: l.maxComputeWorkgroupsPerDimension,
      maxComputeInvocationsPerWorkgroup: l.maxComputeInvocationsPerWorkgroup,
      maxComputeWorkgroupSizeX: l.maxComputeWorkgroupSizeX,
      maxComputeWorkgroupSizeY: l.maxComputeWorkgroupSizeY,
      maxComputeWorkgroupSizeZ: l.maxComputeWorkgroupSizeZ,
      maxComputeWorkgroupStorageSize: l.maxComputeWorkgroupStorageSize,
      indirectDispatch: true, indirectDraw: true };
  }
  snapshot() {
    return { phase: this.phase, ...this.budget.snapshot(), resourceCount: this.resources.size,
      submissions: this.submissions, tslDispatches: this.tslDispatches,
      lastCpuSubmitMs: this.lastCpuSubmitMs, uncapturedErrors: this.errorCount, lastError: this.lastError };
  }
  allocate(id: string, bytes: number, usage: GPUBufferUsageFlags): GPUBuffer {
    this.unique(id);
    if (bytes > this.device.limits.maxBufferSize ||
        ((usage & GPUBufferUsage.STORAGE) !== 0 && bytes > this.device.limits.maxStorageBufferBindingSize))
      throw new RangeError('Compute buffer exceeds admitted device limits');
    this.budget.reserve(bytes);
    try {
      const buffer = this.device.createBuffer({ label: id, size: bytes, usage });
      this.resources.set(id, { bytes, buffer });
      return buffer;
    } catch (error) { this.budget.release(bytes); throw error; }
  }
  /** TSL storage belongs to Three. Reserve its declared bytes until renderer teardown;
   * never pretend that disposing a node immediately frees renderer-owned storage. */
  registerTsl(id: string, node: ComputeNode, declaredBytes: number) {
    this.unique(id);
    this.budget.reserve(declaredBytes);
    this.resources.set(id, { bytes: declaredBytes, node });
  }
  submitTsl(id: string) {
    this.ready();
    const node = this.resources.get(id)?.node;
    if (!node) throw new Error('Unknown TSL compute workload: ' + id);
    const start = performance.now();
    this.renderer.compute(node);
    this.tslDispatches++;
    this.lastCpuSubmitMs = performance.now() - start;
  }
  release(id: string) {
    this.ready();
    const entry = this.resources.get(id);
    if (!entry?.buffer) throw new Error('Only owned native buffers can be released individually');
    entry.buffer.destroy();
    this.resources.delete(id);
    this.budget.release(entry.bytes);
  }
  private owned(buffer: GPUBuffer, usage: number, offset: number, bytes: number) {
    this.ready();
    if (![...this.resources.values()].some(entry => entry.buffer === buffer) ||
        (buffer.usage & usage) !== usage || !Number.isSafeInteger(offset) || offset < 0 ||
        offset % 4 || !Number.isSafeInteger(bytes) || bytes < 4 || bytes % 4 || bytes > buffer.size - offset)
      throw new RangeError('Invalid or foreign compute buffer range/usage');
  }
  /** Startup/registration only; compilation diagnostics are returned to the owner. */
  async compile(label: string, code: string, entryPoint = 'main') {
    this.ready();
    const module = this.device.createShaderModule({ label, code });
    const messages = (await module.getCompilationInfo()).messages.map(m =>
      ({ type: m.type, message: m.message, line: m.lineNum, column: m.linePos }));
    this.ready();
    if (messages.some(m => m.type === 'error')) throw new Error(label + ': ' + JSON.stringify(messages));
    const pipeline = await this.device.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint } });
    this.ready();
    return { pipeline, messages };
  }
  /** Encoder creation is per submission; pipelines, bind groups and buffers are persistent. */
  submit(label: string, encode: (encoder: GPUCommandEncoder) => void) {
    this.ready();
    const start = performance.now();
    const encoder = this.device.createCommandEncoder({ label });
    encode(encoder);
    this.ready();
    this.device.queue.submit([encoder.finish()]);
    this.submissions++;
    this.lastCpuSubmitMs = performance.now() - start;
  }
  dispatch(pass: GPUComputePassEncoder, x: number, y = 1, z = 1) {
    this.ready();
    checkDispatch([x, y, z], this.device.limits.maxComputeWorkgroupsPerDimension);
    pass.dispatchWorkgroups(x, y, z);
  }
  dispatchIndirect(pass: GPUComputePassEncoder, args: GPUBuffer, offset = 0) {
    this.owned(args, GPUBufferUsage.INDIRECT, offset, 12);
    pass.dispatchWorkgroupsIndirect(args, offset);
  }
  drawIndirect(pass: GPURenderPassEncoder, args: GPUBuffer, offset = 0, indexed = false) {
    this.owned(args, GPUBufferUsage.INDIRECT, offset, indexed ? 20 : 16);
    if (indexed) pass.drawIndexedIndirect(args, offset);
    else pass.drawIndirect(args, offset);
  }
  copy(encoder: GPUCommandEncoder, source: GPUBuffer, destination: GPUBuffer, bytes: number,
    sourceOffset = 0, destinationOffset = 0) {
    this.owned(source, GPUBufferUsage.COPY_SRC, sourceOffset, bytes);
    this.owned(destination, GPUBufferUsage.COPY_DST, destinationOffset, bytes);
    if (source === destination) throw new Error('Compute copies require distinct buffers');
    encoder.copyBufferToBuffer(source, sourceOffset, destination, destinationOffset, bytes);
  }
  /** Explicit qualification/transition fence only; never wait every gameplay frame. */
  async completed() {
    this.ready();
    await this.device.queue.onSubmittedWorkDone();
    this.ready();
  }
  invalidate() { if (this.phase === 'ready') this.finish('lost'); }
  dispose() { if (this.phase !== 'disposed') this.finish('disposed'); }
  private finish(phase: Phase) {
    this.phase = phase;
    this.device.removeEventListener('uncapturederror', this.onError);
    for (const entry of this.resources.values()) {
      entry.buffer?.destroy();
      this.budget.release(entry.bytes);
    }
    this.resources.clear();
  }
}
