import { BufferAttribute, BufferGeometry, Mesh, PerspectiveCamera, PlaneGeometry, SphereGeometry, type WebGLRenderer } from 'three';
import { beforeAll, describe, expect, test } from 'vitest';
import { addLevels } from '../src/assets/simplify';
import { chooseLevel, Detail, hiddenByWater, hideFish, SUBMERGED, type Level } from '../src/rendering/lod';

const triangles = (g: BufferGeometry) => g.index!.count / 3;

describe('choosing a level', () => {
  const errors = [0, 0.01, 0.04, 0.4];
  test('nearby models are drawn in full and distant ones simply', () => {
    expect(chooseLevel(errors, 1000, 1.5, 0)).toBe(0);
    expect(chooseLevel(errors, 100, 1.5, 0)).toBe(1);
    expect(chooseLevel(errors, 25, 1.5, 0)).toBe(2);
    expect(chooseLevel(errors, 1, 1.5, 0)).toBe(3);
  });
  test('the error stays within the tolerance from every starting level', () => {
    for (let scale = 1; scale < 2000; scale *= 1.1) for (let from = 0; from < 4; from++)
      expect(errors[chooseLevel(errors, scale, 1.5, from)]! * scale).toBeLessThanOrEqual(1.5);
  });
  test('a small move back and forth across a switch does not flicker', () => {
    let level = 0, switches = 0;
    for (let i = 0; i < 40; i++) {
      const next = chooseLevel(errors, 150 + (i % 2 ? 8 : -8), 1.5, level);
      if (next !== level) switches++;
      level = next;
    }
    expect(switches).toBeLessThanOrEqual(1);
  });
});

test('only fish that are both deep and far away are left out', () => {
  expect(hiddenByWater(-1, 60)).toBe(true);
  // One in reach of the bear, one that leaps far away, and one that breaks the surface there.
  expect(hiddenByWater(-1, 12)).toBe(false);
  expect(hiddenByWater(1.2, 60)).toBe(false);
  expect(hiddenByWater(SUBMERGED, 60)).toBe(false);
});

test('fish under water are left out where the camera does not look; others may still cast a shadow', () => {
  const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 1200), at = (x: number, y: number, z: number) => { const fish = new Mesh(); fish.position.set(x, y, z); return fish; };
  camera.position.set(0, 3, 0);
  camera.lookAt(0, 0, 10);
  const ahead = at(0, -1, 10), behind = at(0, -1, -10), leaping = at(0, 1.2, -10), distant = at(0, -1, 60), rim = at(-9.5, -1, 8);
  hideFish([ahead, behind, leaping, distant, rim], camera);
  expect([ahead, behind, leaping, distant, rim].map((f) => f.visible)).toEqual([true, false, true, false, true]);
});

