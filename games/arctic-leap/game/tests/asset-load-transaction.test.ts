import { Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture } from 'three';
import { expect, test } from 'vitest';
import { disposeUnpublishedAssets, loadAssetBatch } from '../src/assets/load-transaction';
import { ownAssetLibrary } from '../src/assets/asset-library';
import { SceneResourceCleanup } from '../src/rendering/resource-cleanup';

function fixture() {
  const geometry = new BoxGeometry(), lod = new BoxGeometry(), fur = new BoxGeometry(), texture = new Texture();
  const material = new MeshStandardMaterial({ map: texture, normalMap: texture });
  geometry.userData.levels = [{ geometry, error: 0 }, { geometry: lod, error: 0.1 }];
  geometry.userData.fur = [fur, lod];
  const skeleton = new Skeleton([new Bone()]);
  const roots = [new Group(), new Group()];
  for (const root of roots) {
    const skin = new SkinnedMesh(geometry, material);
    skin.bind(skeleton);
    root.add(skin, new Mesh(geometry, [material, material]));
  }
  const counts = { geometry: 0, lod: 0, fur: 0, texture: 0, material: 0, skeleton: 0 };
  for (const [key, resource] of Object.entries({ geometry, lod, fur, texture, material })) {
    resource.addEventListener('dispose', () => counts[key as keyof typeof counts]++);
  }
  const dispose = skeleton.dispose.bind(skeleton);
  skeleton.dispose = () => { counts.skeleton++; dispose(); };
  return { roots, counts, geometry, material };
}
const once = { geometry: 1, lod: 1, fur: 1, texture: 1, material: 1, skeleton: 1 };
const zero = { geometry: 0, lod: 0, fur: 0, texture: 0, material: 0, skeleton: 0 };

test('failed batch waits for late roots, then releases all shared and detached resources exactly once', async () => {
  const { roots, counts } = fixture();
  let resolve!: () => void;
  const late = new Promise<void>(r => { resolve = r; });
  let prepared = false;
  const error = new Error('derivative failed');
  const promise = loadAssetBatch([
    async retain => { retain(roots[0]!); throw error; },
    async retain => { await late; retain(roots[1]!); },
  ], async () => { prepared = true; });
  const check = expect(promise).rejects.toBe(error);
  await Promise.resolve();
  expect(counts).toEqual(zero);
  resolve();
  await check;
  expect(counts).toEqual(once);
  expect(prepared).toBe(false);
});

test('post-load preparation failure rolls back loaded roots; success transfers ownership', async () => {
  const error = new Error('draft preparation failed'), failed = fixture(), good = fixture();
  await expect(loadAssetBatch([async retain => retain(failed.roots[0]!)], async () => { throw error; })).rejects.toBe(error);
  expect(failed.counts).toEqual(once);
  let prepared = false;
  await loadAssetBatch(good.roots.map(root => async retain => retain(root)), async () => { prepared = true; });
  expect(prepared).toBe(true);
  expect(good.counts).toEqual(zero);
  disposeUnpublishedAssets(good.roots);
  expect(good.counts).toEqual(once);
});

test('rollback continues disposing other resources if one disposal listener throws', () => {
  const { roots, counts, geometry } = fixture();
  geometry.addEventListener('dispose', () => { throw Error('listener failure'); });
  expect(() => disposeUnpublishedAssets(roots)).toThrow('Failed to dispose unpublished asset resources');
  expect(counts).toEqual(once);
});

test('pre-aborted batches do not start loaders or preparation', async () => {
  const controller = new AbortController(), reason = new Error('cancelled before loading');
  controller.abort(reason);
  let started = false, prepared = false;
  await expect(loadAssetBatch([async () => { started = true; }],
    async () => { prepared = true; }, controller.signal)).rejects.toBe(reason);
  expect(started).toBe(false);
  expect(prepared).toBe(false);
});

