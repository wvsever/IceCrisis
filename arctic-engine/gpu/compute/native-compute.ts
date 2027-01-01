import type { WebGPURenderer } from 'three/webgpu';
import { ComputeSchedule, type ComputeStep } from './compute-schedule.ts';
import { ComputePassTiming } from './compute-pass-timing.ts';
import { ComputeProfile, timestampMilliseconds } from './compute-profile.ts';
import { deviceOf, observedBackend } from '../capabilities.ts';
import { storageTextureBytes, type StorageTexture2D } from './storage-texture.ts';

type ComputeNode = Parameters<WebGPURenderer['compute']>[0];
type Phase = 'ready' | 'lost' | 'disposed';
type Reservation = { bytes: number; buffer?: GPUBuffer; texture?: GPUTexture; node?: ComputeNode };
type TransientTexture = { id: string; key: string; texture: GPUTexture; bytes: number };
const MAX_IDLE_TEXTURES = 16;

/** A logical reservation, not a measurement of driver VRAM. A single session owns it. */
export class ComputeBudget {
  private used = 0;
  private high = 0;
  private reservations = 0;
  private releases = 0;
  private cumulativeReservedBytes = 0;
  private cumulativeReleasedBytes = 0;
  readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
    if (!Number.isSafeInteger(limit) || limit < 4) throw new RangeError('Invalid compute budget');
  }
  reserve(bytes: number) {
    if (!Number.isSafeInteger(bytes) || bytes < 4 || bytes % 4 || bytes > this.limit - this.used)
      throw new RangeError('Compute allocation exceeds budget or alignment');
    this.used += bytes;
    this.reservations++;
    this.cumulativeReservedBytes += bytes;
    this.high = Math.max(this.high, this.used);
  }
  release(bytes: number) {
    if (!Number.isSafeInteger(bytes) || bytes < 4 || bytes % 4 || bytes > this.used)
      throw new RangeError('Invalid compute release');
    this.used -= bytes;
    this.releases++;
    this.cumulativeReleasedBytes += bytes;
  }
  snapshot() { return { limit: this.limit, reservedBytes: this.used, peakReservedBytes: this.high }; }
  activity() { return { reservations: this.reservations, releases: this.releases,
    cumulativeReservedBytes: this.cumulativeReservedBytes, cumulativeReleasedBytes: this.cumulativeReleasedBytes }; }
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
  private readonly buffers = new Set<GPUBuffer>();
  private readonly budget: ComputeBudget;
  private readonly idleTextures = new Map<string, TransientTexture>();
  private transientSerial = 0;
  private transientEncoding = false;
  private activeTextures = 0;
  private textureHits = 0;
  private textureMisses = 0;
  private textureEvictions = 0;
  private timing?: ComputePassTiming;
  private readonly profile = new ComputeProfile();
  private profiling = false;
  private timestampResources?: { query: GPUQuerySet; resolve: GPUBuffer; read: GPUBuffer };
  private submissions = 0;
  private tslDispatches = 0;
  private lastCpuSubmitMs: number | null = null;
  private errorCount = 0;
  private lastError: string | null = null;

  private readonly renderer: WebGPURenderer;
  private readonly device: GPUDevice;
  constructor(renderer: WebGPURenderer, device: GPUDevice, limit: number) {
    this.renderer = renderer;
    this.device = device;
    if (!computeAvailable(renderer.backend) ||
        deviceOf(renderer) !== device)
      throw new Error('Compute requires the admitted native WebGPU device');
    this.budget = new ComputeBudget(limit);
    device.addEventListener('uncapturederror', this.onError);
    void device.lost.then(() => this.invalidate());
  }
  private onError = (event: Event) => {
    this.errorCount++;
    this.lastError = (event as GPUUncapturedErrorEvent).error.message;
  };
  assertReady() {
    if (this.phase !== 'ready') throw new Error('Compute session is ' + this.phase);
  }
  private unique(id: string) {
    this.assertReady();
    if (!id || this.resources.has(id)) throw new Error('Invalid or duplicate compute resource: ' + id);
  }
  /** Idle allocations remain charged to the same budget as persistent resources.
   * Reclaim oldest idle entries before rejecting a valid new reservation. */
  private reserve(bytes: number) {
    if (Number.isSafeInteger(bytes) && bytes >= 4 && bytes % 4 === 0 && bytes <= this.budget.limit) {
      while (bytes > this.budget.limit - this.budget.snapshot().reservedBytes && this.idleTextures.size)
        this.evictIdleTexture();
    }
    this.budget.reserve(bytes);
  }
  private evictIdleTexture() {
    const oldest = this.idleTextures.values().next().value;
    if (!oldest) return;
    this.idleTextures.delete(oldest.id);
    this.releaseOwned(oldest.id);
    this.textureEvictions++;
  }
  transientTextureReport() {
    let idleBytes = 0;
    for (const entry of this.idleTextures.values()) idleBytes += entry.bytes;
    return { idleTextures: this.idleTextures.size, idleBytes, activeTextures: this.activeTextures,
      hits: this.textureHits, misses: this.textureMisses, evictions: this.textureEvictions };
  }
  trimTransientTextures() {
    this.assertReady();
    if (this.transientEncoding) throw new Error('Cannot trim during transient encoding');
    while (this.idleTextures.size) this.evictIdleTexture();
  }
  get capabilities() {
    const l = this.device.limits;
    return { backend: 'webgpu' as const, features: Array.from(this.device.features).sort(),
      maxBufferSize: l.maxBufferSize, maxStorageBufferBindingSize: l.maxStorageBufferBindingSize,
      maxStorageBuffersPerShaderStage: l.maxStorageBuffersPerShaderStage,
      maxStorageTexturesPerShaderStage: l.maxStorageTexturesPerShaderStage,
      maxTextureDimension2D: l.maxTextureDimension2D,
      maxComputeWorkgroupsPerDimension: l.maxComputeWorkgroupsPerDimension,
      maxComputeInvocationsPerWorkgroup: l.maxComputeInvocationsPerWorkgroup,
      maxComputeWorkgroupSizeX: l.maxComputeWorkgroupSizeX,
      maxComputeWorkgroupSizeY: l.maxComputeWorkgroupSizeY,
      maxComputeWorkgroupSizeZ: l.maxComputeWorkgroupSizeZ,
      maxComputeWorkgroupStorageSize: l.maxComputeWorkgroupStorageSize,
      indirectDispatch: true, indirectDraw: true };
  }
  snapshot() {
    let ownedBufferBytes = 0, ownedTextureBytes = 0, declaredTslBytes = 0;
    let ownedBuffers = 0, ownedTextures = 0, tslRegistrations = 0;
    for (const entry of this.resources.values()) {
      if (entry.buffer) { ownedBufferBytes += entry.bytes; ownedBuffers++; }
      else if (entry.texture) { ownedTextureBytes += entry.bytes; ownedTextures++; }
      else { declaredTslBytes += entry.bytes; tslRegistrations++; }
    }
    const isolatedProbeBytes = this.timestampResources ? 32 : 0;
    return { resourceAccounting: { kind: 'logical-reservations' as const, ownedBufferBytes, declaredTslBytes,
      ownedBuffers, ownedTextureBytes, ownedTextures, tslRegistrations, isolatedProbeBytes, ...this.budget.activity(), actualResidentBytes: null },
      phase: this.phase, ...this.budget.snapshot(), resourceCount: this.resources.size,
      submissions: this.submissions, tslDispatches: this.tslDispatches,
      transientTextures: this.transientTextureReport(),
      lastCpuSubmitMs: this.lastCpuSubmitMs, profiling: this.profile.report(), uncapturedErrors: this.errorCount, lastError: this.lastError };
  }
  allocate(id: string, bytes: number, usage: GPUBufferUsageFlags): GPUBuffer {
    this.unique(id);
    if (bytes > this.device.limits.maxBufferSize ||
        ((usage & GPUBufferUsage.STORAGE) !== 0 && bytes > this.device.limits.maxStorageBufferBindingSize))
      throw new RangeError('Compute buffer exceeds admitted device limits');
    this.reserve(bytes);
    try {
      const buffer = this.device.createBuffer({ label: id, size: bytes, usage });
      this.resources.set(id, { bytes, buffer });
      this.buffers.add(buffer);
      return buffer;
    } catch (error) { this.budget.release(bytes); throw error; }
  }
  /** Setup-only, single-layer/single-mip native storage. The owner releases by
   * ID, never by destroying a borrowed handle or a texture view. */
  allocateStorageTexture(id: string, spec: StorageTexture2D): GPUTexture {
    if (id.startsWith('@ar01/')) throw new Error('Internal compute resource');
    return this.createStorageTexture(id, spec);
  }
  private createStorageTexture(id: string, spec: StorageTexture2D): GPUTexture {
    this.unique(id);
    const { width, height, format, usage } = spec;
    const bytes = storageTextureBytes({ width, height, format, usage }, this.device.limits.maxTextureDimension2D);
    this.reserve(bytes);
    try {
      const texture = this.device.createTexture({ label: id, dimension: '2d',
        size: { width, height, depthOrArrayLayers: 1 }, mipLevelCount: 1, sampleCount: 1, format, usage });
      this.resources.set(id, { bytes, texture });
      return texture;
    } catch (error) { this.budget.release(bytes); throw error; }
  }
  private borrowTexture(spec: StorageTexture2D): TransientTexture {
    const bytes = storageTextureBytes(spec, this.device.limits.maxTextureDimension2D);
    const key = JSON.stringify([spec.width, spec.height, spec.format, spec.usage]);
    for (const entry of this.idleTextures.values()) {
      if (entry.key === key) {
        this.idleTextures.delete(entry.id);
        this.textureHits++;
        return entry;
      }
    }
    const id = '@ar01/transient-texture/' + ++this.transientSerial;
    const texture = this.createStorageTexture(id, spec);
    this.textureMisses++;
    return { id, key, texture, bytes };
  }
  /** One synchronous encoder submission. Handles, views and bind groups using
   * them must not escape the callback. Contents are undefined on each borrow;
   * overwrite before reading. Queue order permits reuse after submission,
   * without a host fence. This is not a Three-managed render target pool. */
  submitTransientTextures(label: string, specs: readonly StorageTexture2D[],
    encode: (encoder: GPUCommandEncoder, textures: readonly GPUTexture[]) => void) {
    this.assertReady();
    if (this.transientEncoding || !specs.length || specs.length > MAX_IDLE_TEXTURES)
      throw new Error('Invalid or reentrant transient texture submission');
    // Validate all descriptors before allocating. Snapshot values against
    // mutation by a caller during the encode callback.
    const descriptions = specs.map(spec => ({ ...spec }));
    let requested = 0;
    for (const spec of descriptions) requested += storageTextureBytes(spec, this.device.limits.maxTextureDimension2D);
    if (!Number.isSafeInteger(requested) || requested > this.budget.limit)
      throw new RangeError('Transient textures exceed compute budget');
    const borrowed: TransientTexture[] = [];
    let submitted = false;
    this.transientEncoding = true;
    try {
      for (const spec of descriptions) {
        borrowed.push(this.borrowTexture(spec));
        this.activeTextures = borrowed.length;
      }
      this.submitEncoded(label, encoder => {
        const result: unknown = encode(encoder, Object.freeze(borrowed.map(entry => entry.texture)));
        if (result !== undefined) throw new Error('Transient encoding must be synchronous and return void');
      });
      submitted = true;
    } finally {
      this.transientEncoding = false;
      this.activeTextures = 0;
      if (this.phase === 'ready') {
        for (const entry of borrowed) {
          if (submitted) this.idleTextures.set(entry.id, entry);
          else this.releaseOwned(entry.id);
        }
        while (this.idleTextures.size > MAX_IDLE_TEXTURES) this.evictIdleTexture();
      }
    }
  }
  /** TSL storage belongs to Three. Reserve its declared bytes until renderer teardown;
   * never pretend that disposing a node immediately frees renderer-owned storage. */
  registerTsl(id: string, node: ComputeNode, declaredBytes: number) {
    this.unique(id);
    this.reserve(declaredBytes);
    this.resources.set(id, { bytes: declaredBytes, node });
  }
  submitTsl(id: string) {
    this.assertReady();
    if (this.transientEncoding) throw new Error('Nested submission during transient encoding');
    const node = this.resources.get(id)?.node;
    if (!node) throw new Error('Unknown TSL compute workload: ' + id);
    const start = performance.now();
    this.renderer.compute(node);
    this.tslDispatches++;
    this.lastCpuSubmitMs = performance.now() - start;
    this.profile.submitted('tsl:' + id, this.lastCpuSubmitMs);
  }
  release(id: string) {
    if (id.startsWith('@ar01/')) throw new Error('Internal compute resource');
    this.releaseOwned(id);
  }
  private releaseOwned(id: string) {
    this.assertReady();
    const entry = this.resources.get(id);
    if (!entry || (!entry.buffer && !entry.texture)) throw new Error('Only owned native resources can be released individually');
    if (entry.buffer) {
      entry.buffer.destroy();
      this.buffers.delete(entry.buffer);
    }
    entry.texture?.destroy();
    this.resources.delete(id);
    this.budget.release(entry.bytes);
  }
  private owned(buffer: GPUBuffer, usage: number, offset: number, bytes: number) {
    this.assertReady();
    if (!this.buffers.has(buffer) ||
        (buffer.usage & usage) !== usage || !Number.isSafeInteger(offset) || offset < 0 ||
        offset % 4 || !Number.isSafeInteger(bytes) || bytes < 4 || bytes % 4 || bytes > buffer.size - offset)
      throw new RangeError('Invalid or foreign compute buffer range/usage');
  }
  /** Startup/registration only; compilation diagnostics are returned to the owner. */
  async compile(label: string, code: string, entryPoint = 'main') {
    this.assertReady();
    const start = performance.now();
    let shaderMs = NaN, pipelineMs = NaN, success = false;
    try {
      const module = this.device.createShaderModule({ label, code });
      const messages = (await module.getCompilationInfo()).messages.map(m =>
        ({ type: m.type, message: m.message, line: m.lineNum, column: m.linePos }));
      shaderMs = performance.now() - start;
      this.assertReady();
      if (messages.some(m => m.type === 'error')) throw new Error(label + ': ' + JSON.stringify(messages));
      const pipelineStart = performance.now();
      const pipeline = await this.device.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint } });
      pipelineMs = performance.now() - pipelineStart;
      this.assertReady();
      success = true;
      return { pipeline, messages };
    } finally { this.profile.compiled('compile:' + label, shaderMs, pipelineMs, success); }
  }
  createSchedule(steps: readonly ComputeStep[]) {
    this.assertReady();
    return new ComputeSchedule(this, steps);
  }
  /** Explicit setup; optional timestamps use 32 reserved bytes plus a query set.
   * Do not enable in the ordinary frame path. */
  enablePassTiming(): boolean {
    this.assertReady();
    if (!this.device.features.has('timestamp-query')) return false;
    if (this.timing) return true;
    const queries = this.device.createQuerySet({ type: 'timestamp', count: 2 });
    let resolve: GPUBuffer | undefined, read: GPUBuffer | undefined;
    try {
      resolve = this.allocate('@ar01/timestamp-resolve', 16, GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC);
      read = this.allocate('@ar01/timestamp-read', 16, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
      this.timing = new ComputePassTiming(queries, resolve, read);
      return true;
    } catch (error) {
      if (resolve) this.releaseOwned('@ar01/timestamp-resolve');
      if (read) this.releaseOwned('@ar01/timestamp-read');
      queries.destroy();
      throw error;
    }
  }
  timingReport() {
    return this.timing?.report() ?? { status: this.device.features.has('timestamp-query') ? 'disabled' : 'unsupported',
      pending: 0, samples: 0, skipped: 0, discarded: 0, last: null, perPass: [],
      overflow: { samples: 0, quantizedZero: 0, elapsed: { samples: 0, p50: 0, p95: 0, p99: 0 } } };
  }
  /** Explicit initialization/checkpoint upload; not a per-tick simulation path. */
  initializeBuffer(buffer: GPUBuffer, data: ArrayBuffer) {
    this.owned(buffer, GPUBufferUsage.COPY_DST, 0, data.byteLength);
    if (data.byteLength !== buffer.size) throw new RangeError('Expected complete buffer initialization');
    this.device.queue.writeBuffer(buffer, 0, data);
  }
  /** Separate pass scopes preserve GPU hazards while one encoder/queue submission
   * covers an adjacent native segment. No TSL operations inside this callback. */
  submitPassBatch(label: string, encode: (pass: GPUComputePassEncoder, index: number) => void,
    labels: readonly string[], sampleId?: string): Promise<void> | undefined {
    this.assertReady();
    if (!labels.length || (sampleId !== undefined && !labels.includes(sampleId)))
      throw new Error('Invalid compute batch');
    const timer = sampleId !== undefined ? this.timing : undefined;
    const writes = timer?.begin();
    try {
      this.submit(label, encoder => {
        for (let i=0; i<labels.length; i++) {
          const passLabel=labels[i]!;
          const pass=encoder.beginComputePass(writes && passLabel===sampleId
            ? {label:passLabel,timestampWrites:writes} : {label:passLabel});
          try { encode(pass,i); } finally { pass.end(); }
        }
        if (writes) timer!.encode(encoder);
      });
    } catch (error) {
      if (writes) timer!.cancel();
      throw error;
    }
    return writes ? timer!.collect(sampleId!) : undefined;
  }
  /** Single-pass compatibility interface. */
  submitPass(label: string, encode: (pass: GPUComputePassEncoder) => void, sample = false): Promise<void> | undefined {
    return this.submitPassBatch(label, encode, [label], sample ? label : undefined);
  }
  /** Encoder creation is per submission; pipelines, bind groups and buffers are persistent. */
  submit(label: string, encode: (encoder: GPUCommandEncoder) => void) {
    if (this.transientEncoding) throw new Error('Nested submission during transient encoding');
    this.submitEncoded(label, encode);
  }
  private submitEncoded(label: string, encode: (encoder: GPUCommandEncoder) => void) {
    this.assertReady();
    const start = performance.now();
    const encoder = this.device.createCommandEncoder({ label });
    encode(encoder);
    this.assertReady();
    this.device.queue.submit([encoder.finish()]);
    this.submissions++;
    this.lastCpuSubmitMs = performance.now() - start;
    this.profile.submitted('native:' + label, this.lastCpuSubmitMs);
  }
  dispatch(pass: GPUComputePassEncoder, x: number, y = 1, z = 1) {
    this.assertReady();
    checkDispatch([x, y, z], this.device.limits.maxComputeWorkgroupsPerDimension);
    pass.dispatchWorkgroups(x, y, z);
    this.profile.dispatch(false);
  }
  dispatchIndirect(pass: GPUComputePassEncoder, args: GPUBuffer, offset = 0) {
    this.owned(args, GPUBufferUsage.INDIRECT, offset, 12);
    pass.dispatchWorkgroupsIndirect(args, offset);
    this.profile.dispatch(true);
  }
  drawIndirect(pass: GPURenderPassEncoder, args: GPUBuffer, offset = 0, indexed = false) {
    this.owned(args, GPUBufferUsage.INDIRECT, offset, indexed ? 20 : 16);
    if (indexed) pass.drawIndexedIndirect(args, offset);
    else pass.drawIndirect(args, offset);
    this.profile.draw(indexed);
  }
  copy(encoder: GPUCommandEncoder, source: GPUBuffer, destination: GPUBuffer, bytes: number,
    sourceOffset = 0, destinationOffset = 0) {
    this.owned(source, GPUBufferUsage.COPY_SRC, sourceOffset, bytes);
    this.owned(destination, GPUBufferUsage.COPY_DST, destinationOffset, bytes);
    if (source === destination) throw new Error('Compute copies require distinct buffers');
    encoder.copyBufferToBuffer(source, sourceOffset, destination, destinationOffset, bytes);
  }
  /** Explicit isolated benchmark only: one pass, one outstanding readback, same admitted device.
   * Do not await this in a gameplay frame. Unsupported devices still execute the requested pass. */
  async profileComputePass(label: string, encode: (pass: GPUComputePassEncoder) => void):
    Promise<{ status: 'available' | 'unsupported' | 'discarded'; elapsedMs: number | null }> {
    this.assertReady();
    if (this.profiling) throw new Error('Compute timestamp probe already pending');
    this.profiling = true;
    try {
      if (!this.device.features.has('timestamp-query')) {
        this.submit(label, encoder => {
          const pass = encoder.beginComputePass({ label });
          try { encode(pass); } finally { pass.end(); }
        });
        return { status: 'unsupported', elapsedMs: null };
      }
      this.reserve(32);
      let query: GPUQuerySet | undefined, resolve: GPUBuffer | undefined, read: GPUBuffer | undefined;
      try {
        query = this.device.createQuerySet({ label, type: 'timestamp', count: 2 });
        resolve = this.device.createBuffer({ label, size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
        read = this.device.createBuffer({ label, size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      } catch (error) {
        query?.destroy(); resolve?.destroy(); read?.destroy(); this.budget.release(32);
        throw error;
      }
      const resources = { query, resolve, read };
      this.timestampResources = resources;
      this.submit(label, encoder => {
        const pass = encoder.beginComputePass({ label, timestampWrites: {
          querySet: resources.query, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1,
        } });
        try { encode(pass); } finally { pass.end(); }
        encoder.resolveQuerySet(resources.query, 0, 2, resources.resolve, 0);
        encoder.copyBufferToBuffer(resources.resolve, 0, resources.read, 0, 16);
      });
      try { await read.mapAsync(GPUMapMode.READ); }
      catch (error) {
        if (this.phase !== 'ready') return { status: 'discarded', elapsedMs: null };
        throw error;
      }
      if (this.phase !== 'ready') return { status: 'discarded', elapsedMs: null };
      const values = new BigUint64Array(read.getMappedRange());
      const elapsedMs = timestampMilliseconds(values[0]!, values[1]!);
      read.unmap();
      return { status: elapsedMs === null ? 'discarded' : 'available', elapsedMs };
    } finally {
      this.releaseTimestampResources();
      this.profiling = false;
    }
  }

  private releaseTimestampResources() {
    const resources = this.timestampResources;
    if (!resources) return;
    this.timestampResources = undefined;
    resources.query.destroy(); resources.resolve.destroy(); resources.read.destroy();
    this.budget.release(32);
  }

  /** Explicit qualification/transition fence only; never wait every gameplay frame. */
  async completed() {
    this.assertReady();
    await this.device.queue.onSubmittedWorkDone();
    this.assertReady();
  }
  invalidate() { if (this.phase === 'ready') this.finish('lost'); }
  dispose() { if (this.phase !== 'disposed') this.finish('disposed'); }
  private finish(phase: Phase) {
    this.phase = phase;
    this.timing?.dispose();
    this.releaseTimestampResources();
    this.device.removeEventListener('uncapturederror', this.onError);
    for (const entry of this.resources.values()) {
      entry.buffer?.destroy();
      entry.texture?.destroy();
      this.budget.release(entry.bytes);
    }
    this.resources.clear();
    this.buffers.clear();
    this.idleTextures.clear();
    this.activeTextures = 0;
  }
}
