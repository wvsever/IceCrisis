import { Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { WebGPUGraphics } from '../../src/rendering/webgpu-graphics.ts';
import { NativeCompaction } from '../../src/rendering/native-compaction.ts';
import { NativeParticleDraw } from '../../../../../arctic-engine/effects/native-particle-draw.ts';
import { NativeFrustum } from '../../src/rendering/native-frustum.ts';
import { DEFAULT_SEED, generateCourse } from '../../src/world/generate.ts';
import { decorate } from '../../src/world/decoration.ts';
import { placePack } from '../../src/world/pack.ts';
import { brashRouteViews } from '../../src/rendering/brash-route-views.ts';

const result = { status: 'failed', errors: [], cases: [] };
let session;
try {
  const opened = await WebGPUGraphics.openForGame();
  if (opened.status !== 'ready') throw Error('Native session: ' + opened.status);
  session = opened.session;
  result.actual = session.diagnostics.backend;
  const { device } = session, compute = session.computeArchitecture(8 * 1024 * 1024);
  device.pushErrorScope('validation');
  try {
    async function exercise(name, mask, n, frames, prepared) {
      // Test-only offscreen raster witness on the renderer's admitted device.
      // Alternating cases cover both core indirect command formats.
      const indexed = n % 2 === 1;
      const compact = prepared ?? await NativeCompaction.create(compute, device, name, mask, n,
        indexed ? { indexed: true, indexCount: 1 } : { indexed: false, vertexCount: 1 });
      const width = 128, height = Math.max(1, Math.ceil(n / width));
      const target = device.createTexture({ size: [width, height], format: 'rgba8unorm',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      const image = compute.allocate(name + ':image', width * height * 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
      const index = indexed ? compute.allocate(name + ':index', 4, GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST) : undefined;
      if (index) compute.initializeBuffer(index, new ArrayBuffer(4));
      const shader = device.createShaderModule({ code: `
        @group(0) @binding(0) var<storage, read> indices: array<u32>;
        @vertex fn vertex(@builtin(instance_index) i: u32) -> @builtin(position) vec4f {
          let s = indices[i];
          let x = (f32(s % 128u) + 0.5) / 128.0;
          let y = (f32(s / 128u) + 0.5) / f32(${height}u);
          return vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
        }
        @fragment fn fragment() -> @location(0) vec4f { return vec4f(1.0); }
      ` });
      const pipeline = await device.createRenderPipelineAsync({ layout: 'auto',
        vertex: { module: shader, entryPoint: 'vertex' },
        fragment: { module: shader, entryPoint: 'fragment', targets: [{ format: 'rgba8unorm' }] },
        primitive: { topology: 'point-list' } });
      const bindings = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: compact.indices } }] });
      const bytes = Math.max(1, n) * 4;
      const readback = compute.allocate(name + ':readback', 2 * bytes + 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
      for (const [frame, produce] of frames.entries()) {
        const input = produce();
        compact.dispatch();
        // Draw directly from the GPU-generated command and compacted indices.
        // No host count or indices are observed before the render is submitted.
        compute.submit('indirect raster witness', e => {
          const pass = e.beginRenderPass({ colorAttachments: [{ view: target.createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
          pass.setPipeline(pipeline); pass.setBindGroup(0, bindings);
          if (index) pass.setIndexBuffer(index, 'uint32');
          compute.drawIndirect(pass, compact.indirectArgs, 0, indexed);
          pass.end();
          e.copyTextureToBuffer({ texture: target }, { buffer: image, bytesPerRow: width * 4 }, [width, height]);
        });
        // Queue the complete producer/consumer chain before any diagnostic mapping.
        compute.submit('diagnostic copy', e => {
          compute.copy(e, compact.visibleCount, readback, 4);
          compute.copy(e, compact.indices, readback, bytes, 0, 4);
          if (n) compute.copy(e, mask, readback, bytes, 0, 4 + bytes);
        });
        await readback.mapAsync(GPUMapMode.READ);
        const data = new Uint32Array(readback.getMappedRange());
        const count = data[0];
        const indices = Array.from(data.slice(1, 1 + Math.min(count, n)));
        const flags = n ? Array.from(data.slice(1 + bytes / 4)) : [];
        readback.unmap();
        const expected = flags.flatMap((v, i) => v !== 0 ? [i] : []);
        await image.mapAsync(GPUMapMode.READ);
        const pixels = new Uint8Array(image.getMappedRange());
        const rasterExact = Array.from({ length: width * height }, (_, i) =>
          pixels[i * 4] === (i < n && flags[i] !== 0 ? 255 : 0)).every(Boolean);
        image.unmap();
        result.cases.push({ name, n, frame, count, expectedCount: expected.length, indexed, rasterExact,
          exact: count === expected.length && indices.length === expected.length && indices.every((v, i) => v === expected[i]),
          inputExact: input === undefined || flags.every((v, i) => v === input[i]),
          ordered: indices.every((v, i) => i === 0 || v > indices[i - 1]) });
      }
      compute.release(name + ':readback');
      compute.release(name + ':image');
      if (index) compute.release(name + ':index');
      target.destroy();
      compact.dispose(); compact.dispose();
      try { compact.dispatch(); result.errors.push('Disposed workload accepted'); }
      catch (error) { if (!String(error).includes('disposed')) throw error; }
    }

    for (const n of [0, 1, 63, 64, 65, 131, 4097]) {
      const name = 'synthetic-' + n;
      const mask = compute.allocate(name + ':mask', Math.max(1, n) * 4,
        GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
      const patterns = [
        () => 1, () => 0, i => Number(i % 3 === 0), i => Number(i === n - 1),
        i => Number(i % 3 === 0), () => 1,
      ];
      await exercise(name, mask, n, patterns.map(pattern => () => {
        const input = Uint32Array.from({ length: n }, (_, i) => pattern(i));
        if (n) device.queue.writeBuffer(mask, 0, input);
        return input;
      }));
      compute.release(name + ':mask');
    }

    // Native particle lifetime producer -> stable compaction -> indirect raster.
    // Uploads here are synthetic test checkpoints, not gameplay-frame inputs.
    const particleN = 65, particleName = 'particle-chain';
    const positions = compute.allocate(particleName + ':positions', particleN * 16,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const velocities = compute.allocate(particleName + ':velocities', particleN * 16,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const particleDraw = await NativeParticleDraw.create(compute, device, particleName,
      positions, velocities, particleN, { indexed: true, indexCount: 1 });
    const frames = [
      i => [0, 1],
      i => [1, 1],
      i => [i % 3 === 0 ? 0.5 : 2, 1],
      i => i === particleN - 1 ? [0, 1] : [-1, 1],
      i => i === 0 ? [0, Infinity] : i === 1 ? [NaN, 1] : i === 2 ? [0, NaN] : [0, 0],
      i => [0, 1],
    ];
    await exercise(particleName, particleDraw.flags, particleN, frames.map(pattern => () => {
      const a = new Float32Array(particleN * 4), b = new Float32Array(particleN * 4);
      const expected = Uint32Array.from({ length: particleN }, (_, i) => {
        const [age, life] = pattern(i);
        a[i * 4 + 3] = age; b[i * 4 + 3] = life;
        return Number(Number.isFinite(life) && age >= 0 && age < life);
      });
      device.queue.writeBuffer(positions, 0, a);
      device.queue.writeBuffer(velocities, 0, b);
      return expected;
    }), particleDraw);
    compute.release(particleName + ':velocities');
    compute.release(particleName + ':positions');

    const course = generateCourse(DEFAULT_SEED);
    const spheres = placePack(course, decorate(course).nearBergs)
      .map(f => new Sphere(new Vector3(f.x, 0, f.z), f.radius + 1));
    const producer = await NativeFrustum.create(compute, device, 'pack', spheres);
    const views = brashRouteViews(course, 640, 360, true);
    const camera = new PerspectiveCamera(60, 1, 1, 200);
    camera.updateMatrixWorld(true);
    const samples = [new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)),
      ...views.filter((_, i) => i < 4 || i >= views.length - 4)
      .map(v => new Frustum().setFromProjectionMatrix(v.projection, v.coordinateSystem))];
    await exercise('pack-chain', producer.visibility, producer.count,
      samples.map(f => () => { producer.dispatch(f); }));
    producer.dispose();
    result.snapshot = compute.snapshot();
  } finally { result.validation = (await device.popErrorScope())?.message ?? null; }
  result.status = 'executed';
} catch (error) { result.errors.push(String(error)); }
finally {
  try { session?.dispose(); } catch (error) { result.errors.push(String(error)); }
  window.nativeCompactionResult = result;
}
