import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { inventoryDigest, requireExactHead, sha256 } from './runtime-evidence.mjs';

const fail = message => { throw new Error(message); };
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.length > 0;
const finite = value => typeof value === 'number' && Number.isFinite(value);

/** Strict JSON comparison with order-independent object keys and a useful first divergence. */
export function firstMismatch(a, b, path = 'value') {
  if (typeof a === 'number' || typeof b === 'number')
    return finite(a) && finite(b) && a === b ? null : path;
  if (a === b) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)) return path;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return path + '.length';
  for (const key of keys) {
    if (!Object.hasOwn(b, key)) return path + '.' + key;
    const mismatch = firstMismatch(a[key], b[key], path + '.' + key);
    if (mismatch) return mismatch;
  }
  return null;
}
function equal(a, b, path) {
  const mismatch = firstMismatch(a, b, path);
  if (mismatch) fail('Replay mismatch: ' + mismatch);
}
function validateBuild(receipt) {
  const b = receipt.build;
  if (!object(b) || b.status !== 'hashed-static-build' || !hex(b.lockfileSha256) ||
      !hex(b.digest) || !Array.isArray(b.files) || !b.files.length) fail('Missing exact-build evidence');
  requireExactHead(receipt.commit, b.commit);
  const seen = new Set();
  for (const file of b.files) {
    if (!object(file) || !nonempty(file.path) || file.path.startsWith('/') ||
        file.path.includes('\\') || file.path.split('/').some(s => !s || s === '.' || s === '..') ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 || !hex(file.sha256) ||
        seen.has(file.path)) fail('Invalid or duplicate build inventory entry');
    seen.add(file.path);
  }
  if (!seen.has('index.html') || inventoryDigest(b.files) !== b.digest) fail('Build inventory digest mismatch');
}
function validateControl(c) {
  if (!object(c) || Object.keys(c).length !== 9 ||
      !['moveX','moveZ','aimYaw','aimPitch'].every(key => finite(c[key])) ||
      !['walk','charge','cancel','catch','climb'].every(key => typeof c[key] === 'boolean')) fail('Malformed replay control');
}
function validateState(s, tick, fishCount) {
  if (!object(s) || s.tick !== tick || !object(s.bear) ||
      !['ice','air','swim','climb'].includes(s.bear.mode) ||
      !Number.isInteger(s.bear.floe) || !finite(s.energy) ||
      !object(s.score) || !['fish','points','metres','streak'].every(k => Number.isSafeInteger(s.score[k]) && s.score[k] >= 0) ||
      !Array.isArray(s.caught) || s.caught.length !== fishCount || s.caught.some(v => typeof v !== 'boolean') ||
      !Array.isArray(s.events) || s.events.some(e => !object(e) || !nonempty(e.type)) ||
      !(s.outcome === null || s.outcome === 'arrived' || s.outcome === 'exhausted')) fail('Malformed replay state or tick sequence at ' + tick);
}
function validateReceipt(receipt, backend, scenario) {
  if (!object(receipt) || receipt.schema !== 2 || receipt.replayContractVersion !== 1) fail('Unsupported replay receipt schema');
  validateBuild(receipt);
  const id = receipt.identity;
  if (receipt.actualBackend !== backend || id?.canvasContext !== backend ||
      id?.graphics?.backend !== backend || id.graphics.phase !== 'ready') fail('Actual gameplay backend mismatch: ' + backend);
  if (!Number.isSafeInteger(receipt.seed) || receipt.seed <= 0 ||
      !['low','medium','high'].includes(receipt.quality) || !nonempty(receipt.browser) ||
      !nonempty(id.userAgent) || !nonempty(receipt.host?.platform) || !nonempty(receipt.host?.architecture) ||
      !object(id.viewport) || ![id.viewport.width,id.viewport.height,id.viewport.devicePixelRatio].every(v => finite(v) && v > 0) ||
      !object(id.aim) || !finite(id.aim.yaw) || !finite(id.aim.pitch) ||
      id.course?.seed !== receipt.seed || !Array.isArray(id.course.floes) || id.course.floes.length < 2 ||
      !Array.isArray(id.course.fish) || id.course.fish.length < 1) fail('Missing replay identity or environment');
  const { plannedTape, actualControls, trace } = receipt;
  if (![plannedTape,actualControls,trace].every(Array.isArray) || !trace.length || trace.length > 14400 ||
      trace.length !== plannedTape.length || trace.length !== actualControls.length) fail('Incomplete replay tape or trace');
  validateState(receipt.initial, 0, id.course.fish.length);
  validateState(receipt.restarted, 0, id.course.fish.length);
  equal(receipt.initial, receipt.restarted, 'restart');
  if (receipt.initial.bear.mode !== 'ice' || receipt.initial.bear.floe !== 0 ||
      receipt.initial.score.fish !== 0 || receipt.initial.caught.some(Boolean)) fail('Invalid initial state');
  const events = [];
  for (let i = 0; i < trace.length; i++) {
    validateControl(plannedTape[i]);
    validateControl(actualControls[i]);
    validateState(trace[i], i + 1, id.course.fish.length);
    for (const event of trace[i].events) events.push({ tick: i + 1, event });
  }
  equal(events, receipt.events, 'events');
  const last = trace.at(-1), types = events.map(e => e.event.type);
  if (scenario === 'catch') {
    equal(types, ['launch','catch','land'], 'catch event sequence');
    if (last.bear.mode !== 'ice' || last.bear.floe !== 1 || last.score.fish !== 1 ||
        last.score.streak !== 1 || last.outcome !== null ||
        actualControls.filter(c => c.catch).length < 2) fail('Incomplete successful catch witness');
  } else {
    equal(types, ['launch','splash','climb'], 'recovery event sequence');
    const modes = trace.map(s => s.bear.mode).filter((mode, i, all) => i === 0 || mode !== all[i - 1]);
    equal(modes, ['ice','air','swim','climb','ice'], 'recovery modes');
    if (last.bear.mode !== 'ice' || last.bear.floe !== 0 || last.energy <= 0 ||
        last.score.fish !== 0 || last.outcome !== null) fail('Incomplete recovery witness');
  }
}

