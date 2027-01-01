import { storageTextureWitness } from './native-compute-texture.mjs';
import { residentWitness } from './native-compute-resident.mjs';
import { scheduleWitness } from './native-compute-schedule.mjs';
import { indirectDrawWitness } from './native-compute-draw.mjs';
import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, instanceIndex, storage, uint } from 'three/tsl';
import { WebGPUGraphics } from '../../src/rendering/webgpu-graphics.ts';
import { computeAvailable, NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';

const result = { status: 'failed', actual: null, errors: [] };
let session;
try {
  const opened = await WebGPUGraphics.openForGame();
  if (opened.status !== 'ready') throw Error('Native session: ' + opened.status);
  session = opened.session;
  const { device, nodes } = session;
  result.actual = session.diagnostics.backend;
  result.identity = session.diagnostics.rendererIdentity;
  const c = session.computeArchitecture(4096);
  result.capabilities = c.capabilities;
  const output = c.allocate('output', 16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
  const args = c.allocate('args', 12, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT);
  const intermediate = c.allocate('intermediate', 16, GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
  const readback = c.allocate('readback', 16, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
  const init = await c.compile('initialize', `
    @group(0) @binding(0) var<storage, read_write> args: array<u32>;
    @compute @workgroup_size(1) fn main() {
      args[0] = 4u; args[1] = 1u; args[2] = 1u;
    }`);
  const work = await c.compile('work', `
    @group(0) @binding(0) var<storage, read_write> output: array<u32>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      output[id.x] = 17u + id.x * 3u;
    }`);
  result.compilation = [...init.messages, ...work.messages];
  const bind = (pipeline, buffer) => device.createBindGroup({ layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer } }] });
  const a = bind(init.pipeline, args), b = bind(work.pipeline, output);
  device.pushErrorScope('validation');
  try {
    c.submit('gpu-generated indirect and copy', encoder => {
      let pass = encoder.beginComputePass();
      pass.setPipeline(init.pipeline); pass.setBindGroup(0, a); c.dispatch(pass, 1); pass.end();
      pass = encoder.beginComputePass();
      pass.setPipeline(work.pipeline); pass.setBindGroup(0, b); c.dispatchIndirect(pass, args); pass.end();
      c.copy(encoder, output, intermediate, 16);
      c.copy(encoder, intermediate, readback, 16);
    });
    await c.completed();
    await readback.mapAsync(GPUMapMode.READ);
    result.native = Array.from(new Uint32Array(readback.getMappedRange()));
    readback.unmap();
    // Two ordered native Three TSL dispatches, no intervening host readback.
    const attribute = new StorageBufferAttribute(new Uint32Array([1, 2, 3, 4]), 1);
    const values = storage(attribute, 'uint', 4);
    const kernel = Fn(() => {
      const v = values.element(instanceIndex);
      v.assign(v.mul(uint(2)).add(uint(1)));
    })().compute(4);
    c.registerTsl('tsl-affine', kernel, 16);
    c.submitTsl('tsl-affine'); c.submitTsl('tsl-affine');
    await c.completed();
    result.tsl = Array.from(new Uint32Array(await nodes.getArrayBufferAsync(attribute)));
    result.beforeRelease = c.snapshot();
    c.release('output'); c.release('args'); c.release('intermediate'); c.release('readback');
    result.afterRelease = c.snapshot();
    result.draw = await indirectDrawWitness(c, device);
    result.afterDraw = c.snapshot();
    result.fallbackCompute = computeAvailable({ isWebGLBackend: true });
  } finally { result.validation = (await device.popErrorScope())?.message ?? null; }
  device.destroy();
  await device.lost;
  await Promise.resolve();
  result.afterLoss = c.snapshot();
  try { c.submit('stale', () => {}); result.staleRejected = false; }
  catch { result.staleRejected = true; }
  const replacement = await session.replaceLost(new AbortController().signal);
  if (replacement.status !== 'ready') throw Error('Replacement failed: ' + replacement.status);
  session = replacement.session;
  const fresh = session.computeArchitecture(4096);
  result.replacement = fresh.snapshot();
  // Independent AR-12 probe on the replacement device. Its own compute service keeps
  // the AR-01 schedule receipt's exact accounting on `fresh` untouched.
  const probe = new NativeCompute(session.nodes, session.device, 4096);
  const witness = probe.allocate('fresh', 4, GPUBufferUsage.COPY_DST);
  device !== session.device && session.device.queue.writeBuffer(witness, 0, new Uint32Array([42]));
  await probe.completed();
  const timingBuffer = probe.allocate('timing-args', 12, GPUBufferUsage.STORAGE);
  const timingKernel = await probe.compile('ar12-initialize', `
    @group(0) @binding(0) var<storage, read_write> args: array<u32>;
    @compute @workgroup_size(1) fn main() { args[0] = 4u; args[1] = 1u; args[2] = 1u; }`);
  const timingBind = session.device.createBindGroup({ layout: timingKernel.pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: timingBuffer } }] });
  session.device.pushErrorScope('validation');
  try {
    result.profileProbe = await probe.profileComputePass('ar12-initialize', pass => {
      pass.setPipeline(timingKernel.pipeline); pass.setBindGroup(0, timingBind); probe.dispatch(pass, 1);
    });
    await probe.completed();
    probe.release('timing-args');
    result.profileAfter = probe.snapshot();
    result.profileTimestampSupported = session.device.features.has('timestamp-query');
  } finally { result.profileValidation = (await session.device.popErrorScope())?.message ?? null; }
  session.device.pushErrorScope('validation');
  try { result.storageTexture = await storageTextureWitness(probe, session.device); }
  finally { result.storageTextureValidation = (await session.device.popErrorScope())?.message ?? null; }
  probe.dispose();
  session.device.pushErrorScope('validation');
  try { result.schedule = await scheduleWitness(fresh, session.device); }
  finally { result.scheduleValidation = (await session.device.popErrorScope())?.message ?? null; }
  session.device.pushErrorScope('validation');
  try { result.resident = await residentWitness(fresh,session.device); }
  finally { result.residentValidation = (await session.device.popErrorScope())?.message ?? null; }
  result.residentReleased=fresh.snapshot();
  result.replacementFeatures = Array.from(session.device.features);
  session.dispose();
  result.scheduleDisposed = fresh.snapshot();
  result.replacementDevice = device !== session.device;
  result.status = 'executed';
} catch (error) { result.errors.push(String(error)); }
finally {
  try { session?.dispose(); } catch (error) { result.errors.push(String(error)); }
  window.nativeComputeResult = result;
}
