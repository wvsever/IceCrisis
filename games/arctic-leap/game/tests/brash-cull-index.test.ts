import { Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3, WebGPUCoordinateSystem, WebGLCoordinateSystem } from 'three';
import { expect, test } from 'vitest';
import { BrashCullIndex } from '../src/rendering/brash-cull-index';
import { brashGeometry, brokenIce, collectBrashBounds, iceVariant, ICE_VARIANTS } from '../src/rendering/brash-ice';
import { brashRouteViews } from '../src/rendering/brash-route-views';
import { decorate, type IcePiece } from '../src/world/decoration';
import { DEFAULT_SEED, generateCourse } from '../src/world/generate';

const view = (camera: PerspectiveCamera) => {
  camera.updateMatrixWorld(true);
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
};
const linear = (bounds: readonly Sphere[], frustum: Frustum) => bounds.flatMap((s, i) => frustum.intersectsSphere(s) ? [i] : []);

test('hierarchy rejects offscreen clusters, preserving exact source order and conservative edge spheres', () => {
  const bounds = Array.from({ length: 256 }, (_, i) => {
    const x = i % 4 === 0 ? 0 : (i % 2 ? -1 : 1) * (150 + i);
    return new Sphere(new Vector3(x, 0, -30 - i % 8), 0.6);
  });
  // A centre outside the frustum can still have a visible animated envelope.
  bounds[1] = new Sphere(new Vector3(40, 0, -30), 25);
  const culler = new BrashCullIndex(bounds), selected: number[] = [];
  const camera = new PerspectiveCamera(60, 1, 0.1, 200);
  const f = view(camera), expected = linear(bounds, f);
  expect(expected).toContain(1);
  const work = { ...culler.select(f, selected) };
  expect(selected).toEqual(expected);
  expect(work.spheres).toBeLessThan(bounds.length);
  expect(work.boxes + work.spheres).toBeLessThan(bounds.length);
  camera.rotation.y = Math.PI;
  culler.select(view(camera), selected);
  expect(selected).toEqual([]);
  culler.select(f, selected);
  expect(selected).toEqual(expected);
});

test('small and empty families retain linear semantics and reuse output storage', () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 200), f = view(camera), selected = [999];
  for (const bounds of [[], [new Sphere(new Vector3(0, 0, -10), 1)]]) {
    const index = new BrashCullIndex(bounds);
    expect(index.select(f, selected)).toEqual({ boxes: 0, spheres: bounds.length, selected: bounds.length });
    expect(selected).toEqual(linear(bounds, f));
  }
  expect(() => new BrashCullIndex([], 0)).toThrow(RangeError);
});

test('real course camera calibration compares exact selections with the current compacting baseline', { timeout: 60_000 }, () => {
  const course = generateCourse(DEFAULT_SEED), plan = decorate(course);
  const views = brashRouteViews(course);
  const gpuViews = brashRouteViews(course, 640, 360, true);
  const reports = [];
  for (const fraction of [0.35, 0.65, 1]) {
    const pieces = plan.ice.slice(0, Math.round(plan.ice.length * fraction));
    let linearSpheres = 0, indexedSpheres = 0, indexedBoxes = 0, triangles = 0, draws = 0;
    for (let variant = 0; variant < ICE_VARIANTS; variant++) {
      const family = pieces.filter(p => iceVariant(p) === variant);
      if (!family.length) continue;
      const geometry = brashGeometry(variant), bounds: Sphere[] = [];
      collectBrashBounds(geometry, family, bounds);
      const culler = new BrashCullIndex(bounds), output: number[] = [];
      for (let i = 0; i < views.length; i++) {
        const sample = views[i]!, gpu = gpuViews[i]!;
        const f = new Frustum().setFromProjectionMatrix(sample.projection, sample.coordinateSystem);
        const gf = new Frustum().setFromProjectionMatrix(gpu.projection, gpu.coordinateSystem);
        const expected = linear(bounds, f);
        const work = culler.select(f, output);
        expect(output).toEqual(expected);
        linearSpheres += bounds.length; indexedSpheres += work.spheres; indexedBoxes += work.boxes;
        triangles += output.length * geometry.index!.count / 3;
        draws += Number(output.length > 0);
        culler.select(gf, output);
        expect(output).toEqual(expected);
      }
      geometry.dispose();
    }
    reports.push({ fraction, linearSpheres, indexedSpheres, indexedBoxes, triangles, draws });
    expect(indexedSpheres).toBeLessThanOrEqual(linearSpheres);
  }
  // Operation counts only. No timing or physical GPU improvement claim.
  console.log('GPU-08 compacting baseline calibration', JSON.stringify(reports));
  expect(decorate(course)).toEqual(plan);
});

