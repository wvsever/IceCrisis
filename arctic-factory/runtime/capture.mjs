// Fixed-camera captures of one scene package: lossless PNG plus JSON receipt per case, and a manifest.
// Usage: xvfb-run -a node capture.mjs --package DIR --out DIR [--cameras a,b] [--profiles a,b] [--size 1920x1080]
//        [--backend webgpu|webgl2] [--cases camera:profile,...] [--threshold 1] [--hardware] [--no-build] [--scene-revision r-...] [--reuse-scene] [--cloud-model projected|volume] [--aurora-model off|curtain]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from './tools/browser.mjs';
import { parseReviewLod } from './src/lod.js';
import { decodePng, pixelStatistics } from './tools/png.mjs';
import { serve } from './tools/serve.mjs';
import { loadScenePackage } from './src/loader.js';
import { validateWaterOpticalProfile } from './src/water-optics.js';
import { validateShoreFoamProfile } from './src/shore-foam.js';
import { validateReflectionProfile } from './src/water-reflection.js';
import { getSeaState } from './src/sea-state.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function parseArguments(argv) {
  const known = new Set(['package', 'out', 'cameras', 'profiles', 'cases', 'size', 'backend', 'threshold', 'timeout', 'hardware', 'no-build', 'scene-revision', 'reuse-scene', 'water-optical-profile', 'shore-foam-profile', 'cloud-model', 'aurora-model', 'review-lod', 'reflection-profile', 'sea-state']), options = {};
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !known.has(name)) throw new Error(`Unknown argument ${argv[i]}`);
    if (['hardware', 'no-build', 'reuse-scene'].includes(name)) { options[name] = true; continue; }
    if (argv[++i] === undefined) throw new Error(`--${name} needs a value`);
    options[name] = argv[i];
  }
  if (!options.package || !options.out) throw new Error('--package and --out are required');
  const size = /^(\d+)x(\d+)$/.exec(options.size ?? '1920x1080');
  if (!size) throw new Error('--size must look like 1920x1080');
  if (options['scene-revision'] !== undefined && !/^r-[0-9a-f]{32}$/.test(options['scene-revision'])) throw new Error('--scene-revision must be an exact r- revision');
  const backend = options.backend ?? 'webgpu';
  parseReviewLod(options['review-lod']);
  if (!['webgpu', 'webgl2'].includes(backend)) throw new Error(`Unknown backend ${backend}`);
  validateWaterOpticalProfile(options['water-optical-profile'] ?? 'legacy');
  validateShoreFoamProfile(options['shore-foam-profile'] ?? 'legacy');
  validateReflectionProfile(options['reflection-profile'] ?? 'legacy');
  getSeaState(options['sea-state'] ?? 'legacy');
  const cloudModel = options['cloud-model'] ?? 'projected';
  if (!['projected', 'volume'].includes(cloudModel)) throw new Error(`Unknown cloud model ${cloudModel}`);
  if (cloudModel === 'volume' && backend !== 'webgpu') throw new Error('Volume clouds require WebGPU');
  const auroraModel = options['aurora-model'] ?? 'off';
  if (!['off', 'curtain'].includes(auroraModel)) throw new Error(`Unknown aurora model ${auroraModel}`);
  if (auroraModel === 'curtain' && backend !== 'webgpu') throw new Error('Aurora curtains require WebGPU');
  return { ...options, backend, width: Number(size[1]), height: Number(size[2]), timeout: Number(options.timeout ?? 600) * 1000 };
}

/** Expands and checks the case list. A duplicate or unknown case is an error, never a silent skip. */
export function planCases(scene, { cases, cameras, profiles }) {
  const all = scene.cameras.map(c => c.id), lights = scene.lightingProfiles.map(p => p.id);
  const plan = cases ? cases.split(',').map(c => c.split(':'))
    : (cameras?.split(',') ?? all).flatMap(c => (profiles?.split(',') ?? lights).map(p => [c, p]));
  const seen = new Set();
  return plan.map(parts => {
    if (parts.length !== 2) throw new Error(`Malformed camera:profile case ${parts.join(':')}`);
    const [camera, profile] = parts;
    const id = `${camera}--${profile}`;
    if (!all.includes(camera)) throw new Error(`Missing camera ${camera}`);
    if (!lights.includes(profile)) throw new Error(`Missing lighting profile ${profile}`);
    if (seen.has(id)) throw new Error(`Duplicate case ${id}`);
    seen.add(id);
    return { id, camera, profile };
  });
}

