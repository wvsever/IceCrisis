import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('GPU-04 actual-backend ocean node draws change with presentation time and quality', async ({ page, browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const errors = [], external = [], measurements = [];
  let status;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    const origin = 'http://127.0.0.1:' + address.port;
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text() + ' @ ' + m.location().url); });
    page.on('request', request => {
      const u = new URL(request.url());
      if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== origin) external.push(request.url());
    });
    await page.goto(origin + '/gpu-ci/fixtures/ocean-wave.html?backend=' + requested);
    await page.waitForFunction(() => window.oceanStatus !== undefined);
    status = await page.evaluate(() => window.oceanStatus);
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(requested);
    const images = [];
    for (const [quality, time, distance] of [
      ['low', 1, 5], ['high', 1, 5], ['high', 1.7, 5], ['high', 1, 5], ['medium', 1, 30],
    ]) {
      const result = await page.evaluate(s => window.drawOcean(s), { quality, time, distance });
      measurements.push(result);
      expect(result.actual).toBe(requested);
      expect(result.draws, JSON.stringify(result)).toBeGreaterThan(0);
      expect(result.triangles).toBeGreaterThan(0);
      expect(result.distinctColors).toBeGreaterThan(16);
      images.push(await page.locator('#ocean-capture').screenshot({ path: info.outputPath('ocean-' + images.length + '.png') }));
    }
    expect(images[0].equals(images[1])).toBe(false);
    expect(images[1].equals(images[2])).toBe(false);
    expect(images[1].equals(images[3])).toBe(true);
    expect(measurements[0].triangles).toBe(measurements[1].triangles);
    const section = { x: 0, z: 0, radiusX: 2.2, radiusZ: 3.2, yaw: 0.4, depth: 0.4, strength: 1 };
    const opticalImages = [];
    for (const ice of [null, section, { ...section, depth: 3 }, { ...section, x: 3, yaw: 1.2 }, null]) {
      const result = await page.evaluate(s => window.drawOcean(s), { quality: 'low', time: 1, distance: 5, optics: true, section: ice });
      measurements.push(result);
      expect(result.actual).toBe(requested);
      expect(result.draws).toBeGreaterThan(0);
      expect(result.distinctColors).toBeGreaterThan(16);
      opticalImages.push(await page.locator('#ocean-capture').screenshot({ path: info.outputPath('optics-' + opticalImages.length + '.png') }));
    }
    expect(opticalImages[0].equals(opticalImages[1])).toBe(false);
    expect(opticalImages[1].equals(opticalImages[2])).toBe(false);
    expect(opticalImages[1].equals(opticalImages[3])).toBe(false);
    expect(opticalImages[0].equals(opticalImages[4])).toBe(true);
    const reflectionImages = [];
    for (const [quality, mirrorX] of [['low', null], ['low', 0], ['medium', null], ['medium', 0], ['medium', 3], ['medium', 0], ['high', 0]]) {
      const result = await page.evaluate(s => window.drawOcean(s), { quality, time: 1, distance: 5, mirrorX });
      measurements.push(result);
      expect(result.actual).toBe(requested);
      expect(result.draws).toBeGreaterThan(0);
      expect(result.distinctColors).toBeGreaterThan(16);
      const enabled = quality !== 'low' && mirrorX !== null;
      expect(result.reflectionPasses).toBe(enabled ? 1 : 0);
      expect(result.reflectionDimensions).toEqual(enabled ? quality === 'medium' ? [120, 80] : [240, 160] : null);
      reflectionImages.push(await page.locator('#ocean-capture').screenshot({ path: info.outputPath('reflection-' + reflectionImages.length + '.png') }));
    }
    expect(reflectionImages[0].equals(reflectionImages[1])).toBe(true);
    expect(reflectionImages[2].equals(reflectionImages[3])).toBe(false);
    expect(reflectionImages[3].equals(reflectionImages[4])).toBe(false);
    expect(reflectionImages[3].equals(reflectionImages[5])).toBe(true);
    const edge = { model: 'ice-floe-a', x: 0, z: 0, yaw: 0.3, strength: 1 };
    const edgeImages = [];
    for (const edges of [[], [edge], [{ ...edge, x: 1.8, yaw: 1.2 }], [{ ...edge, model: 'ice-floe-b' }], [], [edge]]) {
      const result = await page.evaluate(s => window.drawOcean(s), { quality: 'low', time: 1, distance: 5, edgeShading: true, edges });
      measurements.push(result);
      expect(result.actual).toBe(requested);
      expect(result.draws).toBeGreaterThan(0);
      expect(result.distinctColors).toBeGreaterThan(16);
      expect(result.reflectionPasses).toBe(0);
      edgeImages.push(await page.locator('#ocean-capture').screenshot({ path: info.outputPath('ice-edge-' + edgeImages.length + '.png') }));
    }
    expect(edgeImages[0].equals(edgeImages[1])).toBe(false);
    expect(edgeImages[1].equals(edgeImages[2])).toBe(false);
    expect(edgeImages[1].equals(edgeImages[3])).toBe(false);
    expect(edgeImages[0].equals(edgeImages[4])).toBe(true);
    expect(edgeImages[1].equals(edgeImages[5])).toBe(true);
    await page.evaluate(() => { window.disposeOcean(); window.disposeOcean(); });
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  } finally {
    const report = info.outputPath('ocean-wave.json');
    await mkdir(dirname(report), { recursive: true });
    await writeFile(report, JSON.stringify({ head: process.env.HEAD_SHA ?? null, browser: browser.version(),
      requested, status, measurements, errors, external,
      environment: 'software CI, isolated node ocean, not integrated gameplay or hardware performance' }, null, 2));
    await server.close();
  }
});
