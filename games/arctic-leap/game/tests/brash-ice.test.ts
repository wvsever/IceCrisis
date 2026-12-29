import { DynamicDrawUsage, Color, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { brashBounds, brashGeometry, brokenIce, iceVariant, ICE_VARIANTS } from '../src/rendering/brash-ice';
import { SCENERY } from '../src/rendering/scenery';
import { decorate, icePose, iceTop, ICE_TOP } from '../src/world/decoration';
import { generateCourse } from '../src/world/generate';

test('four deterministic fractured silhouettes stay within the original structural envelope', () => {
  const signatures = new Set<string>();
  for (let variant = 0; variant < ICE_VARIANTS; variant++) {
    const geometry = brashGeometry(variant), again = brashGeometry(variant), position = geometry.getAttribute('position');
    const signature = JSON.stringify(Array.from(position.array));
    expect(signature).toBe(JSON.stringify(Array.from(again.getAttribute('position').array)));
    signatures.add(signature);
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(40);
    expect(position.count).toBeLessThanOrEqual(25);
    for (let i = 0; i < position.count; i++) {
      expect(Math.hypot(position.getX(i), position.getZ(i))).toBeLessThanOrEqual(0.5);
      expect(position.getY(i)).toBeLessThanOrEqual(1);
    }
    geometry.dispose(); again.dispose();
  }
  expect(signatures.size).toBe(4);
});

test.each([1, 3, 7])('quality thinning preserves families and conservative culling bounds for seed %i', (seed) => {
  const course = generateCourse(seed), original = JSON.stringify(course), plan = decorate(course);
  for (const quality of Object.values(SCENERY)) {
    const pieces = plan.ice.slice(0, Math.round(plan.ice.length * quality.ice));
    expect(pieces.every(p => iceVariant(p) >= 0 && iceVariant(p) < ICE_VARIANTS)).toBe(true);
    let count = 0;
    for (let variant = 0; variant < ICE_VARIANTS; variant++) {
      const batch = pieces.filter(p => iceVariant(p) === variant);
      if (!batch.length) continue;
      const { mesh } = brokenIce(variant, batch), sphere = mesh.boundingSphere!, vertices = mesh.geometry.getAttribute('position');
      // Counted, because one assertion for each of half a million points takes too long.
      let outside = 0, high = 0;
      count += mesh.count;
      expect(mesh.frustumCulled).toBe(true);
      for (const piece of batch) {
        expect(iceTop(piece)).toBeLessThanOrEqual(ICE_TOP);
        for (let time = 0; time <= 240; time += 12) {
          const pose = icePose(piece, time);
          const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), pose.yaw);
          const lean = new Quaternion().setFromAxisAngle(new Vector3(Math.cos(pose.tiltTowards), 0, Math.sin(pose.tiltTowards)), pose.tilt);
          const matrix = new Matrix4().compose(new Vector3(pose.x, pose.y, pose.z), lean.multiply(turn), new Vector3(piece.size, piece.height, piece.size * 0.8));
          for (let i = 0; i < vertices.count; i++) {
            const point = new Vector3(vertices.getX(i), vertices.getY(i), vertices.getZ(i)).applyMatrix4(matrix);
            if (!sphere.containsPoint(point)) outside++;
            if (!(point.y <= ICE_TOP + 1e-6)) high++;
          }
        }
      }
      expect({ outside, high }).toEqual({ outside: 0, high: 0 });
      // A stale construction-time bound would not enclose all the moving instances.
      expect(sphere.radius).toBeGreaterThan(0);
      mesh.geometry.dispose();
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => m.dispose());
      mesh.dispose();
    }
    expect(count).toBe(pieces.length);
  }
  expect(JSON.stringify(course)).toBe(original);
  expect(decorate(course)).toEqual(plan);
});

test('animated brash batches upload only when game time changes and replay exact matrices', () => {
  const pieces = decorate(generateCourse(3)).ice.filter(p => iceVariant(p) === 0);
  expect(pieces.length).toBeGreaterThan(0);
  const batch = brokenIce(0, pieces), { mesh } = batch;
  expect(mesh.instanceMatrix.usage).toBe(DynamicDrawUsage);
  const version = mesh.instanceMatrix.version;
  batch.update(0);
  expect(mesh.instanceMatrix.version).toBe(version + 1);
  const start = Array.from(mesh.instanceMatrix.array);
  batch.update(0);
  expect(mesh.instanceMatrix.version).toBe(version + 1);
  batch.update(12);
  expect(mesh.instanceMatrix.version).toBe(version + 2);
  expect(Array.from(mesh.instanceMatrix.array)).not.toEqual(start);
  batch.update(0);
  expect(mesh.instanceMatrix.version).toBe(version + 3);
  expect(Array.from(mesh.instanceMatrix.array)).toEqual(start);
  const p = icePose(pieces[0]!, 0), actual = new Matrix4();
  mesh.getMatrixAt(0, actual);
  const expected = new Matrix4().compose(
    new Vector3(p.x, p.y, p.z),
    new Quaternion().setFromAxisAngle(new Vector3(Math.cos(p.tiltTowards), 0, Math.sin(p.tiltTowards)), p.tilt)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.yaw)),
    new Vector3(pieces[0]!.size, pieces[0]!.height, pieces[0]!.size * 0.8),
  );
  expect(actual.elements).toEqual(expected.elements.map(Math.fround));
  mesh.geometry.dispose();
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => m.dispose());
  mesh.dispose();
});