describe('models with levels', () => {
  let bumpy: Mesh, levels: Level[];
  beforeAll(async () => {
    const geometry = new PlaneGeometry(4, 4, 60, 60).rotateX(-Math.PI / 2), { position } = geometry.attributes;
    for (let i = 0; i < position!.count; i++) position!.setY(i, 0.05 * Math.sin(position!.getX(i) * 2) * Math.cos(position!.getZ(i) * 3));
    geometry.computeVertexNormals();
    bumpy = new Mesh(geometry);
    await addLevels(bumpy);
    levels = geometry.userData.levels;
  });

  test('each level is simpler, shares the vertices and reports a growing error', () => {
    expect(levels.length).toBeGreaterThan(2);
    expect(levels[0]).toEqual({ geometry: bumpy.geometry, error: 0 });
    for (let i = 1; i < levels.length; i++) {
      const { geometry, error } = levels[i]!;
      expect(triangles(geometry)).toBeLessThan(triangles(levels[i - 1]!.geometry));
      expect(geometry.attributes.position).toBe(bumpy.geometry.attributes.position);
      expect(error).toBeGreaterThanOrEqual(levels[i - 1]!.error);
      expect(Math.max(...geometry.index!.array)).toBeLessThan(geometry.attributes.position!.count);
    }
  });

  test('small parts and shapes without an index are left alone', async () => {
    const small = new Mesh(new SphereGeometry(1, 6, 5)), loose = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)));
    await addLevels(small);
    await addLevels(loose);
    expect(small.geometry.userData.levels ?? loose.geometry.userData.levels).toBeUndefined();
  });

  const camera = (distance: number) => { const c = new PerspectiveCamera(58, 1); c.position.set(0, 0, distance); return c; };
  const setUp = () => {
    const seen: { geometry: BufferGeometry; castShadow: boolean }[] = [], mesh = new Mesh(bumpy.geometry), plain = new Mesh(new SphereGeometry(1, 6, 5));
    mesh.castShadow = plain.castShadow = true;
    const shadowMap = { render: () => { seen.push({ geometry: mesh.geometry, castShadow: mesh.castShadow }); } };
    const detail = new Detail({ shadowMap } as unknown as WebGLRenderer, [{ model: mesh, radius: 1, tolerance: 1.5 }, { model: plain, radius: 1, tolerance: 1.5 }]);
    return { detail, mesh, plain, seen, shadowMap, original: bumpy.geometry };
  };

  test('a fish under water is drawn more simply than the same fish in the air', () => {
    const mesh = new Mesh(bumpy.geometry), detail = new Detail({ shadowMap: { render() {} } } as unknown as WebGLRenderer, [{ model: mesh, radius: 0, tolerance: 1.5, dives: true }]);
    const drawn = (y: number, distance: number) => { mesh.position.y = y; detail.use('main', camera(distance), -1); return triangles(mesh.geometry); };
    const distances = Array.from({ length: 40 }, (_, i) => 0.6 * 1.15 ** i), air = distances.map((d) => drawn(0, d)), water = distances.map((d) => drawn(SUBMERGED - 0.1, d));
    water.forEach((n, i) => expect(n).toBeLessThanOrEqual(air[i]!));
    expect(water.some((n, i) => n < air[i]!)).toBe(true);
  });

  test('distance simplifies the view; the ice under the bear stays complete; temporary shapes never change', () => {
    const { detail, mesh, plain, original } = setUp(), shape = plain.geometry;
    detail.use('main', camera(400), -1);
    expect(triangles(mesh.geometry)).toBeLessThan(triangles(original) / 4);
    detail.use('main', camera(400), 0);
    expect(mesh.geometry).toBe(original);
    detail.use('main', camera(1.2), -1);
    expect(mesh.geometry).toBe(original);
    expect(plain.geometry).toBe(shape);
  });

  test('a model drawn larger keeps its detail for longer', () => {
    const { detail, mesh } = setUp();
    detail.use('main', camera(8), -1);
    const normal = triangles(mesh.geometry);
    mesh.scale.setScalar(5);
    detail.use('main', camera(8), -1);
    expect(triangles(mesh.geometry)).toBeGreaterThan(normal);
  });

  test('mirroring and stretching an iceberg cannot reduce its required detail', () => {
    const { detail, mesh, original } = setUp();
    for (const view of ['main', 'mirror'] as const) {
      const cam = camera(8);
      const draw = (x: number, y: number, z: number) => {
        // Reset hysteresis so every scale starts from the same level.
        mesh.scale.set(x, y, z);
        detail.use(view, camera(0.1), -1);
        detail.use(view, cam, -1);
        return mesh.geometry;
      };
      const uniform = draw(5, 5, 5);
      expect(draw(-5, 5, 5)).toBe(uniform);
      expect(draw(1, 5, 1)).toBe(uniform);
      expect(draw(1, 1, -5)).toBe(uniform);
      expect(triangles(uniform)).toBeGreaterThanOrEqual(triangles(draw(1, 1, 1)));
      detail.use('main', camera(400), 0);
      expect(mesh.geometry).toBe(original);
    }
  });

  test('shadows use their own level, only of what is above water, and the view gets its own back', () => {
    const { detail, mesh, seen, shadowMap, original } = setUp();
    detail.use('main', camera(1.2), -1);
    shadowMap.render();
    expect(triangles(seen[0]!.geometry)).toBeLessThan(triangles(original));
    expect(seen[0]!.castShadow).toBe(true);
    mesh.position.y = SUBMERGED - 0.1;
    shadowMap.render();
    expect(seen[1]!.castShadow).toBe(false);
    expect(mesh).toMatchObject({ geometry: original, castShadow: true });
  });

  test('leaving releases every level', () => {
    const { detail, seen, shadowMap } = setUp(), released = new Set<BufferGeometry>();
    for (const { geometry } of levels) geometry.addEventListener('dispose', () => released.add(geometry));
    detail.dispose();
    expect(released.size).toBe(levels.length);
    shadowMap.render();
    expect(seen).toHaveLength(1);
  });
});


describe('native reflection geometry viewpoint', () => {
  function fixture(renderer: WebGLRenderer | null = null) {
    const original = new PlaneGeometry(1, 1, 4, 4), simple = new PlaneGeometry(1, 1);
    original.userData.levels = [{ geometry: original, error: 0 }, { geometry: simple, error: 0.04 }] satisfies Level[];
    const mesh = new Mesh(original);
    const detail = new Detail(renderer, [{ model: mesh, radius: 0.75, tolerance: 1.5 }]);
    const camera = new PerspectiveCamera(58, 1);
    camera.position.set(0, 10, 0);
    mesh.position.set(0, 8, 2);
    return { original, simple, mesh, detail, camera };
  }

  test('an elevated object can be simpler in the mirror while main geometry remains unchanged', () => {
    const s = fixture();
    s.detail.use('main', s.camera, -1);
    expect(s.mesh.geometry).toBe(s.original);
    s.detail.use('mirror', s.camera, -1);
    expect(s.mesh.geometry).toBe(s.simple);
    expect(triangles(s.simple)).toBeLessThan(triangles(s.original));
    s.detail.use('main', s.camera, -1);
    expect(s.mesh.geometry).toBe(s.original);
    s.detail.dispose();
  });

  test('mirror LOD recovers detail as a reflected object becomes closer', () => {
    const s = fixture();
    s.detail.use('mirror', s.camera, -1);
    expect(s.mesh.geometry).toBe(s.simple);
    s.camera.position.y = 1;
    s.mesh.position.set(0, 0, 2);
    s.detail.use('mirror', s.camera, -1);
    expect(s.mesh.geometry).toBe(s.original);
    s.detail.dispose();
  });

  test('a subject at the water plane keeps the same mirror level as before', () => {
    const native = fixture(), legacy = fixture({ shadowMap: { render() {} } } as unknown as WebGLRenderer);
    for (const z of [2, 8, 20, 40, 100, 8, 2]) {
      for (const s of [native, legacy]) {
        s.mesh.position.set(0, 0, z);
        s.detail.use('mirror', s.camera, -1);
      }
      expect(triangles(native.mesh.geometry)).toBe(triangles(legacy.mesh.geometry));
    }
    native.detail.dispose();
    legacy.detail.dispose();
  });

  test('legacy mirror selection retains its established main-eye distance', () => {
    const s = fixture({ shadowMap: { render() {} } } as unknown as WebGLRenderer);
    s.detail.use('mirror', s.camera, -1);
    expect(s.mesh.geometry).toBe(s.original);
    s.detail.dispose();
  });
});
