import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { backdropPlugin, build, parseArguments, readPanorama } from './preview.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fixture(use, change = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'backdrop-')), files = { 'colour.webp': Buffer.from('colour'), 'data.png': Buffer.from('data') };
  try {
    for (const [name, bytes] of Object.entries(files)) await writeFile(join(folder, name), bytes);
    await writeFile(join(folder, 'panorama.json'), JSON.stringify({ schemaVersion: 1, kind: 'panorama', stage: 'DEV', files: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, { sha256: hash(b) }])), ...change }));
    return await use(folder);
  } finally { await rm(folder, { recursive: true, force: true }); }
}

test('review-only content cannot be built inside the repository', () => {
  const inside = fileURLToPath(new URL('../../../games/arctic-leap/game/dist', import.meta.url));
  assert.throws(() => parseArguments(['--panorama', 'p', '--out', inside]), /outside the repository/);
  assert.equal(parseArguments(['--panorama', 'p', '--out', join(tmpdir(), 'x'), '--serve']).serve, true);
  for (const bad of [[], ['--panorama', 'p'], ['--panorama', 'p', '--out', tmpdir(), '--port', '80'], ['--what', 'x']]) assert.throws(() => parseArguments(bad));
});

test('a panorama is used only when its receipt matches', async () => {
  await fixture(async folder => assert.equal((await readPanorama(folder)).files['data.png'].toString(), 'data'));
  await fixture(folder => assert.rejects(readPanorama(folder), /not the file/), { files: {} });
  await fixture(folder => assert.rejects(readPanorama(folder), /DEV panorama/), { stage: 'PRD' });
});

test('a folder with other files is never emptied', () => fixture(folder => assert.rejects(build({ panorama: folder, out: folder }), /not an earlier preview/)));

test('only the import in scenery.ts is replaced, and a build without it fails', async () => {
  const plugin = backdropPlugin({ receipt: {}, files: {} }), scenery = fileURLToPath(new URL('../../../games/arctic-leap/game/src/rendering/scenery.ts', import.meta.url));
  assert.equal(await plugin.resolveId('./panorama', scenery.replace('scenery', 'scene')), undefined);
  assert.throws(() => plugin.generateBundle.call({ error: m => { throw new Error(m); } }), /no longer imports/);
  assert.match(await plugin.resolveId('./panorama', scenery), /backdrop\.js$/);
});

test('the drawn size can be pinned, and a changed game is noticed', async () => {
  const plugin = backdropPlugin({ receipt: {}, files: {} }), file = fileURLToPath(new URL('../../../games/arctic-leap/game/src/rendering/sharpness.ts', import.meta.url));
  assert.match(plugin.transform(await readFile(file, 'utf8'), file).code, /boolean \{ if \(new URLSearchParams\(location\.search\)\.has\('fullsize'\)\) return false;/);
  assert.equal(plugin.transform('x', 'other.ts'), undefined);
  assert.throws(() => plugin.transform.call({ error: m => { throw new Error(m); } }, 'x', file), /has changed/);
});
