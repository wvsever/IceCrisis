import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

test('GPU-01 composes canonical models, node ocean, snow and daylight on actual backend', async ({ page, browser }, info) => {
  const requested = process.env.GPU_CI_BACKEND;
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const errors = [], external = [], modelRequests = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    const origin = 'http://127.0.0.1:' + address.port;
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
      const u = new URL(request.url());
      if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== origin) external.push(request.url());
      if (u.origin === origin && u.pathname.startsWith('/models/')) modelRequests.push(u.pathname);
    });
    await page.goto(origin + '/gpu-ci/fixtures/node-composition.html?backend=' + requested);
    await page.waitForFunction(() => window.compositionResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.compositionResult);
    expect(result.status, JSON.stringify(result)).toBe('rendered');
    expect(result.actual).toBe(requested);
    expect(result.snowMaterials).toBeGreaterThan(0);
    expect(result.bearClips.length).toBeGreaterThan(0);
    expect(result.fishClips.length).toBeGreaterThan(0);
    expect(result.second.tick).toBe(60);
    for (const frame of [result.first, result.second]) {
      expect(frame.draws).toBeGreaterThan(0);
      expect(frame.triangles).toBeGreaterThan(0);
      expect(frame.distinctColors).toBeGreaterThan(16);
      expect(frame.stateUnchanged).toBe(true);
      expect(frame.floePositions).toEqual(frame.expectedFloes);
      expect(frame.ocean.edges).toHaveLength(1);
      expect(frame.ocean.section).toBeNull();
      const index = frame.ocean.indices[0], edge = frame.ocean.edges[0];
      expect([edge.x, edge.z, edge.yaw]).toEqual(frame.expectedFloes[index]);
      expect(edge.model).toBe(frame.floeModels[index]);
      expect(edge.strength).toBeGreaterThan(0);
    }
    for (const id of result.models) expect(modelRequests).toContain('/models/' + id + '.glb');
    await page.locator('#composition-capture').screenshot({ path: info.outputPath('node-composition.png') });
    await page.evaluate(() => { window.disposeComposition(); window.disposeComposition(); });
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    expect(result.errors).toEqual([]);
  } finally {
    const path = info.outputPath('node-composition.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify({ head: process.env.HEAD_SHA ?? null, browser: browser.version(),
      requested, result, modelRequests, errors, external,
      environment: 'software CI, canonical-model composition fixture, not playable or hardware qualification' }, null, 2));
    await server.close();
  }
});


// A native-only probe is registered only in its owning lane, never skipped.
if (process.env.GPU_CI_BACKEND === 'webgpu') test('WG-05 native reflection coverage fades smoothly to sky outside the captured image', async ({ browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  // Use a separate page/context in the configured browser and no external assets.
  const page = await browser.newPage();
  const errors = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/reflection-edge.html');
    await page.waitForFunction(() => window.reflectionEdgeResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.reflectionEdgeResult);
    expect(result.status, JSON.stringify(result)).toBe('rendered');
    expect(result.actual).toBe('webgpu');
    expect(result.widths).toEqual([0.01, 0.02]);
    expect(result.errors).toEqual([]);
    const value = name => result.samples[name][0];
    for (const name of ['outsideLeft', 'leftEdge', 'outsideRight', 'outsideTop', 'outsideBottom', 'behind', 'atEye'])
      expect(value(name), name).toBeLessThanOrEqual(2);
    for (const name of ['leftInside', 'center']) expect(value(name), name).toBeGreaterThanOrEqual(250);
    for (const name of ['leftHalf', 'rightHalf', 'bottomHalf', 'topHalf']) {
      expect(value(name), name).toBeGreaterThan(30);
      expect(value(name), name).toBeLessThan(230);
      expect(Math.abs(value(name) - value('leftHalf')), name).toBeLessThanOrEqual(2);
    }
    expect(value('cornerHalf')).toBeGreaterThan(0);
    expect(value('cornerHalf')).toBeLessThan(value('leftHalf'));
    expect(value('roughLeftHalf')).toBeGreaterThan(0);
    expect(value('roughLeftHalf')).toBeLessThan(value('leftHalf'));
    expect(value('roughLeftInside')).toBeGreaterThanOrEqual(250);
    expect(value('roughCenter')).toBeGreaterThanOrEqual(250);
    expect(value('roughOutside')).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  } finally {
    await info.attach('wg05-reflection-edge', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null,
      requested: 'webgpu', result, errors }), contentType: 'application/json' });
    await page.close();
    await server.close();
  }
});


// Synthetic native GTAO qualification; no playable default or legacy feature.
if (process.env.GPU_CI_BACKEND === 'webgpu') test('AR-08 native GTAO changes indirect but not direct illumination', async ({ browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const page = await browser.newPage();
  const errors = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/ar08-gtao.html');
    await page.waitForFunction(() => window.gtaoResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.gtaoResult);
    expect(result.status, JSON.stringify(result)).toBe('rendered');
    expect(result.actual).toBe('webgpu');
    expect(result.errors).toEqual([]);
    expect(result.bypass.maxDelta).toBeLessThanOrEqual(2);
    expect(result.indirect.darker).toBeGreaterThan(0);
    expect(result.indirect.brighter).toBe(0);
    expect(result.direct.maxDelta).toBeLessThanOrEqual(2);
    expect(result.transparentMask.maxDelta).toBeLessThanOrEqual(2);
    expect(result.transparentLit.maxDelta).toBeLessThanOrEqual(2);
    expect(result.main.darker).toBeGreaterThan(0);
    expect(result.main.brighter).toBe(0);
    expect(result.mainBypass.maxDelta).toBeLessThanOrEqual(2);
    expect(result.mainDirect.maxDelta).toBeLessThanOrEqual(2);
    expect(result.frameDiagnostics).toEqual({ frames: 8, width: 256, height: 192 });
    expect(result.mask.min).toBeLessThan(250);
    expect(result.mask.max).toBeGreaterThanOrEqual(253);
    expect(errors).toEqual([]);
    for (const name of ['ao-bypass', 'ao-off', 'ao-on', 'ao-map', 'ao-transparent-mask', 'ao-transparent-lit', 'ao-main-bypass', 'ao-main-off', 'ao-main-on', 'ao-main-direct-off', 'ao-main-direct-on', 'direct-off', 'direct-on']) {
      await page.locator('#' + name).screenshot({ path: info.outputPath('ar08-' + name + '.png') });
    }
  } finally {
    await info.attach('ar08-gtao-witness', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null,
      requested: 'webgpu', result, errors, environment: 'synthetic software CI; not playable or physical hardware' }), contentType: 'application/json' });
    await page.close();
    await server.close();
  }
});
