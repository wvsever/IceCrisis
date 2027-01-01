// The small form of a package: same scene, same triangles and names, smaller files, and nothing in it that was not listed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { inspectGlb } from '../src/glb.js';
import { loadScenePackage, openScenePackageIndex } from '../src/loader.js';
import { compactGlb, gridExponent } from '../tools/compact-glb.mjs';
import { encodePng } from '../tools/png.mjs';
import { packageWriter, writeFixture } from './fixture.mjs';

const RUNTIME = fileURLToPath(new URL('..', import.meta.url)), origin = 'http://af.test';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const node = (...a) => spawnSync(process.execPath, a, { cwd: RUNTIME, encoding: 'utf8' });
let folder, original, small, manifest;
const load = (dir, replace = {}, opener = loadScenePackage) => opener('/package/', { origin, fetch: async url => {
  const path = new URL(url).pathname.replace('/package/', '');
  try { return new Response(replace[path] ?? await readFile(join(dir, path))); } catch { return new Response(null, { status: 404 }); }
} });
const refused = (promise, code) => assert.rejects(promise, e => { assert.equal(e.code, code, e.message); return true; });
const altered = change => { const m = structuredClone(manifest); change(m); return { 'af-package.json': JSON.stringify(m) }; };
const entryOf = (m, path) => m.delivery.files.find(f => f.path === path);
const revisionOf = (pkg, assetId) => pkg.assets.get(assetId).revision;
const parse = async bytes => { const found = new Map(); (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '')).scene.traverse(o => { if (o.isMesh) found.set(o.userData.name ?? o.name, o); }); return found; };

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'af-small-')); original = join(folder, 'original'); small = join(folder, 'small');
  await writeFixture(original, { cells: 16, textureSize: 64 });
  const run = node('tools/optimize.mjs', '--package', original, '--out', small, '--report', join(folder, 'report.json'));
  assert.equal(run.status, 0, run.stderr);
  manifest = JSON.parse(await readFile(join(small, 'af-package.json'), 'utf8'));
});
after(() => rm(folder, { recursive: true, force: true }));

test('keeps the scene and its identity, and says what was delivered', async () => {
  const [a, b] = [await load(original), await load(small)];
  assert.deepEqual(b.scene, a.scene);
  assert.equal(manifest.packageVersion, 2);
  assert.equal(b.receipt.sourceManifestSha256, sha(await readFile(join(original, 'af-package.json'))));
  for (const [assetId, { files }] of b.assets) for (const f of files.values()) {
    const source = a.assets.get(assetId).files.get(f.path);
    assert.equal(f.sha256, source.sha256);
    if (f.delivered) assert.equal(f.delivered.sha256, sha(await readFile(join(small, assetId, revisionOf(b, assetId), f.delivered.path))));
    else assert.deepEqual(f.bytes, source.bytes);
  }
  const weigh = pkg => pkg.receipt.assets.flatMap(x => x.files).filter(f => f.path.endsWith('.glb')).reduce((n, f) => n + (f.delivered?.bytes ?? f.bytes), 0);
  assert.ok(weigh(b) < weigh(a) / 2.5, `${weigh(b)} of ${weigh(a)}`);
});

test('same names, materials, masks and triangles; places and normals within what the list says', async () => {
  const [a, b] = [await load(original), await load(small)], path = 'terrain.glb', entry = entryOf(manifest, path);
  const [was, is] = await Promise.all([a, b].map(p => parse(p.assets.get('AF-TERRAIN-001').files.get(path).bytes)));
  assert.deepEqual([...is.keys()], [...was.keys()]);
  assert.ok(entry.positionErrorMetres <= 0.0035 && entry.normalErrorDegrees < 0.07 && entry.triangles > 0);
  const corners = mesh => { // one line per triangle corner, rounded to the grid, in an order that does not depend on the file
    const { position, _afmask } = mesh.geometry.attributes, index = mesh.geometry.index, out = [];
    for (let i = 0; i < index.count; i++) { const v = index.getX(i); out.push([0, 1, 2].map(c => Math.round(position.getComponent(v, c) * 256)).concat([0, 1, 2, 3].map(c => Math.round(_afmask.getComponent(v, c) * 255))).join()); }
    return out.sort();
  };
  for (const [name, mesh] of was) { assert.equal(is.get(name).material.name, mesh.material.name); assert.deepEqual(corners(is.get(name)), corners(mesh)); }
});

