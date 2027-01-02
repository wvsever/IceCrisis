// Real browser, real backend. Needs Chromium and a display: xvfb-run -a npm run test:browser
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { buildPage, capture, parseArguments } from '../../capture.mjs';
import { launch } from '../../tools/browser.mjs';
import { serve } from '../../tools/serve.mjs';
import { writeFixture } from '../fixture.mjs';

const COMMIT = 'a'.repeat(40);
let dist, work, packageDir, scene, server;
before(async () => {
  process.env.AF_COMMIT = COMMIT;
  work = await mkdtemp(join(tmpdir(), 'af-browser-')); packageDir = join(work, 'package'); dist = join(work, 'dist'); // never runtime/dist: this page carries a false commit
  scene = await writeFixture(packageDir, { cells: 16, textureSize: 32, mutateScene: fixture => {
    fixture.lightingProfiles.push({ id: 'polar-night', sunAzimuthDegrees: 180, sunElevationDegrees: -15,
      sunColour: [1, 1, 1], sunIlluminanceLux: 0, sky: { recipe: 'polar-night', parameters: {} },
      haze: { colour: [1, 1, 1], densityPerMetre: 0.000032, heightFalloffMetres: 900 }, weather: 'clear', exposureEv100: -3 });
  } });
  await buildPage(COMMIT, dist);
  server = await serve({ dist, packageDir });
});
after(async () => { await server?.close(); await rm(work, { recursive: true, force: true }); });