test('live brash compaction retains exact matrices and colors over turns, pause and rewind', () => {
  const base: IcePiece = { x: 0, z: 0, shape: 0, phase: 0, size: 0.4, height: 0.1, yaw: 0.2, tilt: 0.1, tiltTowards: 1, sway: 0.3, rate: 0.2, tone: 0.5 };
  const pieces = Array.from({ length: 96 }, (_, i) => ({ ...base, x: (i % 8 - 3.5) * 12, z: (Math.floor(i / 8) - 5.5) * 12, tone: i / 96 }));
  const compact = brokenIce(0, pieces), all = brokenIce(0, pieces), bounds: Sphere[] = [];
  collectBrashBounds(all.mesh.geometry, pieces, bounds);
  const camera = new PerspectiveCamera(58, 16 / 9, 0.15, 200);
  camera.position.set(0, 3, 0);
  for (const [time, yaw, coordinate] of [[0, 0, WebGLCoordinateSystem], [0, Math.PI, WebGPUCoordinateSystem], [12, Math.PI / 2, WebGPUCoordinateSystem], [0, 0, WebGLCoordinateSystem]] as const) {
    camera.rotation.y = yaw; camera.coordinateSystem = coordinate; camera.updateProjectionMatrix();
    const expected = linear(bounds, view(camera));
    all.update(time); compact.update(time, camera);
    expect(compact.mesh.count).toBe(expected.length);
    for (let i = 0; i < expected.length; i++) {
      const from = expected[i]!;
      expect(compact.mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16)).toEqual(all.mesh.instanceMatrix.array.slice(from * 16, from * 16 + 16));
      expect(compact.mesh.instanceColor!.array.slice(i * 3, i * 3 + 3)).toEqual(all.mesh.instanceColor!.array.slice(from * 3, from * 3 + 3));
    }
  }
  for (const { mesh } of [compact, all]) {
    mesh.geometry.dispose(); (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => m.dispose()); mesh.dispose();
  }
});

test('unchanged frustum reuses exact ordered visibility without geometric queries', () => {
  for (const count of [0, 7, 128]) {
    const bounds = Array.from({ length: count }, (_, i) =>
      new Sphere(new Vector3(i % 3 === 0 ? 0 : 80 + i, 0, -20), 1));
    const camera = new PerspectiveCamera(60, 1, 0.1, 200);
    const f = view(camera), index = new BrashCullIndex(bounds), output: number[] = [];
    const expected = linear(bounds, f);
    index.select(f, output);
    expect(output).toEqual(expected);
    // Caller owns its output; neither edits nor a different array may poison the cache.
    output.push(999);
    const other = [888];
    expect(index.select(f.clone(), other)).toEqual({ boxes: 0, spheres: 0, selected: expected.length });
    expect(other).toEqual(expected);
    expect(output).toEqual([...expected, 999]);

    // Same mutable frustum object, different coefficients: must recompute.
    camera.rotation.y = Math.PI;
    f.copy(view(camera));
    index.select(f, output);
    expect(output).toEqual(linear(bounds, f));
    expect(output).toEqual([]);
    expect(index.select(f, other)).toEqual({ boxes: 0, spheres: 0, selected: 0 });
    expect(other).toEqual([]);

    // A changed clip convention and camera orientation are both safe.
    camera.rotation.y = 0;
    camera.coordinateSystem = WebGPUCoordinateSystem;
    camera.updateProjectionMatrix();
    f.copy(view(camera));
    index.select(f, output);
    expect(output).toEqual(linear(bounds, f));
    expect(output).toEqual(expected);
  }
});
