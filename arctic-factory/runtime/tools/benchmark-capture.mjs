// Bounded, matched software WebGPU benchmark. Original capture directories stay untouched.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { cpus, platform, arch, tmpdir } from 'node:os';
import { dirname, join, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildPage, capture, parseArguments } from '../capture.mjs';
import { decodePng } from './png.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();

export function benchmarkArguments(argv) {
  const values = {};
  const allowed = new Set(['package', 'out', 'scene-revision', 'cases', 'size', 'pairs', 'timeout']);
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].slice(2);
    assert(argv[i].startsWith('--') && allowed.has(key) && !(key in values) &&
      argv[i + 1] && !argv[i + 1].startsWith('--'), 'invalid or repeated argument: ' + argv[i]);
    values[key] = argv[i + 1];
  }
  assert(values.package && values.out && /^r-[0-9a-f]{32}$/.test(values['scene-revision'] ?? ''),
    '--package, --out and exact --scene-revision are required');
  const cases = (values.cases ?? '').split(',');
  assert(cases.length >= 2 && cases.length <= 4 && new Set(cases).size === cases.length &&
    cases.every(c => /^[a-z0-9]+(?:[-_][a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c)),
    '--cases must name 2–4 distinct camera:lighting pairs');
  const pairs = Number(values.pairs ?? 2);
  assert(Number.isInteger(pairs) && pairs >= 1 && pairs <= 3, '--pairs must be 1–3');
  const size = values.size ?? '960x540', match = /^(\d+)x(\d+)$/.exec(size);
  assert(match && Number(match[1]) > 0 && Number(match[1]) <= 1920 &&
    Number(match[2]) > 0 && Number(match[2]) <= 1080, 'size must be at most 1920x1080');
  const timeout = Number(values.timeout ?? 480);
  assert(Number.isInteger(timeout) && timeout > 0 && timeout <= 600, 'timeout must be 1–600 seconds');
  return { ...values, cases: cases.join(','), size, pairs, timeout };
}

export function pairedOrder(index) {
  return index % 2 === 0 ? ['isolated', 'shared-scene'] : ['shared-scene', 'isolated'];
}

export function pixelDifference(a, b) {
  const left = decodePng(a), right = decodePng(b);
  assert(left.width === right.width && left.height === right.height &&
    left.channels === right.channels, 'PNG dimensions or channels differ');
  let sum = 0, changed = 0, maximum = 0;
  for (let i = 0; i < left.pixels.length; i++) {
    const delta = Math.abs(left.pixels[i] - right.pixels[i]);
    sum += delta; if (delta) changed++; maximum = Math.max(maximum, delta);
  }
  return { identicalBytes: a.equals(b), identicalPixels: changed === 0,
    meanAbsoluteChannelError: sum / left.pixels.length,
    changedChannelFraction: changed / left.pixels.length, maximumChannelError: maximum };
}

export function compareTimings(isolated, shared) {
  const a = isolated.timingsMs?.total, b = shared.timingsMs?.total;
  assert(Number.isFinite(a) && a > 0 && Number.isFinite(b) && b > 0, 'missing positive total wall times');
  return { isolatedMs: a, sharedMs: b, savedMs: a - b, speedup: a / b, reductionPercent: 100 * (a - b) / a };
}

function inside(parent, child) {
  const r = relative(parent, child);
  return r === '' || (!isAbsolute(r) && r !== '..' && !r.startsWith('..' + sep));
}

async function evidence(folder, summary, { commit, revision, cases, mode, size }) {
  assert(summary.passed === true && summary.commit === commit && summary.sceneRevision === revision &&
    summary.backend === 'webgpu' && summary.captureMode === mode && summary.workingTreeDirty === false &&
    summary.packageProducer?.workingTreeDirty === false &&
    JSON.stringify(summary.packageProducer?.commits) === JSON.stringify([commit]) &&
    summary.missing?.length === 0 && JSON.stringify(summary.expected) === JSON.stringify(cases),
    'capture identity or completeness mismatch');
  assert(summary.cases?.length === cases.length && summary.packageIdentity?.manifestSha256 &&
    summary.packageIdentity?.scene?.revision === revision && summary.timingsMs?.build === 0,
    'capture did not use the expected prebuilt page and package');
  const records = [];
  for (let i = 0; i < cases.length; i++) {
    const id = cases[i], entry = summary.cases[i];
    assert(entry.caseId === id && entry.passed === true && entry.backend === 'webgpu' &&
      Number.isFinite(entry.wallMs) && entry.wallMs >= 0, 'invalid capture entry: ' + id);
    const png = await readFile(join(folder, id + '.png')), raw = await readFile(join(folder, id + '.json'));
    const record = JSON.parse(raw);
    assert(sha(png) === entry.imageSha256 && sha(raw) === entry.receiptSha256 &&
      record.image?.sha256 === entry.imageSha256 && record.image?.bytes === png.length &&
      record.commit === commit && record.caseId === id && record.passed === true &&
      record.captureMode === mode && record.receipt?.backend?.actual === 'webgpu' &&
      record.receipt?.captureSequence === (mode === 'shared-scene' ? i + 1 : 1) &&
      record.receipt?.package?.manifestSha256 === summary.packageIdentity.manifestSha256 &&
      record.receipt?.package?.scene?.revision === revision &&
      record.environment?.startsWith('CPU software rendering') &&
      [record.image.width, record.image.height].join('x') === size,
      'capture receipt/hash mismatch: ' + id);
    records.push({ id, png, imageSha256: entry.imageSha256, receiptSha256: entry.receiptSha256,
      wallMs: entry.wallMs, browser: record.browser, host: record.host });
  }
  return records;
}

