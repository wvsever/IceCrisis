// The folder for development builds: complete, listed byte for byte, and made from DEV content only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const RUNTIME = fileURLToPath(new URL('..', import.meta.url));
const node = (...a) => spawnSync(process.execPath, a, { cwd: RUNTIME, encoding: 'utf8' });

test('lists every file with its hash, takes the whole adapter along and does not overwrite', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'af-content-')); t.after(() => rm(folder, { recursive: true, force: true }));
  assert.equal(node('tests/fixture.mjs', '--out', join(folder, 'package'), '--cells', '16').status, 0);
  const run = node('tools/game-content.mjs', '--package', join(folder, 'package'), '--out', join(folder, 'out'));
  assert.equal(run.status, 0, run.stderr);
  const content = JSON.parse(await readFile(join(folder, 'out', 'content.json'), 'utf8'));
  assert.equal(content.stage, 'DEV'); assert.match(content.adapter.commit, /^[0-9a-f]{40}$/); assert.ok(content.revisions.length > 2);
  const present = (await readdir(join(folder, 'out'), { recursive: true, withFileTypes: true })).filter(e => e.isFile() && e.name !== 'content.json').map(e => join(e.parentPath, e.name).slice(folder.length + 5)).sort();
  assert.deepEqual(content.files.map(f => f.path).sort(), present);
  for (const f of content.files) assert.equal(createHash('sha256').update(await readFile(join(folder, 'out', f.path))).digest('hex'), f.sha256);
  for (const name of ['land', 'content', 'loader', 'canonical', 'materials', 'structure']) assert.ok(present.includes(`module/${name}.js`), name);
  assert.ok(!present.includes('module/runtime.js') && !present.includes('module/water.js'));
  assert.match(node('tools/game-content.mjs', '--package', join(folder, 'package'), '--out', join(folder, 'out')).stderr, /not empty/);
});

test('refuses a package that is not DEV', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'af-content-')); t.after(() => rm(folder, { recursive: true, force: true }));
  node('tests/fixture.mjs', '--out', join(folder, 'package'), '--cells', '16');
  const at = join(folder, 'package', 'af-package.json'), manifest = JSON.parse(await readFile(at, 'utf8'));
  await writeFile(at, JSON.stringify({ ...manifest, buildKind: 'release' }));
  const run = node('tools/game-content.mjs', '--package', join(folder, 'package'), '--out', join(folder, 'out'));
  assert.equal(run.status, 1); assert.match(run.stderr, /release accepts PRD only/);
});
