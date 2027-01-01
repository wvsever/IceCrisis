import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { descriptorIdentity } from '../src/canonical.js';
import { inspectGlb } from '../src/glb.js';
import { assertRelativePath, loadScenePackage, openScenePackageIndex } from '../src/loader.js';
import { writeFixture } from './fixture.mjs';

const origin = 'http://af.test';
let dir, scene, files;
const requests = [];
/** Serves the fixture from disk; `replace` maps a path to altered bytes. */
const load = (replace = {}, options = {}, opener = loadScenePackage) => opener('/package/', {
  origin, ...options,
  fetch: async url => {
    requests.push(url);
    const path = new URL(url).pathname.replace('/package/', '');
    try { return new Response(replace[path] ?? await readFile(join(dir, path))); } catch { return new Response(null, { status: 404 }); }
  },
});
const refused = (promise, code) => assert.rejects(promise, e => { assert.equal(e.code, code, e.message); return true; });
const read = async path => JSON.parse(await readFile(join(dir, path)));
/** Rewrites a descriptor with a correct identity and returns the replacements and its new reference. */
const reissue = async (path, change) => {
  const d = await read(path); change(d);
  const id = await descriptorIdentity(d); d.revision = id.revision;
  return { path: path.replace(/r-[0-9a-f]{32}/, id.revision), bytes: JSON.stringify(d), ref: { assetId: d.assetId ?? d.sceneId, ...id } };
};
const withScene = async change => {
  const s = await reissue(files.scene, change);
  return { [s.path]: s.bytes, 'af-package.json': JSON.stringify({ packageVersion: 1, buildKind: 'isolated', scene: s.ref }) };
};
const withAsset = async (assetId, change) => {
  const a = await reissue(files[assetId], change);
  return { [a.path]: a.bytes, ...await withScene(s => { for (const x of [...s.dependencies, ...s.instances]) if (x.assetId === assetId) Object.assign(x, a.ref); }) };
};

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'af-loader-'));
  scene = await writeFixture(dir, { cells: 8, textureSize: 8 });
  files = { scene: `${scene.sceneId}/${scene.revision}/descriptor.json` };
  for (const d of scene.dependencies) files[d.assetId] = `${d.assetId}/${d.revision}/descriptor.json`;
});
after(() => rm(dir, { recursive: true, force: true }));

test('loads the complete closure, same origin only, with the hashes of the bytes on disk', async () => {
  requests.length = 0;
  const { receipt } = await load();
  assert.equal(receipt.scene.revision, scene.revision);
  assert.deepEqual(receipt.assets.map(a => a.assetId), scene.dependencies.map(d => d.assetId));
  for (const a of receipt.assets) for (const f of a.files)
    assert.equal(f.sha256, createHash('sha256').update(await readFile(join(dir, a.assetId, a.revision, f.path))).digest('hex'));
  assert.ok(requests.length > 15 && requests.every(u => u.startsWith(`${origin}/package/`)));
});

test('refuses altered, truncated and missing files', async () => {
  const glb = files['AF-TERRAIN-001'].replace('descriptor.json', 'terrain.glb'), bytes = await readFile(join(dir, glb));
  const flipped = Buffer.from(bytes); flipped[flipped.length - 1] ^= 1;
  await refused(load({ [glb]: flipped }), 'hash-mismatch');
  await refused(load({ [glb]: bytes.subarray(0, -4) }), 'size-mismatch');
  await refused(load({ [files['AF-TERRAIN-001']]: JSON.stringify({ ...await read(files['AF-TERRAIN-001']), title: 'changed' }) }), 'hash-mismatch');
  await refused(load({ [files.scene]: JSON.stringify({ ...await read(files.scene), title: 'changed' }) }), 'hash-mismatch');
  await refused(load(await withAsset('AF-TERRAIN-001', d => { d.files[0].path = 'absent.glb'; })), 'missing-file');
});

test('refuses unknown versions, foreign build kinds and every stage but DEV', async () => {
  const manifest = await read('af-package.json');
  await refused(load({ 'af-package.json': JSON.stringify({ ...manifest, packageVersion: 2 }) }), 'unknown-version');
  await refused(load({ 'af-package.json': JSON.stringify({ ...manifest, buildKind: 'release' }) }), 'build-kind-refused');
  await refused(load({}, { buildKind: 'release' }), 'stage-refused');
  await refused(load({}, { expectedSceneRevision: `r-${'0'.repeat(32)}` }), 'revision-mismatch');
  await refused(load(await withScene(s => { s.schemaVersion = 2; })), 'unknown-version');
  // The stage is outside the identity, so only the guard can catch this.
  for (const stage of ['TST', 'PRD']) {
    await refused(load({ [files.scene]: JSON.stringify({ ...await read(files.scene), stage }) }), 'stage-refused');
    await refused(load({ [files['AF-GLACIER-001']]: JSON.stringify({ ...await read(files['AF-GLACIER-001']), stage }) }), 'stage-refused');
  }
});

test('refuses external URLs, unsafe paths, undeclared assets and duplicate keys', async () => {
  for (const base of ['https://example.com/package/', '//example.com/p/', 'data:text/plain,x']) await refused(loadScenePackage(base, { origin, fetch: () => assert.fail('fetched') }), 'external-url');
  for (const path of ['../x', '/x', 'a//b', 'a/./b', 'https://e.com/x', 'a\\b', 'a?b', '%2e%2e/x', '']) assert.throws(() => assertRelativePath(path), { code: 'unsafe-path' });
  await refused(load(await withAsset('AF-TERRAIN-001', d => { d.files[0].path = '../terrain.glb'; })), 'unsafe-path');
  await refused(load(await withScene(s => { s.instances[0].assetId = 'AF-OTHER-001'; })), 'undeclared-dependency');
  await refused(load({ 'af-package.json': '{"packageVersion":1,"packageVersion":1}' }), 'invalid-json');
});