/** Compare one complete scenario from both actual gameplay backends. This validates
 * recorded data consistency, not receipt authenticity, device execution or hardware speed.
 */
export function compareBackendEvidence(webgl, webgpu, scenario) {
  if (scenario !== 'catch' && scenario !== 'recovery') fail('Choose catch or recovery');
  validateReceipt(webgl, 'webgl2', scenario);
  validateReceipt(webgpu, 'webgpu', scenario);
  for (const key of ['commit','seed','quality','browser','host']) equal(webgl[key], webgpu[key], key);
  for (const key of ['digest','lockfileSha256']) equal(webgl.build[key], webgpu.build[key], 'build.' + key);
  for (const key of ['course','aim','viewport','userAgent']) equal(webgl.identity[key], webgpu.identity[key], 'identity.' + key);
  for (const key of ['initial','plannedTape','actualControls','trace','events','restarted']) equal(webgl[key], webgpu[key], key);
  return {
    schema: 1, scenario, disposition: 'matching-recorded-gameplay-traces',
    commit: webgl.commit, buildDigest: webgl.build.digest, seed: webgl.seed, quality: webgl.quality,
    ticks: webgl.trace.length, backends: ['webgl2','webgpu'],
    limitations: ['Recorded data consistency only; inputs must come from trusted exact-head CI or an independently witnessed run',
      'No WebGPU device or pipeline authentication, resource lifetime, visual parity, physical GPU performance or artistic acceptance'],
  };
}
async function main(args) {
  const [scenario, gl, gpu] = args;
  if (args.length !== 3 || !gl || !gpu) fail('Usage: node e2e/replay-evidence.mjs <catch|recovery> <webgl2.json> <webgpu.json>');
  const [glBytes,gpuBytes] = await Promise.all([readFile(gl),readFile(gpu)]);
  const result = compareBackendEvidence(JSON.parse(glBytes.toString('utf8')), JSON.parse(gpuBytes.toString('utf8')), scenario);
  console.log(JSON.stringify({ ...result, receiptSha256: { webgl2: sha256(glBytes), webgpu: sha256(gpuBytes) } }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