/** Everything that must hold before a capture counts as evidence. */
export function verifyCase(plan, { page, png, receipt, commit }) {
  const problems = [...page], { width, height } = plan;
  if (receipt?.state !== 'ready') problems.push(`state is ${receipt?.state}: ${receipt?.errors?.join('; ')}`);
  if (receipt?.backend?.actual !== plan.backend) problems.push(`backend is ${receipt?.backend?.actual}, required ${plan.backend}`);
  if (receipt?.errors?.length) problems.push(...receipt.errors);
  if (receipt?.camera?.id !== plan.camera || receipt?.lighting?.id !== plan.profile) problems.push('wrong camera or lighting profile');
  if (plan['sea-state'] !== undefined && receipt?.seaState !== plan['sea-state']) problems.push('wrong sea state');
  if (plan['reflection-profile'] !== undefined && receipt?.reflectionProfile !== plan['reflection-profile']) problems.push('wrong reflection profile');
  if (plan['shore-foam-profile'] !== undefined && receipt?.shoreFoamProfile !== plan['shore-foam-profile']) problems.push('wrong shore foam profile');
  if (plan['water-optical-profile'] !== undefined && receipt?.waterOpticalProfile !== plan['water-optical-profile']) problems.push('wrong water optical profile');
  if (plan['aurora-model'] !== undefined && receipt?.auroraModel !== plan['aurora-model']) problems.push('wrong aurora model');
  if (plan['cloud-model'] !== undefined && receipt?.cloudModel !== plan['cloud-model']) problems.push('wrong cloud model');
  const override = parseReviewLod(plan['review-lod']);
  if (override && (receipt?.lod?.reviewOverride?.instance !== override.instance || receipt?.lod?.reviewOverride?.level !== override.level ||
      receipt?.lod?.instances?.filter(i => i.id === override.instance && i.lod === override.level).length !== 1)) problems.push('wrong actual review LOD');
  if (plan.captureSequence !== undefined && receipt?.captureSequence !== plan.captureSequence) problems.push('wrong capture sequence');
  if (receipt?.commit !== commit) problems.push(`page was built from ${receipt?.commit}`);
  problems.push(...packageIdentityProblems(plan.expectedPackage, receipt?.package));
  let statistics = null;
  try {
    const image = decodePng(png);
    if (image.width !== width || image.height !== height) problems.push(`image is ${image.width}x${image.height}`);
    statistics = pixelStatistics(image);
    if (statistics.distinctColours < 64 || statistics.lumaDeviation < 2) problems.push(`image looks blank: ${JSON.stringify(statistics)}`);
  } catch (e) { problems.push(e.message); }
  return { problems, statistics };
}

/** Check that the browser drew exactly the package verified by the capture process. */
export function packageIdentityProblems(expected, actual) {
  if (!expected) return [];
  const problems = [];
  if (actual?.manifestSha256 !== expected.manifestSha256) problems.push('wrong package manifest SHA-256');
  for (const key of ['sceneId', 'revision', 'contentSha256', 'fileSha256']) {
    if (actual?.scene?.[key] !== expected.scene[key]) problems.push(`wrong package scene ${key}`);
  }
  return problems;
}

const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();
const runtimeIsDirty = () => git('status', '--porcelain', '--', ROOT) !== '';
const DIST = join(ROOT, 'dist'), BUILD_RECORD = 'af-build.json';

/** Builds the page into `dist` and records there what it was built from. */
export async function buildPage(commit, dist = DIST) {
  const { build } = await import('vite');
  process.env.VITE_AF_COMMIT = commit;
  await build({ root: ROOT, configFile: join(ROOT, 'vite.config.js'), logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } });
  await writeFile(join(dist, BUILD_RECORD), JSON.stringify({ commit, workingTreeDirty: runtimeIsDirty() }) + '\n');
}

