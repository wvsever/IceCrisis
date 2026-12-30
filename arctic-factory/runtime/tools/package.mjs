// Copies one scene revision and its closure from a contracts store into a servable package.
// Usage: node tools/package.mjs --store DIR --registry FILE --scene AF-LANDSCAPE-001 --revision r-... --out DIR
// The contracts resolver decides what may be packaged: exact revisions, approved sources, catalogue, and every
// revocation of the committed contracts/registry.json as well as of FILE. AF_PYTHON names the Python 3.11+ to use.
// Only runtime media are copied; the browser loader verifies every byte again.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { descriptorIdentity, parseStrictJson } from '../src/canonical.js';
import { RUNTIME_MEDIA, assertRelativePath } from '../src/loader.js';

const CONTRACTS = fileURLToPath(new URL('../../contracts', import.meta.url));
const arg = name => { const i = process.argv.indexOf(`--${name}`); if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} is required`); return process.argv[i + 1]; };

function resolveClosure(store, registry, sceneId, revision) {
  const run = spawnSync(process.env.AF_PYTHON || 'python3', ['-B', '-m', 'af_contracts', 'resolve', '--stage', 'DEV', '--build', 'isolated',
    '--store', store, '--registry', registry, '--', sceneId, revision], { cwd: CONTRACTS, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status !== 0) throw new Error(`not packaged: ${(run.error?.message ?? run.stderr).trim()}`);
  const { closure } = JSON.parse(run.stdout), root = closure.at(-1);
  if (root.assetId !== sceneId || root.revision !== revision) throw new Error(`resolved ${root.assetId} ${root.revision}`);
  return closure;
}

async function main() {
  const store = resolve(arg('store')), registry = resolve(arg('registry')), out = resolve(arg('out')), sceneId = arg('scene'), revision = arg('revision');
  const closure = resolveClosure(store, registry, sceneId, revision);
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error(`Output directory is not empty: ${out}`);
  for (const { assetId, revision: rev, contentSha256 } of closure) {
    const from = join(store, assetId, rev), to = join(out, assetId, rev), bytes = await readFile(join(from, 'descriptor.json'));
    const descriptor = parseStrictJson(bytes.toString('utf8'));
    if ((await descriptorIdentity(descriptor)).contentSha256 !== contentSha256) throw new Error(`${assetId}: descriptor changed after it was resolved`);
    await mkdir(to, { recursive: true }); await writeFile(join(to, 'descriptor.json'), bytes);
    for (const f of descriptor.files ?? []) {
      if (!RUNTIME_MEDIA.has(f.mediaType)) continue;
      const data = await readFile(join(from, assertRelativePath(f.path))), target = join(to, f.path);
      if (createHash('sha256').update(data).digest('hex') !== f.sha256) throw new Error(`${assetId}/${f.path}: hash mismatch`);
      await mkdir(dirname(target), { recursive: true }); await writeFile(target, data);
    }
  }
  const { contentSha256 } = closure.at(-1);
  await writeFile(join(out, 'af-package.json'), JSON.stringify({ packageVersion: 1, buildKind: 'isolated', scene: { assetId: sceneId, contentSha256, revision } }, null, 2) + '\n');
  console.log(`${sceneId} ${revision}: ${closure.length} revisions packaged`);
}

try { await main(); } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