test('cancellation drains late GLB roots before disposing shared resources', async () => {
  const { roots, counts } = fixture(), controller = new AbortController();
  const reason = new Error('cancelled during loading');
  let finish!: () => void;
  const late = new Promise<void>(resolve => { finish = resolve; });
  let prepared = false;
  const pending = loadAssetBatch([
    async retain => { retain(roots[0]!); },
    async retain => { await late; retain(roots[1]!); },
  ], async () => { prepared = true; }, controller.signal);
  const check = expect(pending).rejects.toBe(reason);
  controller.abort(reason);
  await Promise.resolve();
  expect(counts).toEqual(zero);
  finish();
  await check;
  expect(counts).toEqual(once);
  expect(prepared).toBe(false);
});

test('cancellation during preparation rolls back only after preparation settles', async () => {
  const { roots, counts } = fixture(), controller = new AbortController();
  const reason = new Error('cancelled during preparation');
  let entered!: () => void, finish!: () => void;
  const ready = new Promise<void>(resolve => { entered = resolve; });
  const late = new Promise<void>(resolve => { finish = resolve; });
  const pending = loadAssetBatch(roots.map(root => async retain => retain(root)), async () => {
    entered();
    await late;
  }, controller.signal);
  const check = expect(pending).rejects.toBe(reason);
  await ready;
  controller.abort(reason);
  expect(counts).toEqual(zero);
  finish();
  await check;
  expect(counts).toEqual(once);
});

test('successful batch transfers all source roots including unused alternate scenes', async () => {
  const { roots, counts, geometry, material } = fixture();
  const extra = new BoxGeometry();
  let extraDisposed = 0;
  extra.addEventListener('dispose', () => extraDisposed++);
  roots[1]!.add(new Mesh(extra, material));
  const loaded = await loadAssetBatch(roots.map(root => async retain => retain(root)), async () => {});
  expect([...loaded]).toEqual(roots);
  const library = ownAssetLibrary(loaded, () => new Mesh(geometry, material));
  expect(library.sourceResourceCount).toBe(7);
  expect(library.ownsResource(extra)).toBe(true);
  expect(library.ownsResource(geometry)).toBe(true);
  const a = library.create('arctic-fish') as Mesh;
  const b = library.create('arctic-fish') as Mesh;
  expect(a).not.toBe(b);
  expect(a.geometry).toBe(b.geometry);
  expect(counts).toEqual(zero);
  expect(extraDisposed).toBe(0);
  library.dispose();
  library.dispose();
  expect(counts).toEqual(once);
  expect(extraDisposed).toBe(1);
  expect(library.sourceResourceCount).toBe(0);
  expect(library.ownsResource(extra)).toBe(false);
  expect(() => library.create('arctic-fish')).toThrow('Asset library is disposed');
});

test('terminal release can share a scene ledger without disposing shared objects twice', () => {
  const { roots, counts, geometry } = fixture();
  const library = ownAssetLibrary(roots, () => new Group());
  const cleanup = new SceneResourceCleanup();
  cleanup.release(geometry);
  library.dispose(cleanup.release);
  cleanup.throwIfFailed();
  expect(counts).toEqual(once);
});

test('library disposal is terminal and attempts every resource even on failure', () => {
  const { roots, counts, geometry } = fixture();
  const library = ownAssetLibrary(roots, () => new Group());
  geometry.addEventListener('dispose', () => { throw Error('failed release'); });
  expect(() => library.dispose()).toThrow('Asset library disposal failed');
  expect(counts).toEqual(once);
  expect(library.sourceResourceCount).toBe(0);
  expect(() => library.dispose()).not.toThrow();
  expect(() => library.create('arctic-fish')).toThrow('Asset library is disposed');
  expect(counts).toEqual(once);
});

test('empty source library preserves placeholder factory and terminal guard', () => {
  const library = ownAssetLibrary([], () => new Group());
  expect(library.create('arctic-fish')).toBeInstanceOf(Group);
  expect(library.sourceResourceCount).toBe(0);
  library.dispose();
  expect(() => library.create('arctic-fish')).toThrow('Asset library is disposed');
});
