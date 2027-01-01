import { beforeAll, expect, test } from 'vitest';
import { Bone, BoxGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Skeleton, SkinnedMesh, SphereGeometry } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { coarsen } from '../src/view/light-coarse';
import { simplifier } from '../src/view/light-simpler';
import { aroundBones } from '../src/view/light-shade';
import { gathered } from '../src/view/ship-outside-ice';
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
  for (let t = 0; t < 21600; t += 3) seen.add([0, 1, 2].map((c) => index.getX(t + c)).sort((a, b) => a - b).join()); expect(seen.size).toBe(7200);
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
test('the simpler shapes of what stands still leave no gaps between its pieces', async () => {
  const scene = new Scene(), ball = new Mesh(new SphereGeometry(3, 120, 80), new MeshBasicMaterial()); ball.position.set(1, 2, -20); scene.add(ball); const made = new Joints(renderer(), scene); made.update(); await made.ready;
  const joint = joints(scene).find((j) => j.mesh.material === ball.material)!, index = joint.mesh.geometry.index!, p = joint.mesh.geometry.attributes.position!, all = drawn((joint.pick(camera, undefined, true), joint)); let left = all;
  // Pieces to the left and to the right of the middle take different shapes.
  for (const fine of [0.005, 0.012, 0.05]) {
    expect(joint.pick(camera, { metres: (b) => (b.center.x < 1 ? 1 : 2), least: 0, fine, sees: () => true })).toBe(true); let volume = 0; const sides = new Map<string, number>(), spot = (n: number) => [p.getX(n) - 1, p.getY(n) - 2, p.getZ(n) + 20] as const, name = (n: number) => spot(n).map((v) => (Math.round(v * 1e3) + 0) / 1e3).join();
    for (let k = 0; k < joint.size * 4; k += 4) for (let n = joint.list[k]!; n < joint.list[k]! + joint.list[k + 1]!; n += 3) {
      const at = [0, 1, 2].map((c) => index.getX(n + c)), [a, b, c] = at.map(spot) as unknown as [readonly number[], readonly number[], readonly number[]]; volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
      for (let e = 0; e < 3; e++) { const from = name(at[e]!), to = name(at[(e + 1) % 3]!); if (from === to) continue; sides.set(`${from} ${to}`, (sides.get(`${from} ${to}`) ?? 0) + 1); sides.set(`${to} ${from}`, (sides.get(`${to} ${from}`) ?? 0) - 1); }
    }
    expect([...sides.values()].every((n) => n === 0)).toBe(true); expect(volume).toBeGreaterThan(36 * Math.PI * 0.95); expect(volume).toBeLessThan(36 * Math.PI * 1.02); expect(drawn(joint)).toBeLessThan(left); left = drawn(joint);
  }
  expect(left).toBeLessThan(all / 4);
});
test('depth alone and the picture take the same shapes', async () => {
  const scene = new Scene(), shared = new MeshBasicMaterial(), balls = [-4, 0, 4].map((x, n) => { const m = new Mesh(new SphereGeometry(1.5, 160, 90), n === 1 ? new MeshBasicMaterial() : shared); m.position.set(x, 0, -18 - n); scene.add(m); return m; }); const made = new Joints(renderer(), scene); made.update(); await made.ready;
  const all = joints(scene), depth = all.find((j) => j.mesh.name === 'joint for depth')!, picture = all.filter((j) => j !== depth), shapes = (j: Joint) => { const out: string[] = [], index = j.mesh.geometry.index!, p = j.mesh.geometry.attributes.position!; for (let k = 0; k < j.size * 4; k += 4) for (let n = j.list[k]!; n < j.list[k]! + j.list[k + 1]!; n++) out.push([p.getX(index.getX(n)), p.getY(index.getX(n)), p.getZ(index.getX(n))].join()); return out; };
  expect(balls).toHaveLength(3); let look = 0;
  for (const fine of [0.002, 0.006, 0.02]) { const seen = { look: ++look, metres: (b: { center: { x: number; y: number } }) => 1 + Math.abs(b.center.x * 3 + b.center.y) % 2, least: 0, fine }; depth.pick(camera, seen); const first = shapes(depth).sort(); for (const j of picture) j.pick(camera, seen); expect(picture.flatMap(shapes).sort()).toEqual(first); }
});
test('a stretch never runs over what belongs to another thing', async () => {
  const scene = new Scene(), material = new MeshBasicMaterial(), rows = [0, 1, 2].map((n) => { const m = new Mesh(new SphereGeometry(1, 100, 60), material); m.position.set(n * 2.5 - 2.5, 0, -12); scene.add(m); return m; }); const made = new Joints(renderer(), scene); made.update(); await made.ready;
  rows[1]!.visible = false; const joint = joints(scene).find((j) => j.mesh.material === material)!, index = joint.mesh.geometry.index!, p = joint.mesh.geometry.attributes.position!; let odd = 0;
  for (let n = 0; n < 60; n++) {
    // Any mix of pieces in sight and shapes.
    let k = n; const chance = () => (k = (k * 16807 + 11) % 2147483647) / 2147483647; joint.pick(camera, { metres: () => 1 + chance() * 20, least: 0, fine: 0.004, sees: () => chance() > 0.3 });
    for (let c = 0; c < joint.size * 4; c += 4) for (let i = joint.list[c]!; i < joint.list[c]! + joint.list[c + 1]!; i++) if (Math.abs(p.getX(index.getX(i))) < 1.01) odd++;
  }
  expect(odd).toBe(0);
});
test('what is drawn by itself keeps its own shape in depth as well', async () => {
  const scene = new Scene(), fixed = Object.assign(new MeshBasicMaterial(), { fixed: true }), column = new Mesh(new SphereGeometry(1, 100, 60), fixed); column.position.z = -12; scene.add(column); const made = new Joints(renderer(), scene); made.update(); await made.ready;
  expect(inPicture(column)).toBe(false); const depth = joints(scene).find((j) => j.mesh.name === 'joint for depth')!, own = column.geometry.index!.count / 3;
  depth.pick(camera, { metres: () => 50, least: 0, fine: 0.01 }); expect(drawn(depth)).toBe(own);
});
test('copies in groups are left out by group', () => {
  const scene = new Scene(), places = [-10, 30, -10.5, 30.5, -11].map((z) => new Matrix4().setPosition(0, 0, z)), { order, runs } = gathered(places, 4), m = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), order.length);
  expect(new Set(order)).toEqual(new Set(places)); expect(runs).toEqual([3, 2]); order.forEach((q, n) => m.setMatrixAt(n, q)); m.userData.runs = runs; scene.add(m); new Joints(renderer(), scene).update();
  const copies = joints(scene).find((j) => (j.mesh as InstancedMesh).isInstancedMesh)!; copies.pick(camera); expect(copies.list.slice(0, copies.size * 4)).toEqual([0, 36, 0, 3]); copies.pick(camera, undefined, true); expect(copies.list.slice(0, copies.size * 4)).toEqual([0, 36, 0, 5]);
});
test('the ball around a bear follows its bones', () => {
  const root = new Bone(), paw = new Bone(); root.add(paw); paw.position.x = 2; const bear = new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial()); bear.add(root); bear.bind(new Skeleton([root, paw])); bear.position.y = 3; bear.updateMatrixWorld(true);
  const ball = aroundBones(bear, 0.5)()!; expect(ball.center.toArray()).toEqual([1, 3, 0]); expect(ball.radius).toBeCloseTo(1.5);
});