test('GLB gate refuses URIs, extensions and truncation', async () => {
  const bytes = await readFile(join(dir, files['AF-GLACIER-001'].replace('descriptor.json', 'glacier.glb')));
  assert.equal(inspectGlb(bytes).meshes.length, 1);
  assert.throws(() => inspectGlb(bytes.subarray(0, bytes.length - 1)), { code: 'invalid-glb' });
  const wrap = json => { const j = Buffer.from(JSON.stringify(json)); const pad = Buffer.alloc((4 - j.length % 4) % 4, 32), h = Buffer.alloc(20); [0x46546c67, 2, 20 + j.length + pad.length, j.length + pad.length, 0x4e4f534a].forEach((v, i) => h.writeUInt32LE(v, i * 4)); return Buffer.concat([h, j, pad]); };
  const asset = { version: '2.0' };
  assert.throws(() => inspectGlb(wrap({ asset, buffers: [{ uri: 'https://e.com/x.bin' }] })), /URI/);
  assert.throws(() => inspectGlb(wrap({ asset, buffers: [{}], images: [{ uri: 'x.png' }] })), /URI/);
  assert.throws(() => inspectGlb(wrap({ asset, buffers: [{}], extensionsUsed: ['KHR_draco_mesh_compression'] })), /extensions/);
});

test('packaging tool refuses a store that the contracts do not resolve', async () => {
  // Its passing case needs a real registry and source receipts: see Packaging in scenes/tests/test_scenes.py.
  const { spawnSync } = await import('node:child_process');
  const out = join(dir, 'packaged'), tool = new URL('../tools/package.mjs', import.meta.url).pathname;
  const registry = new URL('../../contracts/registry.json', import.meta.url).pathname;
  const args = ['--store', dir, '--scene', scene.sceneId, '--revision', scene.revision, '--out', out];
  const run = extra => spawnSync(process.execPath, [tool, ...args, ...extra], { encoding: 'utf8' });
  assert.match(run([]).stderr, /--registry is required/);
  const refusal = run(['--registry', registry]);
  assert.equal(refusal.status, 1); assert.match(refusal.stderr, /not packaged: error: .*is not a registered revision/);
  await assert.rejects(readFile(join(out, 'af-package.json')));
});

test('deferred index verifies descriptor closure without requesting payloads', async () => {
  requests.length = 0;
  const index = await load({}, {}, openScenePackageIndex);
  assert.equal(index.identity.scene.revision, scene.revision);
  assert.equal(index.receipt, undefined);
  assert.equal(index.assets.size, scene.dependencies.length);
  assert.ok(requests.every(url => /(?:af-package|descriptor)\.json$/.test(url)));
  const asset = index.assets.get('AF-TERRAIN-001'), entry = asset.entries.get('terrain.glb');
  assert.ok(entry && Number.isSafeInteger(entry.bytes));
  const before = requests.length;
  const file = await index.readFile('AF-TERRAIN-001', entry.path);
  assert.equal(requests.length, before + 1);
  assert.equal(file.sha256, entry.sha256);
  assert.equal(file.bytes.byteLength, entry.bytes);
  assert.ok(requests.at(-1).endsWith('/terrain.glb'));
});

test('deferred reads fail closed for altered bytes, unknown files, and cancelled reads', async () => {
  const path = files['AF-TERRAIN-001'].replace('descriptor.json', 'terrain.glb');
  const bytes = await readFile(join(dir, path)), flipped = Buffer.from(bytes);
  flipped[flipped.length - 1] ^= 1;
  const index = await load({ [path]: flipped }, {}, openScenePackageIndex);
  const readTile = () => index.readFile('AF-TERRAIN-001', 'terrain.glb');
  await refused(readTile(), 'hash-mismatch');
  const count = requests.length;
  await refused(index.readFile('AF-TERRAIN-001', '../terrain.glb'), 'undeclared-file');
  await refused(index.readFile('AF-OTHER-001', 'terrain.glb'), 'undeclared-file');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(index.readFile('AF-TERRAIN-001', 'terrain.glb', { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(requests.length, count);
  const publicAsset = index.assets.get('AF-TERRAIN-001');
  publicAsset.entries.set('terrain.glb', { bytes: flipped.length, sha256: createHash('sha256').update(flipped).digest('hex') });
  publicAsset.descriptor.files.find(f => f.path === 'terrain.glb').sha256 = createHash('sha256').update(flipped).digest('hex');
  await refused(readTile(), 'hash-mismatch');
});

test('deferred reads discard a response that arrives after cancellation', async () => {
  const controller = new AbortController();
  const index = await openScenePackageIndex('/package/', { origin, fetch: async (url, options) => {
    const path = new URL(url).pathname.replace('/package/', '');
    if (path.endsWith('/terrain.glb')) {
      assert.equal(options.signal, controller.signal);
      controller.abort();
    }
    return new Response(await readFile(join(dir, path)));
  } });
  await assert.rejects(index.readFile('AF-TERRAIN-001', 'terrain.glb', { signal: controller.signal }), { name: 'AbortError' });
});

test('deferred metadata retains revision, stage and path guards', async () => {
  await refused(load({}, { buildKind: 'release' }, openScenePackageIndex), 'stage-refused');
  await refused(load({}, { expectedSceneRevision: `r-${'0'.repeat(32)}` }, openScenePackageIndex), 'revision-mismatch');
  await refused(load(await withAsset('AF-TERRAIN-001', d => { d.files[0].path = '../terrain.glb'; }), {}, openScenePackageIndex), 'unsafe-path');
});