test('leaves out texture coordinates only where no material reads them', async () => {
  const glb = (await load(original)).assets.get('AF-TERRAIN-001').files.get('terrain.glb').bytes, { bytes, report } = await compactGlb(glb, -8);
  assert.deepEqual(report.attributesLeftOut, ['TEXCOORD_0']);
  for (const mesh of (await parse(bytes)).values()) assert.ok(!mesh.geometry.attributes.uv && mesh.geometry.attributes.normal);
  // The same mesh with a tint, as structures have, keeps them.
  const n = Buffer.from(glb).readUInt32LE(12), json = JSON.parse(Buffer.from(glb).subarray(20, 20 + n)), rest = Buffer.from(glb).subarray(20 + n);
  for (const { primitives } of json.meshes) for (const p of primitives) p.attributes._AFTINT = p.attributes._AFMASK;
  const text = Buffer.from(JSON.stringify(json)), head = Buffer.concat([Buffer.from(glb).subarray(0, 20), text, Buffer.alloc(-text.length & 3, 32)]), tinted = Buffer.concat([head, rest]);
  tinted.writeUInt32LE(tinted.length, 8); tinted.writeUInt32LE(head.length - 20, 12);
  const kept = await compactGlb(tinted, -8);
  assert.deepEqual(kept.report.attributesLeftOut, []);
  for (const mesh of (await parse(kept.bytes)).values()) assert.ok(mesh.geometry.attributes.uv);
});

test('the report gives sizes and the largest errors', async () => {
  const report = JSON.parse(await readFile(join(folder, 'report.json'), 'utf8')), worst = key => Math.max(...manifest.delivery.files.map(f => f[key] ?? 0));
  assert.deepEqual(report.scene, manifest.scene);
  assert.equal(report.manifestSha256, sha(await readFile(join(small, 'af-package.json'))));
  assert.ok(report.bytes.small < report.bytes.original);
  for (const key of ['positionErrorMetres', 'normalErrorDegrees']) assert.equal(report.largest[key], worst(key));
  assert.equal(report.load, undefined);
});

test('a border shared by two tiles stays closed', async () => {
  const meshes = await parse((await load(small)).assets.get('AF-TERRAIN-001').files.get('terrain.glb').bytes);
  const border = (name, x) => { const p = meshes.get(name).geometry.attributes.position, out = []; for (let i = 0; i < p.count; i++) if (p.getX(i) === x) out.push(`${p.getY(i)},${p.getZ(i)}`); return new Set(out); };
  const left = border('AF-TERRAIN-001/tile_0_0/lod0', -3000), right = border('AF-TERRAIN-001/tile_1_0/lod0', -3000);
  assert.ok(left.size > 10); assert.deepEqual([...left].sort(), [...right].sort());
});

test('the same input gives the same bytes', async () => {
  const bytes = (await load(original)).assets.get('AF-SEAICE-001').files.get('seaice.glb').bytes, grid = gridExponent([bytes]);
  assert.equal(grid, -12); // objects, not land
  assert.deepEqual((await compactGlb(bytes, grid)).bytes, (await compactGlb(bytes, grid)).bytes);
});

test('refuses delivered files with other bytes, another size or none', async () => {
  const entry = entryOf(manifest, 'terrain.glb'), pkg = await load(small), path = `AF-TERRAIN-001/${revisionOf(pkg, 'AF-TERRAIN-001')}/${entry.file}`, bytes = await readFile(join(small, path));
  const flipped = Buffer.from(bytes); flipped[flipped.length - 1] ^= 1;
  await refused(load(small, { [path]: flipped }), 'hash-mismatch');
  await refused(load(small, { [path]: bytes.subarray(0, -1) }), 'size-mismatch');
  await refused(load(small, altered(m => { entryOf(m, 'terrain.glb').file = 'absent.glbz'; })), 'missing-file');
  // Listed correctly but longer or shorter once unpacked.
  for (const by of [-4, 4]) await refused(load(small, altered(m => { entryOf(m, 'terrain.glb').unpackedBytes += by; })), 'invalid-delivery');
});

test('refuses entries that the original does not declare, and a list from another scene', async () => {
  const open = change => load(small, altered(change), openScenePackageIndex);
  await refused(open(m => { entryOf(m, 'terrain.glb').path = 'other.glb'; }), 'invalid-delivery');
  await refused(open(m => { entryOf(m, 'terrain.glb').assetId = 'AF-OTHER-001'; }), 'invalid-delivery');
  await refused(open(m => { entryOf(m, 'terrain.glb').sourceSha256 = '0'.repeat(64); }), 'invalid-delivery');
  await refused(open(m => { m.delivery.files.push(entryOf(m, 'terrain.glb')); }), 'invalid-delivery');
  await refused(open(m => { m.delivery.omitted.push({ assetId: 'AF-TERRAIN-001', path: 'other.png', sourceSha256: '0'.repeat(64) }); }), 'invalid-delivery');
  await refused(open(m => { entryOf(m, 'terrain.glb').mediaType = 'text/html'; }), 'invalid-delivery');
  await refused(open(m => { entryOf(m, 'terrain.glb').file = '../terrain.glbz'; }), 'unsafe-path');
  await refused(open(m => { m.delivery.source.scene.revision = `r-${'0'.repeat(32)}`; }), 'invalid-delivery');
  await refused(open(m => { m.packageVersion = 1; }), 'unknown-version');
  await refused(open(m => { delete m.delivery; }), 'unknown-version');
  await refused(open(m => { m.buildKind = 'release'; }), 'build-kind-refused');
});

