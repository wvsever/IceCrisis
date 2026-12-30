import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, WebGLRenderTarget } from 'three';
import { expect, test, vi } from 'vitest';
import { drawnIn, initializeTextures, shadersReady, texturesOf } from '../src/rendering/prepare';

const imageTexture = () => new Texture({ width: 1, height: 1 });

test('texture inventory preserves first-use order, scans shared materials once and excludes render targets', () => {
  const a = imageTexture(), b = imageTexture(), empty = new Texture();
  const target = new WebGLRenderTarget(1, 1);
  const material = new MeshStandardMaterial({ map: a, normalMap: a, roughnessMap: empty });
  let scans = 0;
  Object.defineProperty(material, 'testTexture', { enumerable: true, get: () => { scans++; return b; } });
  const other = new MeshStandardMaterial({ map: a, normalMap: target.texture });
  const geometry = new BoxGeometry(), group = new Group();
  group.add(new Mesh(geometry, material), new Mesh(geometry, [material, other]), new Mesh(geometry, other));
  group.children[1]!.visible = false;
  expect([...texturesOf(drawnIn(group))]).toEqual([a, b]);
  expect(scans).toBe(1);
  target.dispose(); geometry.dispose(); material.dispose(); other.dispose();
  a.dispose(); b.dispose(); empty.dispose();
});

test('texture initialization admits bounded groups, deduplicates identity and records CPU call time', async () => {
  const a = imageTexture(), b = imageTexture(), c = imageTexture(), d = imageTexture(), e = imageTexture();
  const calls: string[] = [];
  let clock = 0;
  const renderer = { initTexture: vi.fn((texture: Texture) => {
    calls.push(texture.uuid); clock += 2;
  }) };
  const report = await initializeTextures(renderer, [a, b, a, c, d, e], {
    callsPerTurn: 2, yieldControl: async () => { calls.push('yield'); clock += 100; }, now: () => clock,
  });
  expect(calls).toEqual([a.uuid, b.uuid, 'yield', c.uuid, d.uuid, 'yield', e.uuid]);
  expect(report).toEqual({ distinctTextures: 5, initialized: 5, yields: 2, interrupted: false, initializationCpuMs: 10 });
  // A new renderer must initialize again; no global completion state.
  const next = { initTexture: vi.fn() };
  await initializeTextures(next, [a], { callsPerTurn: 2 });
  expect(next.initTexture).toHaveBeenCalledWith(a);
});

test('preparation stops admitting work after a context or scene becomes stale during yield', async () => {
  const a = imageTexture(), b = imageTexture(), c = imageTexture();
  let current = true;
  const renderer = { initTexture: vi.fn() };
  const report = await initializeTextures(renderer, [a, b, c], {
    callsPerTurn: 1, canContinue: () => current, yieldControl: async () => { current = false; },
  });
  expect(renderer.initTexture.mock.calls).toEqual([[a]]);
  expect(report).toMatchObject({ distinctTextures: 3, initialized: 1, yields: 1, interrupted: true });
});

test('preparation propagates actual errors and rejects invalid bounds', async () => {
  const a = imageTexture(), error = new Error('upload submission failed');
  const renderer = { initTexture: vi.fn(() => { throw error; }) };
  await expect(initializeTextures(renderer, [a], { callsPerTurn: 1 })).rejects.toBe(error);
  await expect(initializeTextures(renderer, [a], { callsPerTurn: 0 })).rejects.toThrow(RangeError);
  expect(renderer.initTexture).toHaveBeenCalledTimes(1);
});

test('shader polling does not access the renderer after scene invalidation', async () => {
  const info = { get programs() { throw Error('stale renderer accessed'); } };
  await expect(shadersReady({ info } as unknown as Parameters<typeof shadersReady>[0], 10, () => false)).resolves.toBeUndefined();
});
