import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, SphereGeometry, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { SHADE } from '../../contracts/layers.ts';
import { drawRuns } from '../../gpu/three-internals.ts';
import { crowds } from '../../land/crowd.ts';
import { Scene } from 'three';

it('draws each copy that a camera can see exactly once, with the corners of its own shape', () => {
  const info = { update: vi.fn() }, said: number[][] = [], setup = vi.fn(), backend = { _draw: setup as (...a: unknown[]) => void }, renderer = { backend } as never; drawRuns(renderer);
  const shapes = [new BoxGeometry(1, 1, 1), new SphereGeometry(0.5, 6, 4).toNonIndexed()], material = new MeshBasicMaterial(), scene = new Scene(), places: Vector3[][] = [[], []];
  const meshes = shapes.map((g, k) => { const m = new InstancedMesh(g, material, 300); for (let n = 0; n < 300; n++) { const p = new Vector3(Math.fround(Math.sin(n * 12.9 + k) * 190), 0, Math.fround(Math.cos(n * 7.3 + k * 2) * 150)); places[k]!.push(p); m.setMatrixAt(n, new Matrix4().makeTranslation(p.x, p.y, p.z)); } return m; });
  const [crowd, ...more] = crowds(renderer, meshes, scene); expect(more).toEqual([]); expect(scene.children).toEqual([crowd!.mesh]); expect(meshes.every((m) => m.layers.mask === 1 << SHADE)).toBe(true);
  const draw = () => { said.length = 0; backend._draw({ object: crowd!.mesh }, info, 0, 0, 0, 0, { vertexCount: 1, instanceCount: 600 }, { drawIndexed: (...a: number[]) => { said.push(a); } }); return said; };
  const at = (n: number) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(crowd!.mesh.instanceMatrix.array, n * 16)), key = (p: Vector3) => `${p.x.toFixed(2)} ${p.z.toFixed(2)}`;
  const drawn = (k: number) => draw().filter(([, , start]) => start === (k ? 36 : 0)).flatMap(([, copies, , , from]) => Array.from({ length: copies! }, (_, n) => key(at(from! + n))));
  for (const k of [0, 1]) expect(drawn(k).sort()).toEqual(places[k]!.map(key).sort()); expect(said.every(([corners, , start]) => corners === (start ? shapes[1]!.attributes.position!.count : 36))).toBe(true);
  expect(setup.mock.calls.at(-1)![6]).toEqual({ vertexCount: 1, instanceCount: 0 });
  const camera = new PerspectiveCamera(60, 1.5, 0.3, 800); camera.position.set(20, 3, 10); camera.lookAt(150, 0, 60); crowd!.choose(camera); camera.updateMatrixWorld();
  for (const k of [0, 1]) { const now = new Set(drawn(k)); expect(now.size).toBe(drawn(k).length); expect(now.size).toBeLessThan(200); expect(now.size).toBeGreaterThan(10); for (const p of places[k]!) { const q = p.clone().project(camera); if (q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1) expect(now.has(key(p))).toBe(true); } }
  camera.position.y = 50; camera.lookAt(20, 900, 11); crowd!.choose(camera); expect(crowd!.mesh.visible).toBe(false);
});
it('leaves the meshes as they are where the renderer cannot do that', () => {
  const m = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 2), scene = new Scene(); expect(crowds({} as never, [m], scene)).toEqual([]); expect(scene.children).toEqual([]); expect(m.layers.mask).toBe(1);
  expect(() => drawRuns({ backend: {} } as never)).toThrow(/no WebGPUBackend._draw/);
});
