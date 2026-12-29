import { Frustum, InstancedMesh, Matrix4, PerspectiveCamera, Sphere, Vector3, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';
import { expect, test } from 'vitest';
import { FollowCamera } from '../src/camera/camera';
import { PackIce, PACK_FAR } from '../src/rendering/pack-ice';
import { SceneryCullCamera } from '../src/rendering/pack-node';
import { floePose, floeTop } from '../src/simulation/course';
import { headingOf } from '../src/simulation/math';
import { decorate } from '../src/world/decoration';
import { DEFAULT_SEED, generateCourse } from '../src/world/generate';
import { placePack, PACK_SHAPES, type PackFloe } from '../src/world/pack';

function checkLinear(pack: PackIce, pieces: readonly PackFloe[], camera: PerspectiveCamera) {
  camera.updateMatrixWorld(true);
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const meshes = pack.group.children as InstancedMesh[];
  let draws = 0, triangles = 0, selected = 0, batch = 0;
  for (let shape = 0; shape < PACK_SHAPES; shape++) {
    const family = pieces.filter(f => f.shape === shape);
    if (!family.length) continue;
    const near: PackFloe[] = [], far: PackFloe[] = [];
    for (const f of family) {
      const sphere = new Sphere(new Vector3(f.x, 0, f.z), f.radius + 1);
      if (frustum.intersectsSphere(sphere)) (sphere.distanceToPoint(camera.position) < PACK_FAR ? near : far).push(f);
    }
    for (const expected of [near, far]) {
      const mesh = meshes[batch++]!;
      expect(mesh.count).toBe(expected.length);
      expect(mesh.visible).toBe(expected.length > 0);
      const positions = Array.from({ length: mesh.count }, (_, i) => [mesh.instanceMatrix.array[i * 16 + 12], mesh.instanceMatrix.array[i * 16 + 14]]);
      expect(positions).toEqual(expected.map(f => [Math.fround(f.x), Math.fround(f.z)]));
      expect(Array.from(mesh.geometry.getAttribute('aPack').array.slice(0, mesh.count * 2))).toEqual(expected.flatMap(f => [Math.fround(f.tone), Math.fround(f.bare)]));
      selected += expected.length;
      triangles += expected.length * mesh.geometry.index!.count / 3;
      draws += Number(expected.length > 0);
    }
  }
  expect(batch).toBe(meshes.length);
  expect(pack.cullWork.selected).toBe(selected);
  expect(pack.cullWork.linearSpheres).toBe(pieces.length);
  expect(pack.cullWork.spheres).toBeLessThanOrEqual(pieces.length);
  return { draws, triangles };
}

function release(pack: PackIce) {
  const meshes = pack.group.children as InstancedMesh[];
  const materials = new Set(meshes.flatMap(m => Array.isArray(m.material) ? m.material : [m.material]));
  for (const m of meshes) m.geometry.dispose();
  for (const m of materials) m.dispose();
  pack.dispose();
}

test('live pack hierarchy rejects offscreen clusters without changing ordered LOD prefixes', () => {
  const pieces: PackFloe[] = Array.from({ length: 256 }, (_, i) => ({
    shape: 0, x: i % 4 === 0 ? 0 : (i % 2 ? -1 : 1) * (150 + i),
    z: -30 - i % 8, radius: 2, height: 0.15, yaw: 0.2, stretch: 0.85,
    tilt: 0.01, tiltTowards: 1, tone: i / 256, bare: i / 256,
  }));
  const pack = new PackIce(pieces), camera = new PerspectiveCamera(60, 1, 0.1, 200);
  const meshes = pack.group.children as InstancedMesh[];
  try {
    pack.look(camera);
    checkLinear(pack, pieces, camera);
    expect(pack.cullWork.boxes + pack.cullWork.spheres).toBeLessThan(pieces.length);
    const original = meshes.map(m => Array.from(m.instanceMatrix.array.slice(0, m.count * 16)));
    const versions = meshes.map(m => m.instanceMatrix.version);
    pack.look(camera);
    expect(meshes.map(m => m.instanceMatrix.version)).toEqual(versions);
    camera.rotation.y = Math.PI;
    pack.look(camera);
    checkLinear(pack, pieces, camera);
    expect(pack.cullWork.selected).toBe(0);
    camera.rotation.y = 0;
    pack.look(camera);
    checkLinear(pack, pieces, camera);
    expect(meshes.map(m => Array.from(m.instanceMatrix.array.slice(0, m.count * 16)))).toEqual(original);
  } finally { release(pack); }
});

test('course follow-camera samples preserve pack selection across quality prefixes and clip conventions', { timeout: 60_000 }, () => {
  const course = generateCourse(DEFAULT_SEED), plan = decorate(course), pieces = placePack(course, plan.nearBergs);
  const reports = [];
  for (const fraction of [0.35, 0.6, 1]) {
    const prefix = pieces.slice(0, Math.round(pieces.length * fraction)), pack = new PackIce(prefix);
    const adapter = new SceneryCullCamera();
    const totals = { fraction, views: 0, linearSpheres: 0, indexedSpheres: 0, indexedBoxes: 0, draws: 0, triangles: 0 };
    try {
      for (let i = 0; i < course.floes.length; i += 5) {
        const floe = course.floes[i]!, adjacent = course.floes[i + 1] ?? course.floes[i - 1] ?? floe;
        const at = floePose(floe, i * 5), next = floePose(adjacent, i * 5);
        const heading = headingOf(next.x - at.x, next.z - at.z);
        for (const offset of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const follow = new FollowCamera();
          follow.resize(640, 360);
          follow.update({ x: at.x, y: floeTop(floe), z: at.z }, heading + offset, Math.PI / 4, 0, { mode: 'ice' });
          const camera = follow.view;
          camera.coordinateSystem = WebGLCoordinateSystem;
          camera.updateProjectionMatrix();
          pack.look(camera);
          const counts = checkLinear(pack, prefix, camera);
          totals.views++;
          totals.linearSpheres += pack.cullWork.linearSpheres;
          totals.indexedSpheres += pack.cullWork.spheres;
          totals.indexedBoxes += pack.cullWork.boxes;
          totals.draws += counts.draws; totals.triangles += counts.triangles;
          const before = (pack.group.children as InstancedMesh[]).map(m => ({
            matrices: Array.from(m.instanceMatrix.array.slice(0, m.count * 16)),
            looks: Array.from(m.geometry.getAttribute('aPack').array.slice(0, m.count * 2)),
          }));
          camera.coordinateSystem = WebGPUCoordinateSystem;
          camera.updateProjectionMatrix();
          pack.look(adapter.view(camera));
          expect((pack.group.children as InstancedMesh[]).map(m => ({
            matrices: Array.from(m.instanceMatrix.array.slice(0, m.count * 16)),
            looks: Array.from(m.geometry.getAttribute('aPack').array.slice(0, m.count * 2)),
          }))).toEqual(before);
        }
      }
      expect(totals.indexedSpheres).toBeLessThanOrEqual(totals.linearSpheres);
      reports.push(totals);
    } finally { release(pack); }
  }
  // Candidate submissions and geometric queries, not measured GPU work.
  console.log('WG-06 pack hierarchy calibration', JSON.stringify(reports));
  expect(placePack(course, plan.nearBergs)).toEqual(pieces);
});
