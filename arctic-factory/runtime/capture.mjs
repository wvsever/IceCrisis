// Fixed-camera captures of one scene package: lossless PNG plus JSON receipt per case, and a manifest.
// Usage: xvfb-run -a node capture.mjs --package DIR --out DIR [--cameras a,b] [--profiles a,b] [--size 1920x1080]
//        [--backend webgpu|webgl2] [--cases camera:profile,...] [--threshold 1] [--hardware] [--no-build]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from './tools/browser.mjs';
import { decodePng, pixelStatistics } from './tools/png.mjs';
import { serve } from './tools/serve.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function parseArguments(argv) {
  const known = new Set(['package', 'out', 'cameras', 'profiles', 'cases', 'size', 'backend', 'threshold', 'timeout', 'hardware', 'no-build']), options = {};
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !known.has(name)) throw new Error(`Unknown argument ${argv[i]}`);
    if (['hardware', 'no-build'].includes(name)) { options[name] = true; continue; }
    if (argv[++i] === undefined) throw new Error(`--${name} needs a value`);
    options[name] = argv[i];
  }
  if (!options.package || !options.out) throw new Error('--package and --out are required');
  const size = /^(\d+)x(\d+)$/.exec(options.size ?? '1920x1080');
  if (!size) throw new Error('--size must look like 1920x1080');
  const backend = options.backend ?? 'webgpu';
  if (!['webgpu', 'webgl2'].includes(backend)) throw new Error(`Unknown backend ${backend}`);
  return { ...options, backend, width: Number(size[1]), height: Number(size[2]), timeout: Number(options.timeout ?? 600) * 1000 };
}

/** Expands and checks the case list. A duplicate or unknown case is an error, never a silent skip. */
export function planCases(scene, { cases, cameras, profiles }) {
  const all = scene.cameras.map(c => c.id), lights = scene.lightingProfiles.map(p => p.id);
  const plan = cases ? cases.split(',').map(c => c.split(':'))
    : (cameras?.split(',') ?? all).flatMap(c => (profiles?.split(',') ?? lights).map(p => [c, p]));
  const seen = new Set();
  return plan.map(([camera, profile]) => {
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
  if (receipt?.commit !== commit) problems.push(`page was built from ${receipt?.commit}`);
  let statistics = null;
  try {
    const image = decodePng(png);
    if (image.width !== width || image.height !== height) problems.push(`image is ${image.width}x${image.height}`);
    statistics = pixelStatistics(image);
    if (statistics.distinctColours < 64 || statistics.lumaDeviation < 2) problems.push(`image looks blank: ${JSON.stringify(statistics)}`);
  } catch (e) { problems.push(e.message); }
  return { problems, statistics };
}

const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();
export async function buildPage(commit) {
  const { build } = await import('vite');
  process.env.VITE_AF_COMMIT = commit;
  await build({ root: ROOT, configFile: join(ROOT, 'vite.config.js'), logLevel: 'warn' });
}

export async function capture(options) {
  const out = resolve(options.out), packageDir = resolve(options.package);
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error(`Output directory is not empty: ${out}`);
  const commit = process.env.AF_COMMIT ?? git('rev-parse', 'HEAD');
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('AF_COMMIT must be a full commit hash');
  const dirty = git('status', '--porcelain', '--', ROOT) !== '';
  if (!options['no-build']) await buildPage(commit);
  const manifest = JSON.parse(await readFile(join(packageDir, 'af-package.json')));
  const scene = JSON.parse(await readFile(join(packageDir, manifest.scene.assetId, manifest.scene.revision, 'descriptor.json')));
  const plan = planCases(scene, options);
  const server = await serve({ dist: join(ROOT, 'dist'), packageDir });
  const browser = await launch(options.backend, options), results = [];
  try {
    for (const item of plan) {
      const problems = [], external = [];
      const context = await browser.newContext({ viewport: { width: options.width, height: options.height }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      page.on('pageerror', e => problems.push(`page error: ${e.message}`));
      page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
      page.on('request', r => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== server.origin) external.push(r.url()); });
      const query = new URLSearchParams({ camera: item.camera, profile: item.profile, mode: options.backend === 'webgpu' ? 'forceWebGPU' : 'webgl2', threshold: options.threshold ?? '1' });
      await page.goto(`${server.origin}/?${query}`);
      let receipt = null, png = Buffer.alloc(0);
      try {
        await page.waitForFunction(() => ['ready', 'failed', 'lost'].includes(window.__afReceipt?.state), null, { timeout: options.timeout });
        receipt = await page.evaluate(() => window.__afReceipt);
        if (receipt.state === 'ready') png = await page.screenshot({ type: 'png', timeout: 120000 });
        receipt = await page.evaluate(() => window.__afReceipt);
      } catch (e) { problems.push(e.message); }
      if (external.length) problems.push(`external requests: ${external.join(', ')}`);
      const verdict = verifyCase({ ...item, ...options }, { page: problems, png, receipt, commit });
      const record = { caseId: item.id, passed: verdict.problems.length === 0, problems: verdict.problems, image: { path: `${item.id}.png`, bytes: png.length, sha256: sha256(png), width: options.width, height: options.height, ...verdict.statistics },
        commit, workingTreeDirty: dirty, browser: browser.version(), environment: options.hardware ? 'hardware as reported by adapter' : 'CPU software rendering; no hardware performance claim', host: { cpus: cpus().length }, receipt };
      if (png.length) await writeFile(join(out, `${item.id}.png`), png);
      const text = JSON.stringify(record, null, 2) + '\n';
      await writeFile(join(out, `${item.id}.json`), text);
      results.push({ caseId: item.id, passed: record.passed, problems: record.problems, imageSha256: record.image.sha256, receiptSha256: sha256(text), backend: receipt?.backend?.actual ?? null });
      console.log(`${record.passed ? 'PASS' : 'FAIL'} ${item.id} ${receipt?.backend?.actual} ${receipt?.timingsMs?.totalMs ?? '-'} ms${record.problems.length ? `\n  ${record.problems.join('\n  ')}` : ''}`);
      await context.close();
    }
  } finally { await browser.close(); await server.close(); }
  const missing = plan.filter(p => !results.some(r => r.caseId === p.id)).map(p => p.id);
  const summary = { schemaVersion: 1, commit, workingTreeDirty: dirty, sceneRevision: scene.revision, backend: options.backend, expected: plan.map(p => p.id), missing, passed: missing.length === 0 && results.every(r => r.passed), cases: results };
  await writeFile(join(out, 'captures.json'), JSON.stringify(summary, null, 2) + '\n');
  return summary;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try { process.exitCode = (await capture(parseArguments(process.argv.slice(2)))).passed ? 0 : 1; }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
