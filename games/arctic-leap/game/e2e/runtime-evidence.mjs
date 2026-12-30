import { writeFile, readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { verifyCaptureProvenance } from './visual-provenance.mjs';
import { isDeepStrictEqual } from 'node:util';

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
async function buildEvidence(expected, directory) {
  if (!expected) return { status: 'unbound', reason: 'HEAD_SHA absent; no exact static build attested' };
  const actual = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: game, encoding: 'utf8' }).trim();
  requireExactHead(expected, actual);
  const files = await inventory(directory);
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

/** Freeze the selected static build before the browser receives any resources. */
export async function captureBuildInventory(expected, staged) {
  if (staged !== undefined && staged !== 'DEV' && staged !== 'TST') throw Error('Invalid capture stage');
  const build = await buildEvidence(expected, staged ? join(game, 'dist-staged', staged.toLowerCase()) : join(game, 'dist'));
  if (build.status !== 'hashed-static-build') throw Error('Capture requires exact build identity');
  return build;
}

/** Verify the response bodies observed in one completed startup against the static inventory.
 * A request URL, response header or bundled file alone is insufficient. */
export function verifyAssetReceipts(expectedPaths, receipts, files) {
  const expected = new Set(expectedPaths);
  if (!expected.size || expected.size !== expectedPaths.length) throw new Error('Invalid expected asset inventory');
  const actual = new Map(), bundled = new Map(files.map(file => [file.path, file]));
  for (const receipt of receipts) {
    const { path, status, bytes, sha256: digest } = receipt;
    if (!expected.has(path)) throw new Error('Unexpected runtime asset: ' + path);
    if (actual.has(path)) throw new Error('Duplicate runtime asset receipt: ' + path);
    if (status !== 200 || receipt.error || !Number.isSafeInteger(bytes) || bytes <= 0 || !/^[0-9a-f]{64}$/.test(digest))
      throw new Error('Invalid runtime asset response: ' + path);
    const file = bundled.get(path);
    if (!file || file.bytes !== bytes || file.sha256 !== digest)
      throw new Error('Runtime asset differs from static build: ' + path);
    actual.set(path, { path, bytes, sha256: digest });
  }
  for (const path of expected) if (!actual.has(path)) throw new Error('Missing runtime asset receipt: ' + path);
  const matched = [...actual.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return { count: matched.length, digest: inventoryDigest(matched), files: matched };
}

/** Node-side Playwright helper: bind the report to the checked-out head and actual static build bytes. */
export async function writeRuntimeEvidence(path, evidence, assetWitness, staged) {
  if (staged !== undefined && staged !== 'DEV' && staged !== 'TST') throw Error('Invalid runtime evidence stage');
  const directory = staged ? join(game, 'dist-staged', staged.toLowerCase()) : join(game, 'dist');
  const expected = process.env.HEAD_SHA;
  if (process.env.CI && !expected) throw new Error('CI runtime evidence requires HEAD_SHA');
  const build = await buildEvidence(expected, directory);
  let runtimeAssets;
  if (assetWitness) {
    const files = build.status === 'hashed-static-build' ? build.files : await inventory(directory);
    if (!assetWitness.sessions.length) throw new Error('No runtime asset sessions');
    runtimeAssets = {
      status: 'response-bytes-matched',
      coverage: 'Browser response bodies matched to static build after successful playable startup; not per-mesh GPU use or accepted Factory dependency closure',
      sessions: assetWitness.sessions.map((receipts, index) => ({ session: index + 1, ...verifyAssetReceipts(assetWitness.expectedPaths, receipts, files) })),
    };
  }
  if (evidence.captureProtocol !== undefined) {
    const bytes = await readFile(join(directory, 'build-stage.json'));
    if (sha256(bytes) !== evidence.stageManifestSha256 ||
        !isDeepStrictEqual(JSON.parse(bytes.toString('utf8')), evidence.stageManifest))
      throw Error('Capture stage receipt content differs from final build bytes');
  }
  const provenance = evidence.captureProtocol === undefined ? undefined : verifyCaptureProvenance(evidence, build, runtimeAssets, {
    expectedHead: expected, expectedBackend: process.env.GPU_CI_BACKEND, requireSoftware: !!process.env.CI,
    expectedPaths: assetWitness?.expectedPaths, expectedSceneIds: assetWitness?.expectedSceneIds,
  });
  await writeFile(path, JSON.stringify({
    ...evidence,
    ...(provenance ? { provenance } : {}),
    commit: expected ?? null,
    build,
    ...(runtimeAssets ? { runtimeAssets } : {}),
    host: { platform: process.platform, architecture: process.arch },
  }, null, 2), 'utf8');
}
