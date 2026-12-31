import { Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { WebGPUGraphics } from '../../src/rendering/webgpu-graphics.ts';
import { NativeCompaction } from '../../src/rendering/native-compaction.ts';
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
    async function exercise(name, mask, n, frames) {
      const compact = await NativeCompaction.create(compute, device, name, mask, n);
      const bytes = Math.max(1, n) * 4;
      const readback = compute.allocate(name + ':readback', 2 * bytes + 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
      for (const [frame, produce] of frames.entries()) {
        const input = produce();
        compact.dispatch();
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
        result.cases.push({ name, n, frame, count, expectedCount: expected.length,
          exact: count === expected.length && indices.length === expected.length && indices.every((v, i) => v === expected[i]),
          inputExact: input === undefined || flags.every((v, i) => v === input[i]),
          ordered: indices.every((v, i) => i === 0 || v > indices[i - 1]) });
      }
      compute.release(name + ':readback');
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
