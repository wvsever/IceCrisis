import { Matrix4, Quaternion, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { brashGeometry, brokenIce, iceVariant, ICE_VARIANTS } from '../src/rendering/brash-ice';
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
