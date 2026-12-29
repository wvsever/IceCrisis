import { BufferGeometry, Group, Mesh, PerspectiveCamera, type WebGLRenderer } from 'three';
import { expect, test, vi } from 'vitest';
import { chooseLevel, Detail, SUBMERGED, type Level } from '../src/rendering/lod';

function fixture() {
  const full = new BufferGeometry(), medium = new BufferGeometry(), low = new BufferGeometry();
  const levels: Level[] = [
    { geometry: full, error: 0 }, { geometry: medium, error: 0.04 }, { geometry: low, error: 0.4 },
  ];
  full.userData.levels = levels;
  const a = new Mesh(full), b = new Mesh(full), c = new Mesh(full);
  const model = new Group();
  model.add(a, b);
  a.castShadow = true; b.castShadow = false; c.castShadow = true;
  return { full, medium, low, levels, a, b, c, model };
}

test('shared level metadata is read once and passes retain independent hysteresis', () => {
  const { full, levels, a, b, c, model } = fixture();
  const reads = levels.map(level => {
    const value = level.error, read = vi.fn(() => value);
    Object.defineProperty(level, 'error', { get: read });
    return read;
  });
  const plain = new Mesh(new BufferGeometry());
  const plainDistance = vi.spyOn(plain.position, 'distanceTo');
  const camera = new PerspectiveCamera(58, 1);
  const detail = new Detail(null, [
    { model, radius: 1, tolerance: 1.5 },
    { model: c, radius: 1, tolerance: 1.5 },
    { model: plain, radius: 1, tolerance: 1.5 },
  ]);
  reads.forEach(read => expect(read).toHaveBeenCalledTimes(1));
  const errors = [0, 0.04, 0.4];
  const expected = { main: 0, mirror: 0 };
  for (const distance of [2, 20, 200, 80, 10, 300, 3]) {
    camera.position.z = distance;
    for (const view of ['mirror', 'main'] as const) {
      const projected = 1080 / (2 * Math.tan(camera.fov * Math.PI / 360)) / Math.max(0.5, distance - 1);
      expected[view] = chooseLevel(errors, projected, view === 'mirror' ? 4 : 1.5, expected[view]);
      detail.use(view, camera, -1);
      for (const mesh of [a, b, c]) expect(mesh.geometry).toBe(levels[expected[view]]!.geometry);
    }
  }
  detail.use('main', camera, 0);
  expect(a.geometry).toBe(full);
  expect(b.geometry).toBe(full);
  reads.forEach(read => expect(read).toHaveBeenCalledTimes(1));
  expect(plainDistance).not.toHaveBeenCalled();
  detail.dispose();
  plain.geometry.dispose();
});

test('failed shadow pass restores geometry and cast flags before a later render', () => {
  const { full, medium, a, b, c, model } = fixture();
  c.position.y = SUBMERGED - 0.1;
  let fail = true;
  const original = () => {
    expect(a.geometry).toBe(medium);
    expect(b.geometry).toBe(medium);
    expect(c.geometry).toBe(medium);
    expect([a.castShadow, b.castShadow, c.castShadow]).toEqual([true, false, false]);
    if (fail) throw new Error('injected shadow failure');
  };
  const shadowMap = { render: original };
  const detail = new Detail({ shadowMap } as unknown as WebGLRenderer, [
    { model, radius: 1, tolerance: 1.5 },
    { model: c, radius: 1, tolerance: 1.5 },
  ]);
  expect(() => shadowMap.render()).toThrow('injected shadow failure');
  for (const mesh of [a, b, c]) expect(mesh.geometry).toBe(full);
  expect([a.castShadow, b.castShadow, c.castShadow]).toEqual([true, false, true]);
  fail = false;
  shadowMap.render();
  for (const mesh of [a, b, c]) expect(mesh.geometry).toBe(full);
  expect([a.castShadow, b.castShadow, c.castShadow]).toEqual([true, false, true]);
  detail.dispose();
  expect(shadowMap.render).toBe(original);
});

test('shared geometry levels are disposed once per Detail teardown', () => {
  const { levels, model, c } = fixture();
  const listeners = levels.map(({ geometry }) => {
    const listener = vi.fn();
    geometry.addEventListener('dispose', listener);
    return listener;
  });
  const detail = new Detail(null, [
    { model, radius: 1, tolerance: 1.5 },
    { model: c, radius: 1, tolerance: 1.5 },
  ]);
  detail.dispose();
  for (const listener of listeners) expect(listener).toHaveBeenCalledTimes(1);
});
