import { Color, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { brokenIce, iceVariant } from '../src/rendering/brash-ice';
import { partitionIce, SpatialBrash } from '../src/rendering/brash-spatial';
import { decorate, type IcePiece } from '../src/world/decoration';
import { generateCourse } from '../src/world/generate';

test.each([1, 3, 7])('spatial partition preserves seeded ice and quality prefixes for seed %i', seed => {
  const course = generateCourse(seed), original = JSON.stringify(course), plan = decorate(course);
  for (const fraction of [0.35, 0.65, 1]) {
    const pieces = plan.ice.slice(0, Math.round(plan.ice.length * fraction)), cells = partitionIce(pieces, 24);
    expect(partitionIce(pieces, 24)).toEqual(cells);
    expect(cells.flatMap(c => c.pieces)).toHaveLength(pieces.length);
    expect(new Set(cells.flatMap(c => c.pieces))).toEqual(new Set(pieces));
    for (const c of cells) for (const p of c.pieces) {
      expect([Math.floor(p.x / 24), Math.floor(p.z / 24), iceVariant(p)]).toEqual([c.x, c.z, c.variant]);
    }
  }
  expect(JSON.stringify(course)).toBe(original);
  expect(decorate(course)).toEqual(plan);
});

const piece = (x: number, z: number): IcePiece => ({
  x, z, shape: 0, phase: 0, size: 0.4, height: 0.1, yaw: 0.2,
  tilt: 0.1, tiltTowards: 1, sway: 0.3, rate: 0.2, tone: 0.5,
});

test('frustum excludes distant cells while preserving animated transforms and instance colours', () => {
  const pieces = [piece(-100, -12), piece(-1, -12), piece(100, -12)];
  const spatial = new SpatialBrash(pieces, 16), baseline = brokenIce(0, pieces);
  expect(spatial.batches).toHaveLength(3);
  expect(new Set(spatial.meshes.map(m => m.geometry)).size).toBe(1);
  expect(new Set(spatial.meshes.map(m => m.material)).size).toBe(1);
  const camera = new PerspectiveCamera(60, 1, 0.1, 200);
  camera.updateMatrixWorld(true);
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  for (const time of [0, 12, 123, 0]) {
    spatial.update(time); baseline.update(time);
    for (const batch of spatial.batches) for (let i = 0; i < batch.pieces.length; i++) {
      const expected = new Matrix4(), actual = new Matrix4(), a = new Color(), b = new Color();
      const index = pieces.indexOf(batch.pieces[i]!);
      baseline.mesh.getMatrixAt(index, expected); batch.mesh.getMatrixAt(i, actual);
      baseline.mesh.getColorAt(index, a); batch.mesh.getColorAt(i, b);
      expect(actual.elements).toEqual(expected.elements);
      expect(b).toEqual(a);
      const positions = batch.mesh.geometry.getAttribute('position');
      for (let j = 0; j < positions.count; j++) {
        const point = new Vector3().fromBufferAttribute(positions, j).applyMatrix4(actual);
        expect(batch.mesh.boundingSphere!.containsPoint(point)).toBe(true);
      }
    }
    expect(spatial.visibility(projection)).toEqual({ batches: 1, instances: 1, triangles: baseline.mesh.geometry.index!.count / 3 });
  }
  spatial.dispose();
  baseline.mesh.geometry.dispose();
  const material = baseline.mesh.material;
  (Array.isArray(material) ? material : [material]).forEach(m => m.dispose());
  baseline.mesh.dispose();
});

test('shared family resources and independent instance buffers are disposed exactly once', () => {
  const spatial = new SpatialBrash([piece(-100, -12), piece(100, -12)], 16);
  let geometries = 0, materials = 0, instances = 0;
  spatial.meshes[0]!.geometry.addEventListener('dispose', () => geometries++);
  const m = spatial.meshes[0]!.material;
  for (const material of Array.isArray(m) ? m : [m]) material.addEventListener('dispose', () => materials++);
  for (const mesh of spatial.meshes) mesh.addEventListener('dispose', () => instances++);
  spatial.dispose(); spatial.dispose(); spatial.update(20);
  expect({ geometries, materials, instances }).toEqual({ geometries: 1, materials: 1, instances: 2 });
  expect(spatial.group.children).toHaveLength(0);
  expect(spatial.visibility(new Matrix4())).toEqual({ batches: 0, instances: 0, triangles: 0 });
});

test('empty partition is valid and invalid cell sizes fail closed', () => {
  expect(partitionIce([], 16)).toEqual([]);
  for (const size of [0, -1, Infinity, NaN]) expect(() => partitionIce([], size)).toThrow(RangeError);
});