/** For --no-build: refuses a page from another commit, or of unknown origin, before anything starts. */
export async function readBuild(commit, dist = DIST) {
  let build;
  try { build = JSON.parse(await readFile(join(dist, BUILD_RECORD))); }
  catch { throw new Error(`--no-build: ${dist} has no ${BUILD_RECORD}; run once without --no-build`); }
  if (build?.commit !== commit) throw new Error(`--no-build: ${dist} was built from ${build?.commit}, not ${commit}`);
  return build;
}

/**
 * Which commits produced the revisions of a loaded package, and whether any came from a modified worktree.
 * The loader has already proved that every descriptor is the content its revision names. The composer records a
 * modified worktree as a limitation (af_scenes.compose.DIRTY), because a descriptor has no field for it.
 */
export function packageProducer({ scene, assets }) {
  const descriptors = [scene, ...[...assets.values()].map(a => a.descriptor)];
  return {
    commits: [...new Set(descriptors.map(d => d.producer?.commit ?? null))].sort(),
    workingTreeDirty: descriptors.some(d => (d.limitations ?? []).some(l => l.startsWith('Built from a worktree with uncommitted changes'))),
  };
}

export async function capture(options) {
  const started = performance.now(), timingsMs = {};
  const lap = async (name, work) => { const t = performance.now(); const value = await work(); timingsMs[name] = Math.round(performance.now() - t); return value; };
  const out = resolve(options.out), packageDir = resolve(options.package), dist = options.dist ?? DIST;
  const commit = process.env.AF_COMMIT ?? git('rev-parse', 'HEAD');
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('AF_COMMIT must be a full commit hash');
  const built = options['no-build'] ? await readBuild(commit, dist) : null;
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error(`Output directory is not empty: ${out}`);
  if (!built) await lap('build', () => buildPage(commit, dist));
  else timingsMs.build = 0;
  const dirty = runtimeIsDirty() || Boolean(built?.workingTreeDirty), results = [];
  const server = await serve({ dist, packageDir });
  let browser, scene, plan, producer, expectedPackage, shared;
  const reuseScene = Boolean(options['reuse-scene']);
  try {
    const loaded = await lap('packageVerification', () => loadScenePackage(`${server.origin}/package/`, { origin: server.origin, expectedSceneRevision: options['scene-revision'] }));
    expectedPackage = { manifestSha256: loaded.receipt.manifestSha256, scene: loaded.receipt.scene };
    scene = loaded.scene; plan = planCases(scene, options); producer = packageProducer(loaded);
    browser = await lap('browserLaunch', () => launch(options.backend, options));
    for (const item of plan) {
      const caseStarted = performance.now();
      const continuing = reuseScene && Boolean(shared);
      if (!continuing) {
        const problems = [], external = [];
        const context = await browser.newContext({ viewport: { width: options.width, height: options.height }, deviceScaleFactor: 1 });
        const page = await context.newPage();
        page.on('pageerror', e => problems.push(`page error: ${e.message}`));
        page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
        page.on('request', r => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== server.origin) external.push(r.url()); });
        shared = { context, page, problems, external };
      }
      const { context, page, problems, external } = shared;
      const captureSequence = reuseScene ? results.length + 1 : 1;
      const query = new URLSearchParams({ camera: item.camera, profile: item.profile, mode: options.backend === 'webgpu' ? 'forceWebGPU' : 'webgl2', threshold: options.threshold ?? '1', 'water-optical-profile': options['water-optical-profile'] ?? 'legacy', 'shore-foam-profile': options['shore-foam-profile'] ?? 'legacy', 'cloud-model': options['cloud-model'] ?? 'projected', 'aurora-model': options['aurora-model'] ?? 'off', 'reflection-profile': options['reflection-profile'] ?? 'legacy', 'sea-state': options['sea-state'] ?? 'legacy' });
      if (options['review-lod'] != null) query.set('review-lod', options['review-lod']);
      let receipt = null, png = Buffer.alloc(0);
      try {
        if (continuing) {
          await page.evaluate(({ camera, profile }) => { window.__afCaptureNext(camera, profile); }, item);
        } else {
          await page.goto(`${server.origin}/?${query}`);
        }
        await page.waitForFunction(() => ['ready', 'failed', 'lost'].includes(window.__afReceipt?.state), null, { timeout: options.timeout });
        receipt = await page.evaluate(() => window.__afReceipt);
        if (receipt.state === 'ready' && receipt.captureSequence === captureSequence) png = await page.screenshot({ type: 'png', timeout: 120000 });
        receipt = await page.evaluate(() => window.__afReceipt);
      } catch (e) { problems.push(e.message); }
      if (external.length) problems.push(`external requests: ${external.join(', ')}`);
      const verdict = verifyCase({ ...item, ...options, 'water-optical-profile': options['water-optical-profile'] ?? 'legacy', 'shore-foam-profile': options['shore-foam-profile'] ?? 'legacy', 'cloud-model': options['cloud-model'] ?? 'projected', 'aurora-model': options['aurora-model'] ?? 'off', 'reflection-profile': options['reflection-profile'] ?? 'legacy', 'sea-state': options['sea-state'] ?? 'legacy', expectedPackage, captureSequence }, { page: problems, png, receipt, commit });
      const record = { caseId: item.id, passed: verdict.problems.length === 0, problems: verdict.problems, image: { path: `${item.id}.png`, bytes: png.length, sha256: sha256(png), width: options.width, height: options.height, ...verdict.statistics },
        captureMode: reuseScene ? 'shared-scene' : 'isolated', wallMs: Math.round(performance.now() - caseStarted), commit, workingTreeDirty: dirty, packageProducer: producer, browser: browser.version(), environment: options.hardware ? 'hardware as reported by adapter' : 'CPU software rendering; no hardware performance claim', host: { cpus: cpus().length }, receipt };
      if (png.length) await writeFile(join(out, `${item.id}.png`), png);
      const text = JSON.stringify(record, null, 2) + '\n';
      await writeFile(join(out, `${item.id}.json`), text);
      results.push({ caseId: item.id, passed: record.passed, problems: record.problems, imageSha256: record.image.sha256, receiptSha256: sha256(text), wallMs: record.wallMs, backend: receipt?.backend?.actual ?? null });
      console.log(`${record.passed ? 'PASS' : 'FAIL'} ${item.id} ${receipt?.backend?.actual} ${receipt?.timingsMs?.totalMs ?? '-'} ms${record.problems.length ? `\n  ${record.problems.join('\n  ')}` : ''}`);
      if (!reuseScene || !record.passed) {
        await context.close(); shared = null;
      }
      // A failed shared runtime may contain incomplete GPU work. Never use it for subsequent evidence.
      if (reuseScene && !record.passed) break;
    }
  } finally { await browser?.close(); await server.close(); }
  const missing = plan.filter(p => !results.some(r => r.caseId === p.id)).map(p => p.id);
  timingsMs.total = Math.round(performance.now() - started);
  const summary = { schemaVersion: 1, captureMode: reuseScene ? 'shared-scene' : 'isolated', timingsMs, packageIdentity: expectedPackage, commit, workingTreeDirty: dirty, packageProducer: producer, sceneRevision: scene.revision, backend: options.backend, waterOpticalProfile: options['water-optical-profile'] ?? 'legacy', shoreFoamProfile: options['shore-foam-profile'] ?? 'legacy', cloudModel: options['cloud-model'] ?? 'projected', auroraModel: options['aurora-model'] ?? 'off', reflectionProfile: options['reflection-profile'] ?? 'legacy', seaState: options['sea-state'] ?? 'legacy', expected: plan.map(p => p.id), missing, passed: missing.length === 0 && results.every(r => r.passed), cases: results };
  await writeFile(join(out, 'captures.json'), JSON.stringify(summary, null, 2) + '\n');
  return summary;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try { process.exitCode = (await capture(parseArguments(process.argv.slice(2)))).passed ? 0 : 1; }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
