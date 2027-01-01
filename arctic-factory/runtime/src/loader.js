// Data-only package loader. Every byte is checked against a descriptor before anything else sees it.
import { PackageError, descriptorIdentity, parseStrictJson, sha256Hex } from './canonical.js';
import { inspectGlb } from './glb.js';

export const PACKAGE_VERSION = 1;
export const SCHEMA_VERSION = 1;
const MANIFEST = 'af-package.json', DESCRIPTOR = 'descriptor.json';
const ID = /^AF-[A-Z]+-[0-9]{3}$/, REVISION = /^r-[0-9a-f]{32}$/, SHA = /^[0-9a-f]{64}$/;
export const RUNTIME_MEDIA = new Set(['model/gltf-binary', 'image/png', 'application/json']);
const MAX_FILE_BYTES = 512 * 1024 * 1024;

const refuse = (code, message) => { throw new PackageError(code, message); };

export function assertRelativePath(path) {
  if (typeof path !== 'string' || !path || /[\\\u0000-\u001f\u007f?#%:]/.test(path) || path.startsWith('/') ||
      path.split('/').some(s => s === '' || s === '.' || s === '..')) refuse('unsafe-path', JSON.stringify(path));
  return path;
}

/**
 * There is no PRD authority, so a release build has nothing it may load and always fails closed.
 * A descriptor cannot promote itself: TST needs a receipt, and receipt verification is build-side.
 */
export function assertStage(descriptor, buildKind, name) {
  if (buildKind === 'release') refuse('stage-refused', `${name}: release accepts PRD only and no PRD authority exists`);
  if (buildKind !== 'isolated') refuse('build-kind-refused', String(buildKind));
  if ((descriptor.stage ?? 'DEV') !== 'DEV') refuse('stage-refused', `${name}: stage ${descriptor.stage} has no verified receipt`);
}

const sorted = (list, key) => list.every((x, i) => i === 0 || list[i - 1][key] < x[key]);

/**
 * Verifies <base>/af-package.json, the scene revision it pins and its complete descriptor closure.
 * Runtime payload bytes are not fetched until readFile is called. Revisions sit at
 * <base>/<assetId>/<revision>/descriptor.json with their files beside it, exactly as in the contracts store.
 * Options: buildKind ('isolated'), origin (defaults to the page origin), fetch, expectedSceneRevision.
 */
export async function openScenePackageIndex(base, options = {}) {
  const { buildKind = 'isolated', expectedSceneRevision } = options;
  const origin = options.origin ?? globalThis.location?.origin;
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const root = new URL(base, options.origin ?? globalThis.location?.href);
  if (!['http:', 'https:'].includes(root.protocol) || root.origin !== origin || root.search || root.hash || root.username)
    refuse('external-url', String(base));
  if (!root.pathname.endsWith('/')) root.pathname += '/';
  assertStage({}, buildKind, 'package');

  const read = async (path, expected, signal) => {
    signal?.throwIfAborted();
    const url = new URL(assertRelativePath(path), root);
    if (url.origin !== origin || !url.pathname.startsWith(root.pathname)) refuse('external-url', path);
    const response = await doFetch(url.href, { redirect: 'error', credentials: 'omit', signal });
    if (!response.ok) refuse('missing-file', `${path} (${response.status})`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (expected?.bytes !== undefined && bytes.byteLength !== expected.bytes)
      refuse('size-mismatch', `${path}: ${bytes.byteLength} bytes, expected ${expected.bytes}`);
    const sha256 = await sha256Hex(bytes);
    if (expected?.sha256 !== undefined && sha256 !== expected.sha256) refuse('hash-mismatch', `${path}: ${sha256}`);
    signal?.throwIfAborted();
    return { bytes, sha256 };
  };
  const json = bytes => {
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { refuse('invalid-json', 'not UTF-8'); }
    return parseStrictJson(text);
  };
  const checkEntry = (f, where) => {
    assertRelativePath(f?.path);
    if (!Number.isSafeInteger(f.bytes) || f.bytes <= 0 || f.bytes > MAX_FILE_BYTES || !SHA.test(f.sha256 ?? '')) refuse('invalid-file-entry', `${where}/${f.path}`);
  };

  /** Reads one revision and proves its content is what the reference names. */
  const readDescriptor = async (ref, kind) => {
    if (!ID.test(ref?.assetId ?? '') || !REVISION.test(ref.revision ?? '') || !SHA.test(ref.contentSha256 ?? '')) refuse('invalid-dependency', JSON.stringify(ref?.assetId));
    const dir = `${ref.assetId}/${ref.revision}`, file = await read(`${dir}/${DESCRIPTOR}`), descriptor = json(file.bytes);
    if (descriptor.schemaVersion !== SCHEMA_VERSION) refuse('unknown-version', `${ref.assetId} schema ${descriptor.schemaVersion}`);
    if (descriptor.kind !== kind) refuse('invalid-kind', `${ref.assetId} is ${descriptor.kind}, expected ${kind}`);
    if ((kind === 'scene' ? descriptor.sceneId : descriptor.assetId) !== ref.assetId || descriptor.revision !== ref.revision) refuse('revision-mismatch', ref.assetId);
    assertStage(descriptor, buildKind, ref.assetId);
    const id = await descriptorIdentity(descriptor);
    if (id.contentSha256 !== ref.contentSha256 || id.revision !== ref.revision) refuse('hash-mismatch', `${ref.assetId} descriptor content ${id.contentSha256}`);
    if (!sorted(descriptor.dependencies ?? [], 'assetId')) refuse('invalid-dependency', `${ref.assetId} dependencies are not sorted`);
    return { dir, descriptor, ...id, fileSha256: file.sha256 };
  };

  const manifestFile = await read(MANIFEST);
  const manifest = json(manifestFile.bytes);
  if (manifest.packageVersion !== PACKAGE_VERSION) refuse('unknown-version', `package version ${manifest.packageVersion}`);
  if (manifest.buildKind !== buildKind) refuse('build-kind-refused', `package is ${manifest.buildKind}, runtime allows ${buildKind}`);
  const pinned = await readDescriptor(manifest.scene, 'scene');
  const scene = pinned.descriptor;
  if (expectedSceneRevision && scene.revision !== expectedSceneRevision) refuse('revision-mismatch', `expected scene ${expectedSceneRevision}`);

  // Closure: scene dependencies plus whatever they depend on, each at one exact revision.
  const assets = new Map(), payloads = new Map();
  const visit = async (dep, chain) => {
    if (chain.includes(dep.assetId)) refuse('dependency-cycle', [...chain, dep.assetId].join(' > '));
    const known = assets.get(dep.assetId);
    if (known) {
      if (known.revision !== dep.revision || known.contentSha256 !== dep.contentSha256) refuse('revision-conflict', dep.assetId);
      return;
    }
    const { dir, descriptor, contentSha256, revision } = await readDescriptor(dep, 'asset');
    if (!Array.isArray(descriptor.files) || !sorted(descriptor.files, 'path')) refuse('invalid-files', dep.assetId);
    for (const d of descriptor.dependencies ?? []) await visit(d, [...chain, dep.assetId]);
    const entries = new Map(), skipped = [];
    for (const f of descriptor.files) {
      checkEntry(f, dep.assetId);
      if (!RUNTIME_MEDIA.has(f.mediaType)) { skipped.push(f.path); continue; }
      // Copy the verified fields: mutating a returned descriptor cannot redirect or relax a read.
      entries.set(f.path, Object.freeze({ path: f.path, role: f.role, mediaType: f.mediaType, bytes: f.bytes, sha256: f.sha256 }));
    }
    payloads.set(dep.assetId, { dir, entries });
    assets.set(dep.assetId, { revision, contentSha256, descriptor, entries: new Map(entries), skipped });
  };
  for (const dep of scene.dependencies ?? []) await visit(dep, []);

  for (const i of scene.instances ?? []) {
    const a = assets.get(i.assetId);
    if (!a || a.descriptor.revision !== i.revision || a.contentSha256 !== i.contentSha256) refuse('undeclared-dependency', `instance ${i.id}: ${i.assetId}`);
  }

  const identity = {
    manifestSha256: manifestFile.sha256,
    scene: { sceneId: scene.sceneId, revision: scene.revision, contentSha256: pinned.contentSha256, fileSha256: pinned.fileSha256 },
    buildKind, stage: 'DEV',
  };
  /** Only runtime files in the exact verified closure may be read. Each call verifies fresh bytes.
   * The caller owns caching, concurrency and disposal; failed or cancelled reads retain no payload.
   */
  const readFile = async (assetId, path, { signal } = {}) => {
    const asset = payloads.get(assetId), entry = asset?.entries.get(path);
    if (!entry) refuse('undeclared-file', `${assetId}/${path}`);
    const { bytes, sha256 } = await read(`${asset.dir}/${entry.path}`, entry, signal);
    if (entry.mediaType === 'model/gltf-binary') inspectGlb(bytes, entry.path);
    signal?.throwIfAborted();
    return { path: entry.path, role: entry.role, mediaType: entry.mediaType, bytes, sha256 };
  };
  // Identity names descriptors only, not a receipt for payloads that have not been opened.
  return { scene, assets, identity, readFile, json };
}

/** Existing eager API: verify every runtime payload before returning the original receipt shape. */
export async function loadScenePackage(base, options = {}) {
  const index = await openScenePackageIndex(base, options);
  const assets = new Map();
  for (const [assetId, asset] of index.assets) {
    const files = new Map();
    for (const path of asset.entries.keys()) files.set(path, await index.readFile(assetId, path));
    const { revision, contentSha256, descriptor, skipped } = asset;
    assets.set(assetId, { revision, contentSha256, descriptor, files, skipped });
  }
  const receipt = {
    ...index.identity,
    assets: [...assets].sort(([a], [b]) => a < b ? -1 : 1).map(([assetId, a]) => ({
      assetId, revision: a.revision, contentSha256: a.contentSha256,
      files: [...a.files.values()].map(f => ({ path: f.path, bytes: f.bytes.byteLength, sha256: f.sha256 })),
      notLoaded: a.skipped,
    })),
  };
  return { scene: index.scene, assets, receipt, json: index.json };
}
