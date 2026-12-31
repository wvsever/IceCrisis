import { Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three';
import { WebGPUGraphics } from '../../src/rendering/webgpu-graphics.ts';
import { NativeFrustum } from '../../src/rendering/native-frustum.ts';
import { BrashCullIndex } from '../../src/rendering/brash-cull-index.ts';
import { brashRouteViews } from '../../src/rendering/brash-route-views.ts';
import { DEFAULT_SEED, generateCourse } from '../../src/world/generate.ts';
import { decorate } from '../../src/world/decoration.ts';
import { placePack } from '../../src/world/pack.ts';

const result = { status: 'failed', errors: [], cases: [] };
let session;
try {
  const opened = await WebGPUGraphics.openForGame();
  if (opened.status !== 'ready') throw Error('Native session: ' + opened.status);
  session = opened.session;
  result.actual = session.diagnostics.backend;
  result.identity = session.diagnostics.rendererIdentity;
  const { device } = session, compute = session.computeArchitecture(4 * 1024 * 1024);
  const course = generateCourse(DEFAULT_SEED);
  const bounds = placePack(course, decorate(course).nearBergs)
    .map(f => new Sphere(new Vector3(f.x, 0, f.z), f.radius + 1));
  // Non-multiple of workgroup width, plus tangent and near-tangent cases.
  const synthetic = Array.from({ length: 131 }, (_, i) =>
    new Sphere(new Vector3(i % 3 === 0 ? 0 : 80 + i, 0, -20), 1));
  synthetic[0] = new Sphere(new Vector3(0, 0, -1), 0);
  synthetic[1] = new Sphere(new Vector3(0, 0, -201), 1);
  synthetic[2] = new Sphere(new Vector3(0, 0, -201.00001), 1);
  device.pushErrorScope('validation');
  try {
    for (const [name, spheres] of [['synthetic', synthetic], ['pack', bounds]]) {
      const workload = await NativeFrustum.create(compute, device, name, spheres);
      const cpu = new BrashCullIndex(spheres), selection = [];
      const readback = compute.allocate(name + ':readback', spheres.length * 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
      const views = [];
      if (name === 'synthetic') {
        const camera = new PerspectiveCamera(60, 1, 1, 200);
        for (const coordinate of [WebGLCoordinateSystem, WebGPUCoordinateSystem]) {
          camera.coordinateSystem = coordinate;
          camera.updateProjectionMatrix();
          for (const yaw of [0, Math.PI, 0]) {
            camera.rotation.y = yaw;
            camera.updateMatrixWorld(true);
            views.push(new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), coordinate));
          }
        }
      } else {
        for (const native of [false, true])
          for (const view of brashRouteViews(course, 640, 360, native).filter((_, i, a) => i < 4 || (i >= Math.floor(a.length / 8) * 4 && i < Math.floor(a.length / 8) * 4 + 4) || i >= a.length - 4))
            views.push(new Frustum().setFromProjectionMatrix(view.projection, view.coordinateSystem));
      }
      for (const [view, frustum] of views.entries()) {
        workload.dispatch(frustum);
        compute.submit('diagnostic copy', e => compute.copy(e, workload.visibility, readback, spheres.length * 4));
        await readback.mapAsync(GPUMapMode.READ);
        const mask = Array.from(new Uint32Array(readback.getMappedRange()));
        readback.unmap();
        cpu.select(frustum, selection);
        const expected = new Set(selection);
        const missing = selection.filter(i => mask[i] !== 1);
        const extra = mask.flatMap((v, i) => v === 1 && !expected.has(i) ? [i] : []);
        // Extra selections must be near a rejecting plane; do not allow
        // a broken all-visible implementation to satisfy the witness.
        const farExtra = extra.filter(i => frustum.planes.some(p => {
          const s = spheres[i], c = s.center;
          const margin = 0.00002 * (Math.abs(c.x) + Math.abs(c.y) + Math.abs(c.z) + Math.abs(p.constant) + s.radius + 1);
          return p.distanceToPoint(c) < -s.radius - margin;
        }));
        result.cases.push({ name, view, expected: selection.length, actual: mask.filter(x => x === 1).length,
          missing, extra, farExtra, invalid: mask.filter(x => x !== 0 && x !== 1).length });
      }
      compute.release(name + ':readback');
      workload.dispose(); workload.dispose();
      try { workload.dispatch(views[0]); throw Error('Disposed workload accepted'); }
      catch (error) { if (!String(error).includes('Visibility workload unavailable')) throw error; }
    }
    const empty = await NativeFrustum.create(compute, device, 'empty', []);
    const camera = new PerspectiveCamera(60, 1, 1, 200);
    const before = compute.snapshot().submissions;
    empty.dispatch(new Frustum().setFromProjectionMatrix(camera.projectionMatrix));
    result.emptyNoDispatch = compute.snapshot().submissions === before;
    empty.dispose();
    result.snapshot = compute.snapshot();
  } finally { result.validation = (await device.popErrorScope())?.message ?? null; }
  result.status = 'executed';
} catch (error) { result.errors.push(String(error)); }
finally {
  try { session?.dispose(); } catch (error) { result.errors.push(String(error)); }
  window.nativeFrustumResult = result;
}