test('only the two named extensions, only in a delivered GLB', async () => {
  const entry = entryOf(manifest, 'glacier.glb'), pkg = await load(small), dir = `AF-GLACIER-001/${revisionOf(pkg, 'AF-GLACIER-001')}`;
  const bytes = gunzipSync(await readFile(join(small, dir, entry.file)));
  const change = edit => { const n = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + n)); edit(json);
    const text = Buffer.from(JSON.stringify(json)), pad = Buffer.alloc(-text.length & 3, 32), rest = bytes.subarray(20 + n), head = Buffer.from(bytes.subarray(0, 20));
    head.writeUInt32LE(20 + text.length + pad.length + rest.length, 8); head.writeUInt32LE(text.length + pad.length, 12); return Buffer.concat([head, text, pad, rest]); };
  const gate = b => () => inspectGlb(b, 'GLB', { delivered: true });
  gate(bytes)();
  assert.throws(() => inspectGlb(bytes), /extensions/);
  for (const list of ['extensionsUsed', 'extensionsRequired']) assert.throws(gate(change(j => { j[list].push('KHR_draco_mesh_compression'); })), /extensions/);
  assert.throws(gate(change(j => { j.extensionsRequired = []; })), /extensions/);
  assert.throws(gate(change(j => { j.bufferViews[0].extensions.KHR_meshopt_compression.byteLength = 1e9; })), /compressed view/);
  assert.throws(gate(change(j => { j.bufferViews[0].buffer = 0; })), /compressed view/);
  assert.throws(gate(change(j => { j.buffers[1].uri = 'x.bin'; })), /URI/);
  // The whole way: correctly hashed, still refused.
  const bad = gzipSync(change(j => { j.extensionsUsed.push('EXT_other'); }));
  await refused(load(small, { [`${dir}/${entry.file}`]: bad, ...altered(m => { Object.assign(entryOf(m, 'glacier.glb'), { bytes: bad.length, sha256: sha(bad), unpackedBytes: gunzipSync(bad).length }); }) }), 'invalid-glb');
});

test('leaves out what the runtime does not read and keeps the pixels of the rest', async t => {
  const sharp = (await import('sharp')).default, dir = join(folder, 'pictures'), out = join(folder, 'pictures-small');
  const size = 64, pixels = Uint8Array.from({ length: size * size * 3 }, (_, i) => (i * 7 + (i >> 5)) & 255), png = encodePng(size, size, 3, pixels);
  const { writeAsset, writeScene } = packageWriter(dir), names = ['af-rock', 'af-snow', 'af-sea-ice', 'af-glacial-ice'];
  const table = { materials: names.map(name => ({ name, tileMetres: 2, maps: { baseColor: 'a.png', normal: 'a.png', orm: 'a.png', height: { path: 'height.png' } } })) };
  const ref = { ...await writeAsset('AF-MATERIAL-001', new Map([['a.png', png], ['height.png', png], ['materials.json', Buffer.from(JSON.stringify(table))]]), null, 'Pictures'), role: 'materials' };
  await writeScene({ title: 'Pictures', dependencies: [ref], instances: [], cameras: [], lightingProfiles: [] });
  assert.equal(node('tools/optimize.mjs', '--package', dir, '--out', out).status, 0);
  const pkg = await load(out), asset = pkg.assets.get('AF-MATERIAL-001'), file = asset.files.get('a.png');
  assert.deepEqual(pkg.receipt.assets[0].notLoaded, ['height.png']); assert.ok(!asset.files.has('height.png'));
  assert.equal(file.mediaType, 'image/webp');
  assert.deepEqual(new Uint8Array(await sharp(file.bytes).raw().toBuffer()), pixels);
  t.diagnostic(`${png.length} to ${file.bytes.length} bytes`);
});

test('goes into a game like the original, and is not made small twice', async () => {
  const out = join(folder, 'content'), run = node('tools/game-content.mjs', '--package', small, '--out', out);
  assert.equal(run.status, 0, run.stderr);
  const content = JSON.parse(await readFile(join(out, 'content.json'), 'utf8')), paths = content.files.map(f => f.path);
  for (const f of manifest.delivery.files) assert.ok(paths.some(p => p.startsWith(`package/${f.assetId}/`) && p.endsWith(`/${f.file}`)), f.file);
  assert.equal((await load(join(out, 'package'))).receipt.scene.revision, manifest.scene.revision);
  assert.match(node('tools/optimize.mjs', '--package', small, '--out', join(folder, 'again')).stderr, /already the small form/);
});