const open = async (kind, query, use) => {
  const browser = await launch(kind);
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${server.origin}/?${new URLSearchParams(query)}`);
    await page.waitForFunction(() => ['ready', 'failed', 'lost'].includes(window.__afReceipt?.state), null, { timeout: 240000 });
    return await use(page, await page.evaluate(() => window.__afReceipt), errors);
  } finally { await browser.close(); }
};

test('native WebGPU renders distinct waterline and coast views with complete original receipts', { timeout: 600000 }, async () => {
  const out = join(work, 'webgpu');
  const cameras = ['fjord-waterline', 'fjord-coast'], profile = 'clear-daylight';
  const cases = cameras.map(camera => camera + ':' + profile).join(',');
  const ids = cameras.map(camera => camera + '--' + profile);
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases', cases, '--size', '320x180', '--no-build']), dist });
  assert.equal(summary.passed, true);
  assert.deepEqual(summary.expected, ids);
  assert.deepEqual(summary.missing, []);
  assert.deepEqual(summary.cases.map(c => c.caseId), ids);
  assert.deepEqual(summary.cases.map(c => c.problems), [[], []]);
  const hashes = new Set();
  for (const [i, id] of ids.entries()) {
    const bytes = await readFile(join(out, id + '.json'));
    const record = JSON.parse(bytes), { receipt } = record;
    const png = await readFile(join(out, id + '.png'));
    const hash = createHash('sha256').update(png).digest('hex');
    assert.equal(record.passed, true);
    assert.equal(receipt.backend.actual, 'webgpu'); assert.equal(receipt.backend.reversedDepth, true); assert.equal(receipt.backend.rendererRevision, '188');
    assert.equal(receipt.cloudModel, 'projected');
    assert.equal(receipt.auroraModel, 'off');
    assert.equal(receipt.camera.id, cameras[i]); assert.equal(receipt.lighting.id, profile);
    assert.equal(receipt.package.scene.revision, scene.revision); assert.equal(receipt.package.assets.length, 4);
    assert.ok(receipt.frame.triangles > 0 && receipt.lod.instances.length === scene.instances.length);
    assert.deepEqual([record.image.width, record.image.height, record.commit], [320, 180, COMMIT]);
    assert.deepEqual([record.packageProducer, summary.packageProducer], Array(2).fill({ commits: ['0'.repeat(40)], workingTreeDirty: false }));
    assert.equal(record.image.bytes, png.length);
    assert.equal(record.image.sha256, hash);
    assert.equal(summary.cases[i].imageSha256, hash);
    assert.equal(summary.cases[i].receiptSha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(summary.cases[i].backend, 'webgpu');
    hashes.add(hash);
  }
  assert.equal(hashes.size, ids.length, 'different cameras must not reuse the same PNG');
});

test('forced WebGPU fails, and draws nothing, when WebGPU is disabled', { timeout: 300000 }, () =>
  open('webgl2', { mode: 'forceWebGPU', camera: 'fjord-waterline', profile: 'clear-daylight' }, async (page, receipt) => {
    assert.equal(receipt.state, 'failed'); assert.equal(receipt.backend, null);
    assert.match(receipt.failure, /webgpu-unavailable|backend-refused|initialization-failed/);
    assert.match(await page.textContent('#status'), /could not start/);
  }));

test('WebGL 2 compatibility: automatic mode falls back and says so', { timeout: 300000 }, () =>
  open('webgl2', { mode: 'auto', camera: 'fjord-waterline', profile: 'neutral-overcast' }, async (_, receipt, errors) => {
    assert.deepEqual([receipt.state, receipt.backend?.requested, receipt.backend?.actual, receipt.errors, errors], ['ready', 'auto', 'webgl2', [], []]);
  }));

test('device loss is reported, stops rendering, and a restart recovers; disposal is final', { timeout: 400000 }, () =>
  open('webgpu', { mode: 'forceWebGPU', camera: 'fjord-waterline', profile: 'neutral-overcast' }, async (page, receipt) => {
    assert.equal(receipt.state, 'ready');
    await page.evaluate(() => window.__afTest.loseDevice());
    await page.waitForFunction(() => window.__afReceipt.state === 'lost');
    assert.match(await page.evaluate(() => { try { window.__afTest.render(); return 'rendered'; } catch (e) { return e.message; } }), /runtime-lost/);
    assert.equal(await page.evaluate(() => window.__afTest.restart()), 'ready');
    assert.equal(await page.evaluate(() => window.__afReceipt.backend.actual), 'webgpu');
    const end = await page.evaluate(async () => {
      const { device } = window.__afTest;
      const gone = device().lost;
      window.__afTest.dispose();
      return { state: window.__afTest.state(), device: (await gone).reason, ...window.__afTest.memory() };
    });
    assert.deepEqual([end.state, end.device], ['disposed', 'destroyed']);
    // three keeps its own sky sphere, cube box and full-screen quad; the destroyed device frees their memory.
    assert.ok(end.geometries <= 3 && end.textures <= 3, JSON.stringify(end));
  }));

test('a corrupted package never reaches the renderer', { timeout: 120000 }, async () => {
  const { cp, readdir, writeFile } = await import('node:fs/promises');
  const bad = join(work, 'bad'); await cp(packageDir, bad, { recursive: true });
  const folder = join(bad, 'AF-TERRAIN-001', (await readdir(join(bad, 'AF-TERRAIN-001')))[0]), glb = await readFile(join(folder, 'terrain.glb'));
  glb[glb.length - 5] ^= 255; await writeFile(join(folder, 'terrain.glb'), glb);
  const good = server; server = await serve({ dist, packageDir: bad });
  try { await open('webgpu', { mode: 'forceWebGPU' }, async (_, receipt) => { assert.equal(receipt.failure, 'hash-mismatch'); assert.equal(receipt.backend, null); }); }
  finally { await server.close(); server = good; }
});

test('shared software WebGPU scene captures two cameras and rejects a failed switch', { timeout: 400000 }, async () => {
  const out = join(work, 'shared');
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases', 'fjord-waterline:clear-daylight,fjord-overview:neutral-overcast', '--size', '320x180', '--no-build', '--reuse-scene']), dist });
  assert.equal(summary.captureMode, 'shared-scene');
  assert.equal(summary.passed, true, JSON.stringify(summary.cases));
  const records = await Promise.all(summary.expected.map(async id => JSON.parse(await readFile(join(out, id + '.json')))));
  assert.deepEqual(records.map(r => r.receipt.captureSequence), [1, 2]);
  assert.deepEqual(records.map(r => r.receipt.camera.id), ['fjord-waterline', 'fjord-overview']);
  assert.deepEqual(records.map(r => r.receipt.lighting.id), ['clear-daylight', 'neutral-overcast']);
  assert.equal(records[0].receipt.packageLoadMs, records[1].receipt.packageLoadMs);
  assert.notEqual(records[0].image.sha256, records[1].image.sha256);
  await open('webgpu', { mode: 'forceWebGPU', camera: 'fjord-waterline', profile: 'clear-daylight' }, async (page, receipt) => {
    assert.equal(receipt.state, 'ready');
    await page.evaluate(() => { window.__afCaptureNext('unknown-camera', 'clear-daylight'); });
    await page.waitForFunction(() => window.__afReceipt.state === 'failed');
    const failed = await page.evaluate(() => window.__afReceipt);
    assert.equal(failed.captureSequence, 1);
    assert.match(failed.errors.join('; '), /Unknown camera/);
  });
});

test('experimental fjord optical profile is rendered and identified in capture receipts', { timeout: 600000 }, async () => {
  const out = join(work, 'webgpu-optical-fjord');
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases', 'fjord-coast:clear-daylight,fjord-waterline:clear-daylight', '--size', '320x180', '--water-optical-profile', 'fjord', '--reuse-scene', '--no-build']), dist });
  assert.equal(summary.passed, true);
  assert.equal(summary.waterOpticalProfile, 'fjord');
  for (const id of ['fjord-coast--clear-daylight', 'fjord-waterline--clear-daylight']) {
    const record = JSON.parse(await readFile(join(out, id + '.json')));
    assert.equal(record.receipt.waterOpticalProfile, 'fjord');
    assert.equal(record.receipt.backend.actual, 'webgpu');
    assert.deepEqual(record.problems, []);
  }
  assert.notEqual(summary.cases[0].imageSha256, summary.cases[1].imageSha256);
});

test('opt-in volume cloud candidate renders with an exact model receipt on software WebGPU', { timeout: 600000 }, async () => {
  const out = join(work, 'webgpu-volume-cloud');
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases',
    'fjord-overview:neutral-overcast', '--size', '320x180', '--cloud-model', 'volume', '--no-build']), dist });
  assert.equal(summary.passed, true, JSON.stringify(summary.cases));
  assert.equal(summary.cloudModel, 'volume');
  const record = JSON.parse(await readFile(join(out, 'fjord-overview--neutral-overcast.json')));
  assert.equal(record.receipt.cloudModel, 'volume');
  assert.equal(record.receipt.backend.actual, 'webgpu');
  assert.deepEqual(record.problems, []);
});

test('coastal foam DEV candidate renders and records independent profile selection', { timeout: 300000 }, async () => {
  const out = join(work, 'webgpu-coastal-foam');
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases', 'fjord-coast:clear-daylight', '--size', '320x180', '--water-optical-profile', 'fjord', '--shore-foam-profile', 'coastal', '--no-build']), dist });
  assert.equal(summary.passed, true);
  assert.equal(summary.shoreFoamProfile, 'coastal');
  const record = JSON.parse(await readFile(join(out, 'fjord-coast--clear-daylight.json')));
  assert.equal(record.receipt.shoreFoamProfile, 'coastal');
  assert.equal(record.receipt.waterOpticalProfile, 'fjord');
  assert.equal(record.receipt.backend.actual, 'webgpu');
  assert.deepEqual(record.problems, []);
});

test('reflection confidence candidate renders on software WebGPU', { timeout: 300000 }, async () => {
  const out = join(work, 'webgpu-reflection-confidence');
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases', 'fjord-waterline:clear-daylight', '--size', '320x180', '--reflection-profile', 'confidence', '--no-build']), dist });
  assert.equal(summary.passed, true);
  assert.equal(summary.reflectionProfile, 'confidence');
  const record = JSON.parse(await readFile(join(out, 'fjord-waterline--clear-daylight.json')));
  assert.equal(record.receipt.reflectionProfile, 'confidence');
  assert.equal(record.receipt.backend.actual, 'webgpu');
  assert.deepEqual(record.problems, []);
});

test('aurora curtains render in polar night with exact receipt on software WebGPU', { timeout: 600000 }, async () => {
  const out = join(work, 'webgpu-aurora');
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases',
    'fjord-overview:polar-night', '--size', '320x180', '--aurora-model', 'curtain', '--no-build']), dist });
  assert.equal(summary.passed, true, JSON.stringify(summary.cases));
  assert.equal(summary.auroraModel, 'curtain');
  const record = JSON.parse(await readFile(join(out, 'fjord-overview--polar-night.json')));
  assert.equal(record.receipt.auroraModel, 'curtain');
  assert.equal(record.receipt.backend.actual, 'webgpu');
  assert.equal(record.receipt.lighting.sunLux, 0);
  assert.deepEqual(record.problems, []);
});

test('storm sea state renders with integrated experimental water profiles', { timeout: 300000 }, async () => {
  const out = join(work, 'webgpu-storm-sea');
  const summary = await capture({ ...parseArguments(['--package', packageDir, '--out', out, '--cases',
    'fjord-waterline:clear-daylight', '--size', '320x180', '--sea-state', 'storm',
    '--water-optical-profile', 'fjord', '--shore-foam-profile', 'coastal', '--reflection-profile', 'confidence', '--no-build']), dist });
  assert.equal(summary.passed, true, JSON.stringify(summary.cases));
  assert.equal(summary.seaState, 'storm');
  const record = JSON.parse(await readFile(join(out, 'fjord-waterline--clear-daylight.json')));
  assert.equal(record.receipt.seaState, 'storm');
  assert.equal(record.receipt.waterOpticalProfile, 'fjord');
  assert.equal(record.receipt.shoreFoamProfile, 'coastal');
  assert.equal(record.receipt.reflectionProfile, 'confidence');
  assert.equal(record.receipt.backend.actual, 'webgpu');
  assert.deepEqual(record.problems, []);
});
