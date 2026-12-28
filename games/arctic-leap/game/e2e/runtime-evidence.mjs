import { writeFile, readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const game = fileURLToPath(new URL('../', import.meta.url));
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Fail closed for a mismatched or malformed exact-head claim. */
export function requireExactHead(expected, actual) {
  if (!/^[0-9a-f]{40}$/.test(expected) || expected !== actual) {
    throw new Error('Runtime evidence checkout does not match HEAD_SHA');
  }
}

/** Canonical digest of relative path, byte count and individual SHA-256, independent of walk order. */
export function inventoryDigest(files) {
  return sha256(JSON.stringify([...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)));
}

async function inventory(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = prefix + entry.name, full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await inventory(full, path + '/'));
    else if (entry.isFile()) {
      const bytes = await readFile(full);
      files.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
    } else throw new Error('Unexpected non-regular build entry: ' + path);
  }
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

/** Exact static build inventory, not an attestation of what the GPU rendered or Factory accepted. */
async function buildEvidence(expected) {
  if (!expected) return { status: 'unbound', reason: 'HEAD_SHA absent; no exact static build attested' };
  const actual = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: game, encoding: 'utf8' }).trim();
  requireExactHead(expected, actual);
  const files = await inventory(join(game, 'dist'));
  if (!files.some((f) => f.path === 'index.html')) throw new Error('Missing built index.html');
  return {
    status: 'hashed-static-build',
    commit: actual,
    lockfileSha256: sha256(await readFile(join(game, 'package-lock.json'))),
    digest: inventoryDigest(files),
    files,
    assetCoverage: 'Bundled bytes only; actual decoded/model usage and accepted Factory dependency closure not attested',
  };
}

/** Node-side Playwright helper: bind the report to the checked-out head and actual static build bytes. */
export async function writeRuntimeEvidence(path, evidence) {
  const expected = process.env.HEAD_SHA;
  if (process.env.CI && !expected) throw new Error('CI runtime evidence requires HEAD_SHA');
  const build = await buildEvidence(expected);
  await writeFile(path, JSON.stringify({
    ...evidence,
    commit: expected ?? null,
    build,
    host: { platform: process.platform, architecture: process.arch },
  }, null, 2), 'utf8');
}
