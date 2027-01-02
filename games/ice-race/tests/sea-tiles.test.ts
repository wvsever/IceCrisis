import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3, type InstancedBufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { SeaTiles } from '../src/view/sea-tiles.ts';
import type { Shore } from '../src/view/water.ts';

it('works out the water in the picture, all of it and little else', () => {
  const data = new Uint8Array(64 * 64 * 4).fill(255), shore = { map: { image: { data, width: 64, height: 64 } }, w: 375, h: 295 } as unknown as Shore, tiles = new SeaTiles(new MeshBasicMaterial(), shore, true), { children } = tiles.root as Group, camera = new PerspectiveCamera(58, 16 / 9, 0.3, 1500);
  const list = () => (children as Mesh<InstancedBufferGeometry>[]).flatMap(({ geometry: g }) => Array.from({ length: g.instanceCount }, (_, n) => Array.from(g.attributes.tile!.array.slice(n * 4, n * 4 + 4)))), versions = () => (children as Mesh[]).map((o) => (o.geometry.attributes.tile as unknown as { version: number }).version);
  const all = list(), has = (l: number[][], x: number, z: number) => l.filter(([a, b, w, d]) => x >= a! && x < a! + w! && z >= b! && z < b! + d!).length;
  camera.position.set(10, 2.5, 5); camera.lookAt(80, 0, 40); tiles.aim(20, 10); tiles.look(camera); const seen = list(), was = versions(); expect(seen.length).toBeLessThan(all.length / 2.5); expect(seen.length).toBeGreaterThan(20);
  // Wherever the camera meets the water there is one tile.
  let hits = 0; for (let u = -0.99; u < 1; u += 0.09) for (let v = -0.99; v < 1; v += 0.09) { const way = new Vector3(u, v, 0.5).unproject(camera).sub(camera.position).normalize(), t = -camera.position.y / way.y; if (!(t > 0) || t > 700) continue; const p = camera.position.clone().addScaledVector(way, t); hits++; expect(has(seen, p.x, p.z)).toBe(1); }
  expect(hits).toBeGreaterThan(150); tiles.look(camera); expect(versions()).toEqual(was);
  camera.lookAt(-80, 0, -40); tiles.look(camera); expect(versions()).not.toEqual(was); tiles.aim(200, 10); expect(list()).toHaveLength(all.length);
});