export async function benchmark(options) {
  const packageDir = await realpath(options.package);
  const out = join(await realpath(dirname(resolve(options.out))), resolve(options.out).split(sep).at(-1));
  assert(!inside(packageDir, out) && !inside(out, packageDir) && !inside(git('rev-parse', '--show-toplevel'), out),
    'output must be separate from package and outside the repository');
  const commit = git('rev-parse', 'HEAD');
  assert(!git('status', '--porcelain', '--', ROOT), 'benchmark requires a clean runtime');
  assert(!process.env.AF_COMMIT || process.env.AF_COMMIT === commit, 'AF_COMMIT differs from HEAD');
  await mkdir(out);
  const revision = options['scene-revision'], cases = options.cases.split(',').map(c => c.replace(':', '--'));
  const dist = await mkdtemp(join(tmpdir(), 'af-benchmark-page-'));
  const report = { schemaVersion: 1, kind: 'matched-software-webgpu-capture-benchmark',
    status: 'running', commit, sceneRevision: revision, cases, size: options.size,
    host: { platform: platform(), arch: arch(), cpus: cpus().length, node: process.version },
    method: 'one page build, alternating capture order on one host; no hardware GPU, no cold package build',
    pairs: [] };
  const publish = () => writeFile(join(out, 'benchmark.json'), JSON.stringify(report, null, 2) + '\n');
  try {
    let start = performance.now();
    await buildPage(commit, dist);
    report.pageBuildMs = Math.round(performance.now() - start);
    await publish();
    for (let index = 0; index < options.pairs; index++) {
      const order = pairedOrder(index), arms = {};
      for (const mode of order) {
        const name = 'pair-' + (index + 1) + '-' + mode, folder = join(out, name);
        const args = ['--package', packageDir, '--out', folder, '--cases', options.cases,
          '--size', options.size, '--scene-revision', revision, '--backend', 'webgpu',
          '--timeout', String(options.timeout), '--no-build'];
        if (mode === 'shared-scene') args.push('--reuse-scene');
        const summary = await capture({ ...parseArguments(args), dist });
        const records = await evidence(folder, summary, { commit, revision, cases, mode, size: options.size });
        arms[mode] = { name, summary, records };
      }
      const a = arms.isolated, b = arms['shared-scene'];
      assert(JSON.stringify(a.summary.packageIdentity) === JSON.stringify(b.summary.packageIdentity),
        'package identity changed between arms');
      assert(a.records.every((r, i) => r.browser === b.records[i].browser &&
        JSON.stringify(r.host) === JSON.stringify(b.records[i].host)), 'browser or host changed');
      report.pairs.push({ order, ...compareTimings(a.summary, b.summary),
        packageIdentity: a.summary.packageIdentity,
        arms: Object.fromEntries(Object.entries(arms).map(([mode, arm]) => [mode, {
          directory: arm.name, timingsMs: arm.summary.timingsMs,
          cases: arm.records.map(({ png, ...record }) => record) }])),
        pixelComparisons: a.records.map((r, i) => ({ case: r.id, ...pixelDifference(r.png, b.records[i].png) })) });
      await publish();
    }
    assert(git('rev-parse', 'HEAD') === commit && !git('status', '--porcelain', '--', ROOT),
      'runtime changed during benchmark');
    report.status = 'complete';
    report.allPixelsIdentical = report.pairs.every(p => p.pixelComparisons.every(c => c.identicalPixels));
    report.visualAcceptance = 'not assessed; inspect original PNGs even when pixels match';
    await publish();
    return report;
  } catch (error) {
    report.status = 'failed'; report.error = error.message; await publish(); throw error;
  } finally { await rm(dist, { recursive: true, force: true }); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = await benchmark(benchmarkArguments(process.argv.slice(2)));
    console.log(JSON.stringify({ status: result.status, pairs: result.pairs.map(({ isolatedMs, sharedMs, speedup }) =>
      ({ isolatedMs, sharedMs, speedup })), allPixelsIdentical: result.allPixelsIdentical }, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
