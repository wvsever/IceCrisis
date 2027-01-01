import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Matrix4, PerspectiveCamera, type BufferGeometry as Geometry } from 'three';
import { expect, test } from 'vitest';
import { FarBergIndexCompaction } from '../src/rendering/far-berg-index-compaction';
import { brashRouteViews } from '../src/rendering/brash-route-views';
import { farBergGeometry } from '../src/rendering/far-ice';
import { byLooks } from '../src/rendering/scenery';
import { decorate, type FarBerg } from '../src/world/decoration';
import { DEFAULT_SEED, generateCourse } from '../src/world/generate';

const berg = (x: number, z: number, seed: number): FarBerg =>
  ({ x, z, seed, kind: 'table', yaw: 0.3, width: 30, depth: 20, height: 12 });

function expected(source: readonly Geometry[], frustum: Frustum) {
  const indices: number[] = [];
  let vertices = 0, visible = 0;
  for (const g of source) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (frustum.intersectsSphere(g.boundingSphere!)) {
      visible++;
      for (const index of g.index!.array) indices.push(index + vertices);
    }
    vertices += g.getAttribute('position').count;
  }
  return { indices, visible };
}

function check(compactor: FarBergIndexCompaction, source: readonly Geometry[], frustum: Frustum) {
  const want = expected(source, frustum), work = compactor.update(frustum);
  expect(compactor.geometry.drawRange).toEqual({ start: 0, count: want.indices.length });
  expect(Array.from(compactor.geometry.index!.array.slice(0, want.indices.length))).toEqual(want.indices);
  expect(work.visible).toBe(want.visible);
  expect(work.draws).toBe(Number(want.visible > 0));
  expect(work.triangles).toBe(want.indices.length / 3);
  return { ...work };
}

test('compaction preserves exact geometry, visibility and pending ranges across turns and empty views', () => {
  const source = [berg(0, -180, 1), berg(350, -120, 2), berg(30, -185, 3)].map(b => farBergGeometry([b]));
  const c = new FarBergIndexCompaction(source);
  const camera = new PerspectiveCamera(60, 1, 0.1, 1200);
  const view = () => {
    camera.updateMatrixWorld(true);
    return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };
  try {
    for (const name of Object.keys(source[0]!.attributes)) {
      expect(Array.from(c.geometry.getAttribute(name).array)).toEqual(source.flatMap(g => Array.from(g.getAttribute(name).array)));
    }
    const index = c.geometry.index!;
    expect(index.usage).toBe(DynamicDrawUsage);
    expect(c.geometry.drawRange.count).toBe(0);
    const first = check(c, source, view());
    expect(first.visible).toBe(2);
    expect(first.draws).toBe(1);
    expect(first.requestedBytes).toBe(first.triangles * 3 * index.array.BYTES_PER_ELEMENT);
    const version = index.version, ranges = index.updateRanges.map(r => ({ ...r }));
    expect(check(c, source, view()).requestedBytes).toBe(0);
    expect(index.version).toBe(version);
    expect(index.updateRanges).toEqual(ranges);
    camera.rotation.y = Math.PI;
    expect(check(c, source, view()).visible).toBe(0);
    expect(index.version).toBe(version);
    expect(index.updateRanges).toEqual(ranges);
    camera.rotation.y = 0;
    expect(check(c, source, view()).triangles).toBe(first.triangles);
    expect(index.updateRanges).toEqual([{ start: 0, count: first.triangles * 3 }]);
    let released = 0;
    c.geometry.addEventListener('dispose', () => released++);
    c.dispose(); c.dispose();
    expect(released).toBe(1);
    expect(() => c.update(view())).toThrow();
  } finally { c.dispose(); source.forEach(g => g.dispose()); }
});

test('remapped indices retain 32-bit width and partial source ranges are rejected', () => {
  const make = () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(40000 * 3), 3));
    g.setIndex([0, 1, 39999]);
    return g;
  };
  const a = make(), b = make(), c = new FarBergIndexCompaction([a, b]);
  try {
    const work = check(c, [a, b], new Frustum());
    expect(c.geometry.index!.array).toBeInstanceOf(Uint32Array);
    expect(work.requestedBytes).toBe(24);
    expect(Array.from(c.geometry.index!.array)).toEqual([0, 1, 39999, 40000, 40001, 79999]);
    a.setDrawRange(0, 2);
    expect(() => new FarBergIndexCompaction([a])).toThrow();
    expect(() => new FarBergIndexCompaction([])).toThrow();
  } finally { c.dispose(); a.dispose(); b.dispose(); }
});

test('course calibration retains exact baseline triangle counts with at most one candidate draw', { timeout: 60_000 }, () => {
  const course = generateCourse(DEFAULT_SEED), ordered = byLooks(decorate(course).farBergs);
  const views = [...brashRouteViews(course), ...brashRouteViews(course, 640, 360, true)];
  const reports = [];
  for (const limit of [7, 10, 13]) {
    const source = ordered.slice(0, limit).map(b => farBergGeometry([b]));
    const c = new FarBergIndexCompaction(source);
    try {
      const totals = { limit, views: views.length, baseDraws: 0, draws: 0, triangles: 0, requestedBytes: 0, peakRequestedBytes: 0 };
      for (const sample of views) {
        const f = new Frustum().setFromProjectionMatrix(sample.projection, sample.coordinateSystem);
        const work = check(c, source, f);
        totals.baseDraws += work.visible;
        totals.draws += work.draws;
        totals.triangles += work.triangles;
        totals.requestedBytes += work.requestedBytes;
        totals.peakRequestedBytes = Math.max(totals.peakRequestedBytes, work.requestedBytes);
        expect(check(c, source, f).requestedBytes).toBe(0);
      }
      expect(totals.draws).toBeLessThanOrEqual(totals.baseDraws);
      reports.push(totals);
    } finally { c.dispose(); source.forEach(g => g.dispose()); }
  }
  // Candidate counts and requested index bytes only. No measured GPU transfer or timing claim.
  console.log('WG-06 iceberg index compaction calibration', JSON.stringify(reports));
  expect(reports).toHaveLength(3);
});