test('brash compaction retains the matching matrices and colours when the paused camera turns', () => {
  const piece = decorate(generateCourse(3)).ice.find(p => iceVariant(p) === 0)!;
  const pieces = [{ ...piece, x: 0, z: -15, tone: 0.1 }, { ...piece, x: 0, z: 15, tone: 0.9 }];
  const batch = brokenIce(0, pieces), { mesh } = batch;
  const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 100);
  const matrix = new Matrix4(), color = new Color();
  batch.update(0);
  const matrices = pieces.map((_, i) => { mesh.getMatrixAt(i, matrix); return matrix.toArray(); });
  const colors = pieces.map((_, i) => { mesh.getColorAt(i, color); return color.toArray(); });
  const verify = (index: number) => {
    expect(mesh.count).toBe(1);
    mesh.getMatrixAt(0, matrix); mesh.getColorAt(0, color);
    expect(matrix.toArray()).toEqual(matrices[index]);
    expect(color.toArray()).toEqual(colors[index]);
  };
  batch.update(0, camera);
  verify(0);
  const version = mesh.instanceMatrix.version;
  batch.update(0, camera);
  expect(mesh.instanceMatrix.version).toBe(version);
  camera.rotation.y = Math.PI;
  batch.update(0, camera);
  verify(1);
  batch.update(0);
  expect(mesh.count).toBe(2);
  expect(mesh.visible).toBe(true);
  mesh.geometry.dispose();
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(m => m.dispose());
  mesh.dispose();
});

test('brash compaction requests only the drawn prefix and avoids uploads while fully culled', () => {
  const piece = decorate(generateCourse(3)).ice.find(p => iceVariant(p) === 0)!;
  const pieces = [{ ...piece, x: 0, z: -15, tone: 0.1 }, { ...piece, x: 0, z: 15, tone: 0.9 }];
  const batch = brokenIce(0, pieces), { mesh } = batch;
  const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 100);
  const matrices = mesh.instanceMatrix, colors = mesh.instanceColor!;
  expect(colors.usage).toBe(DynamicDrawUsage);
  expect(mesh.boundingSphere).toEqual(brashBounds(mesh.geometry, pieces));
  batch.update(0);
  expect(matrices.updateRanges).toEqual([{ start: 0, count: 32 }]);
  batch.update(0, camera);
  expect(mesh.count).toBe(1);
  expect(matrices.updateRanges).toEqual([{ start: 0, count: 16 }]);
  expect(colors.updateRanges).toEqual([{ start: 0, count: 3 }]);
  // Simulate renderer consumption, then turn away from both pieces.
  matrices.clearUpdateRanges(); colors.clearUpdateRanges();
  const versions = [matrices.version, colors.version];
  camera.rotation.y = Math.PI / 2;
  batch.update(1, camera);
  batch.update(2, camera);
  expect(mesh.count).toBe(0);
  expect(mesh.visible).toBe(false);
  expect([matrices.version, colors.version]).toEqual(versions);
  expect(matrices.updateRanges).toEqual([]);
  expect(colors.updateRanges).toEqual([]);
  // Re-expand at the same game time, even without an intervening render.
  batch.update(2);
  expect(mesh.count).toBe(2);
  expect(mesh.visible).toBe(true);
  expect(matrices.updateRanges).toEqual([{ start: 0, count: 32 }]);
  expect(colors.updateRanges).toEqual([{ start: 0, count: 6 }]);
  const fresh = brokenIce(0, pieces);
  fresh.update(2);
  expect(Array.from(matrices.array)).toEqual(Array.from(fresh.mesh.instanceMatrix.array));
  expect(Array.from(colors.array)).toEqual(Array.from(fresh.mesh.instanceColor!.array));
  for (const m of [mesh, fresh.mesh]) {
    m.geometry.dispose();
    (Array.isArray(m.material) ? m.material : [m.material]).forEach(material => material.dispose());
    m.dispose();
  }
});
