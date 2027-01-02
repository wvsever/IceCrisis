// Makes the folder that a development build of a game takes in: the adapter, one verified package and a list of every byte.
// Usage: node tools/game-content.mjs --package PACKAGE --out DIR
// PACKAGE comes from tools/package.mjs, which refuses revoked revisions. The rules are in ../docs/lifecycle.md.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { descriptorIdentity, parseStrictJson } from '../src/canonical.js';
import { assertStage } from '../src/loader.js';

const RUNTIME = fileURLToPath(new URL('..', import.meta.url)), ENTRY = 'land.js';
/** The place a landscape is made as. A game may not name a scene, so it looks for its place in the list. */
const PLACES = { 'AF-LANDSCAPE-002': 'frozen-fjord', 'AF-LANDSCAPE-007': 'atlantic-road', 'AF-LANDSCAPE-008': 'working-harbour' };
const arg = name => { const i = process.argv.indexOf(`--${name}`); if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} is required`); return process.argv[i + 1]; };
const git = (...a) => { const r = spawnSync('git', a, { cwd: RUNTIME, encoding: 'utf8' }); if (r.status !== 0) throw new Error(`git ${a[0]}: ${r.stderr}`); return r.stdout.trim(); };

/** The adapter and every module of this runtime that it needs. */
async function modules(name, found = new Map()) {
  if (found.has(name)) return found;
  const bytes = await readFile(join(RUNTIME, 'src', name)); found.set(name, bytes);
  for (const [, to] of bytes.toString('utf8').matchAll(/from '\.\/([\w-]+\.js)'/g)) await modules(to, found);
  return found;
}

async function main() {
  const from = resolve(arg('package')), out = resolve(arg('out'));
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error(`Output directory is not empty: ${out}`);
  const files = [], revisions = [];
  const put = async (path, bytes) => { const to = join(out, path); await mkdir(dirname(to), { recursive: true }); await writeFile(to, bytes); files.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }); };
  for (const [name, bytes] of await modules(ENTRY)) await put(`module/${name}`, bytes);
  const manifest = parseStrictJson(await readFile(join(from, 'af-package.json'), 'utf8'));
  for (const entry of await readdir(from, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw new Error(`Not a regular file: ${entry.name}`);
    const path = join(entry.parentPath, entry.name).slice(from.length + 1).replaceAll('\\', '/'), bytes = await readFile(join(from, path));
    if (posix.basename(path) === 'descriptor.json') {
      const d = parseStrictJson(bytes.toString('utf8')), assetId = d.sceneId ?? d.assetId;
      assertStage(d, manifest.buildKind, assetId);
      revisions.push({ assetId, revision: d.revision, contentSha256: (await descriptorIdentity(d)).contentSha256 });
    }
    await put(`package/${path}`, bytes);
  }
  const order = key => (a, b) => a[key] < b[key] ? -1 : 1;
  files.sort(order('path')); revisions.sort(order('assetId'));
  if (!revisions.some(r => r.assetId === manifest.scene.assetId && r.revision === manifest.scene.revision)) throw new Error('The package does not hold its scene');
  const content = { contentVersion: 1, stage: 'DEV', entry: `module/${ENTRY}`, scene: manifest.scene, ...(PLACES[manifest.scene.assetId] && { place: PLACES[manifest.scene.assetId] }), revisions, adapter: { commit: git('rev-parse', 'HEAD'), modified: git('status', '--porcelain', '--', '.') !== '' }, files };
  await writeFile(join(out, 'content.json'), JSON.stringify(content, null, 1) + '\n');
  console.log(`${manifest.scene.assetId} ${manifest.scene.revision}: ${files.length} files for development builds in ${out}`);
}

try { await main(); } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
