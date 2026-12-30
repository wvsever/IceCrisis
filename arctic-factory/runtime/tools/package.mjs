// Copies one scene revision and its closure from a contracts store into a servable package.
// Usage: node tools/package.mjs --store DIR --scene AF-LANDSCAPE-001 --revision r-... --out DIR
// Only runtime media are copied; the browser loader verifies every byte again.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { descriptorIdentity, parseStrictJson } from '../src/canonical.js';
import { RUNTIME_MEDIA, assertRelativePath } from '../src/loader.js';

const arg = name => { const i = process.argv.indexOf(`--${name}`); if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} is required`); return process.argv[i + 1]; };
const store = resolve(arg('store')), out = resolve(arg('out')), sceneId = arg('scene'), revision = arg('revision');
await mkdir(out, { recursive: true });
if ((await readdir(out)).length) throw new Error(`Output directory is not empty: ${out}`);

const done = new Map();
async function add(assetId, rev, expected) {
  assertRelativePath(`${assetId}/${rev}`);
  if (done.has(assetId)) { if (done.get(assetId).revision !== rev) throw new Error(`${assetId}: two revisions in one closure`); return done.get(assetId); }
  const from = join(store, assetId, rev), to = join(out, assetId, rev), bytes = await readFile(join(from, 'descriptor.json'));
  const descriptor = parseStrictJson(bytes.toString('utf8')), id = await descriptorIdentity(descriptor);
  if (id.revision !== rev || (expected && id.contentSha256 !== expected)) throw new Error(`${assetId}: descriptor content is ${id.revision}`);
  done.set(assetId, id);
  await mkdir(to, { recursive: true }); await writeFile(join(to, 'descriptor.json'), bytes);
  for (const f of descriptor.files ?? []) {
    if (!RUNTIME_MEDIA.has(f.mediaType)) continue;
    const source = join(from, assertRelativePath(f.path)), target = join(to, f.path);
    if (createHash('sha256').update(await readFile(source)).digest('hex') !== f.sha256) throw new Error(`${assetId}/${f.path}: hash mismatch`);
    await mkdir(dirname(target), { recursive: true }); await copyFile(source, target);
  }
  for (const d of descriptor.dependencies ?? []) await add(d.assetId, d.revision, d.contentSha256);
  return id;
}
const id = await add(sceneId, revision);
await writeFile(join(out, 'af-package.json'), JSON.stringify({ packageVersion: 1, buildKind: 'isolated', scene: { assetId: sceneId, ...id } }, null, 2) + '\n');
console.log(`${sceneId} ${id.revision}: ${done.size} revisions packaged`);
