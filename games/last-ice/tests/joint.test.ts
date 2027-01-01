import { beforeAll, expect, test } from 'vitest';
import { BoxGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { coarsen, simplifier } from '../src/view/light-coarse';
import { inDepth, inPicture, Joints, jointOf, type Joint } from '../src/view/light-joint';

const renderer = () => ({ backend: { isWebGPUBackend: true, draw() {} } }) as unknown as WebGPURenderer;
const camera = new PerspectiveCamera(60, 1, 0.1, 100); camera.updateMatrixWorld();
const joints = (scene: Scene) => { const all: Joint[] = []; scene.traverse((o) => { const j = jointOf(o); if (j) all.push(j); }); return all; };
/** Triangles that are drawn next. */
const drawn = (j: Joint) => { let n = 0; for (let k = 0; k < j.size * 4; k += 4) n += j.list[k + 1]! / 3 * j.list[k + 3]!; return n; };

beforeAll(() => simplifier);

test('what stands still is drawn together, without what is out of view or hidden', () => {
  const scene = new Scene(), material = new MeshBasicMaterial(), ahead = [0, 1, 2].map(() => new Mesh(new BoxGeometry(), material)), behind = new Mesh(new CylinderGeometry(), material);
  ahead.forEach((m, n) => m.position.set(n, 0, -10)); behind.position.z = 10; scene.add(...ahead, behind);
  new Joints(renderer(), scene).update(); const [picture, depth] = joints(scene);
  expect(joints(scene)).toHaveLength(2); expect(ahead.every((m) => inPicture(m) && inDepth(m))).toBe(true);
  for (const j of [picture!, depth!]) { expect(j.pick(camera)).toBe(true); expect(drawn(j)).toBe(36); expect(j.size).toBe(1); }
  ahead[1]!.visible = false; picture!.pick(camera); expect(drawn(picture!)).toBe(24); expect(picture!.size).toBe(2);
});
test('what moves after all is drawn by itself, and what moves as one gets one shape for depth', () => {
  const scene = new Scene(), group = new Group(), still = [1, 2].map((n) => { const m = new Mesh(new BoxGeometry(), new MeshBasicMaterial()); m.position.set(n, 0, -10); return m; }), parts = [1, 2].map((n) => { const m = new Mesh(new BoxGeometry(), new MeshBasicMaterial()); m.position.y = n; return m; });
  group.add(...parts); group.position.z = -10; scene.add(...still, group); const all = new Joints(renderer(), scene); all.update();
  group.position.x = 1; scene.updateMatrixWorld(); expect(all.update()).toBe(true);
  const moving = joints(scene).find((j) => j.moves)!; expect(moving.mesh.parent).toBe(group); expect(parts.every((m) => inDepth(m) && !inPicture(m))).toBe(true); expect(moving.pick(camera)).toBe(true); expect(drawn(moving)).toBe(24);
  group.position.x = 2; scene.updateMatrixWorld(); expect(all.update()).toBe(false);
  parts[0]!.position.y = 5; scene.updateMatrixWorld(); all.update(); expect(inDepth(parts[0]!)).toBe(false); moving.pick(camera); expect(drawn(moving)).toBe(12);
});
test('many copies become one list, and every triangle of a large shape is drawn once', () => {
  const scene = new Scene(), shape = new BoxGeometry(), material = new MeshBasicMaterial();
  for (const z of [-10, -12, 30]) { const m = new InstancedMesh(shape, material, 2); m.setMatrixAt(0, new Matrix4().setPosition(0, 0, z)); m.setMatrixAt(1, new Matrix4().setPosition(1, 0, z)); scene.add(m); }
  const floor = new Mesh(new PlaneGeometry(40, 40, 60, 60), new MeshBasicMaterial()); floor.position.set(25, 0, -20); scene.add(floor); new Joints(renderer(), scene).update();
  const copies = joints(scene).find((j) => (j.mesh as InstancedMesh).isInstancedMesh)!; copies.pick(camera); expect(copies.list.slice(0, copies.size * 4)).toEqual([0, 36, 0, 4]);
  const plane = joints(scene).find((j) => j.mesh.material === floor.material)!, index = plane.mesh.geometry.index!, seen = new Set<string>();
  plane.pick(camera, undefined, true); expect(drawn(plane)).toBe(7200); plane.pick(camera); expect(drawn(plane)).toBeLessThan(7200);
  for (let t = 0; t < index.count; t += 3) seen.add([0, 1, 2].map((c) => index.getX(t + c)).sort((a, b) => a - b).join()); expect(seen.size).toBe(7200);
});
test('far copies get a simpler shape that is closed, and tiny ones are left out', () => {
  const ball = new IcosahedronGeometry(1, 12), { geometry, ways } = coarsen(ball), p = geometry.attributes.position!, own = ball.attributes.position!.count; expect(ways.length).toBeGreaterThan(1);
  for (const w of ways) {
    expect(w.count).toBeLessThan(own / 2); let volume = 0; const at = (n: number) => [p.getX(n), p.getY(n), p.getZ(n)] as const;
    for (let n = w.start; n < w.start + w.count; n += 3) { const a = at(n), b = at(n + 1), c = at(n + 2); volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
    expect(volume).toBeGreaterThan(4 / 3 * Math.PI * (1 - 0.09) ** 3); expect(volume).toBeLessThan(4.4);
  }
  const scene = new Scene(), m = new InstancedMesh(ball, new MeshBasicMaterial(), 2); m.setMatrixAt(0, new Matrix4().setPosition(0, 0, -3)); m.setMatrixAt(1, new Matrix4().setPosition(0, 0, -60)); scene.add(m); new Joints(renderer(), scene).update();
  const copies = joints(scene)[0]!, seen = { metres: () => 0, least: 0, fine: 1 }; copies.pick(camera, seen); expect(drawn(copies)).toBe(own / 3 * 2);
  copies.pick(camera, { ...seen, metres: (b) => (b.center.z < -50 ? 0.05 : 0) }); expect(drawn(copies)).toBe((own + ways[1]!.count) / 3);
  expect(copies.pick(camera, { ...seen, metres: () => 2, least: 1 })).toBe(false); expect(copies.pick(camera, { ...seen, metres: () => 2, least: 1 }, true)).toBe(true);
});
