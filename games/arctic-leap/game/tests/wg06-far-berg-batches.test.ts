import { Frustum, Matrix4, PerspectiveCamera, type BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { brashRouteViews } from '../src/rendering/brash-route-views';
import { FarBergBatches } from '../src/rendering/far-berg-batches';
import { farBergGeometry } from '../src/rendering/far-ice';
import { byLooks } from '../src/rendering/scenery';
import { decorate, type FarBerg } from '../src/world/decoration';
import { DEFAULT_SEED, generateCourse } from '../src/world/generate';

const berg = (x: number, z: number, seed: number, kind: FarBerg['kind'] = 'table'): FarBerg =>
  ({ x, z, seed, kind, yaw: 0.3, width: 30, depth: 20, height: 12 });

function verifyAttributes(source: readonly BufferGeometry[], candidate: FarBergBatches) {
  expect(candidate.batches.flatMap(b => [...b.members]).sort((a, b) => a - b)).toEqual(source.map((_, i) => i));
  for (const batch of candidate.batches) {
    let vertices = 0, indices = 0;
    for (const member of batch.members) {
      const original = source[member]!;
      for (const name of Object.keys(original.attributes)) {
        const a = original.getAttribute(name), b = batch.geometry.getAttribute(name);
        expect(b.itemSize).toBe(a.itemSize);
        expect(b.normalized).toBe(a.normalized);
        expect(Array.from(b.array.slice(vertices * b.itemSize, (vertices + a.count) * b.itemSize))).toEqual(Array.from(a.array));
      }
      const index = original.index!;
      expect(Array.from(batch.geometry.index!.array.slice(indices, indices + index.count))).toEqual(Array.from(index.array, n => n + vertices));
      vertices += original.getAttribute('position').count;
      indices += index.count;
      const bound = batch.geometry.boundingSphere!, sphere = original.boundingSphere!;
      expect(bound.center.distanceTo(sphere.center) + sphere.radius).toBeLessThanOrEqual(bound.radius + 1e-8);
    }
    expect(batch.geometry.getAttribute('position').count).toBe(vertices);
    expect(batch.geometry.index!.count).toBe(indices);
    expect(batch.triangles).toBe(indices / 3);
  }
}

test('spatial batches preserve every vertex, normal, local attribute, index and source culling sphere', () => {
  const source = [berg(0, -180, 1), berg(350, -120, 2, 'peaks'), berg(30, -185, 3, 'wedge'), berg(360, -125, 4, 'dome')].map(b => farBergGeometry([b]));
  const candidate = new FarBergBatches(source, 2);
  const individual = new FarBergBatches(source, 1);
  try {
    expect(candidate.batches.map(b => b.members)).toEqual([[0, 2], [1, 3]]);
    verifyAttributes(source, candidate);
    const camera = new PerspectiveCamera(60, 1, 0.1, 1200);
    camera.updateMatrixWorld(true);
    const view = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    expect(individual.visible(view).draws).toBe(2);
    expect(candidate.visible(view)).toEqual({ draws: 1, triangles: individual.visible(view).triangles });
    const owned = candidate.batches.map(b => b.geometry), disposed: BufferGeometry[] = [];
    for (const g of [...source, ...owned]) g.addEventListener('dispose', () => disposed.push(g));
    candidate.dispose();
    candidate.dispose();
    individual.dispose();
    expect(disposed).toEqual(owned);
  } finally {
    candidate.dispose(); individual.dispose();
    for (const g of source) g.dispose();
  }
});

test('empty and invalid batch requests are handled', () => {
  const empty = new FarBergBatches([], 2);
  expect(empty.batches).toEqual([]);
  expect(empty.visible(new Frustum())).toEqual({ draws: 0, triangles: 0 });
  empty.dispose();
  expect(() => new FarBergBatches([], 0)).toThrow(RangeError);
});

test('course views compare candidate draw/triangle tradeoffs without hiding any individually visible iceberg', { timeout: 60_000 }, () => {
  const course = generateCourse(DEFAULT_SEED);
  const ordered = byLooks(decorate(course).farBergs);
  const views = [...brashRouteViews(course), ...brashRouteViews(course, 640, 360, true)];
  const reports = [];
  for (const limit of [7, 10, 13]) {
    const source = ordered.slice(0, limit).map(b => farBergGeometry([b]));
    const baseline = new FarBergBatches(source, 1);
    try {
      for (const size of [2, 3, 4]) {
        const candidate = new FarBergBatches(source, size);
        try {
          verifyAttributes(source, candidate);
          const totals = { limit, size, views: views.length, baseDraws: 0, draws: 0, baseTriangles: 0, triangles: 0, peakBaseTriangles: 0, peakTriangles: 0, worseDrawViews: 0 };
          for (const sample of views) {
            const frustum = new Frustum().setFromProjectionMatrix(sample.projection, sample.coordinateSystem);
            for (const batch of candidate.batches) {
              if (batch.members.some(i => frustum.intersectsSphere(source[i]!.boundingSphere!))) {
                expect(frustum.intersectsSphere(batch.geometry.boundingSphere!)).toBe(true);
              }
            }
            const base = baseline.visible(frustum), batched = candidate.visible(frustum);
            totals.baseDraws += base.draws; totals.draws += batched.draws;
            totals.baseTriangles += base.triangles; totals.triangles += batched.triangles;
            totals.peakBaseTriangles = Math.max(totals.peakBaseTriangles, base.triangles);
            totals.peakTriangles = Math.max(totals.peakTriangles, batched.triangles);
            totals.worseDrawViews += Number(batched.draws > base.draws);
          }
          reports.push(totals);
        } finally { candidate.dispose(); }
      }
    } finally {
      baseline.dispose();
      for (const g of source) g.dispose();
    }
  }
  // These are static bounding-sphere candidate counts, not measured GPU
  // submission or rendering results. Do not select a runtime default here.
  console.log('WG-06 distant iceberg batching calibration', JSON.stringify(reports));
  expect(reports).toHaveLength(9);
});
