import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('distant iceberg node material renders all quality variants on requested backend', async ({ page, browser }, info) => {
  const outDir = await mkdtemp(join(tmpdir(), 'arctic-bergs-'));
  let server;
  try {
    await build({ configFile: false, publicDir: false, base: '/', build: {
      outDir, target: 'es2022', rollupOptions: { input: resolve('gpu-ci/fixtures/far-berg-node.html') },
    } });
    server = await preview({ configFile: false, publicDir: false, base: '/', build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
    const origin = 'http://127.0.0.1:' + address.port, errors = [], external = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    await page.goto(origin + '/gpu-ci/fixtures/far-berg-node.html?backend=' + requested);
    await page.waitForFunction(() => window.bergResult !== undefined);
    const status = await page.evaluate(() => window.bergResult);
    await info.attach('backend-status', { body: JSON.stringify(status), contentType: 'application/json' });
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(requested);
    const frames = [];
    for (const [quality, distance] of [['low', 180], ['medium', 180], ['high', 180], ['high', 400], ['high', 180]]) {
      const report = await page.evaluate(([q, d]) => window.drawBergs(q, d), [quality, distance]);
      expect(report.actual).toBe(requested);
      expect(report.expectedTriangles).toBeGreaterThan(0);
      expect(report.submitted).toBe(report.expectedTriangles);
      expect(report.draws).toBeGreaterThan(0);
      expect(report.triangles).toBeGreaterThanOrEqual(report.submitted);
      expect(report.distinctColors).toBeGreaterThan(1);
      frames.push(report);
      await page.locator('canvas').screenshot({ path: info.outputPath('bergs-' + frames.length + '.png') });
    }
    expect(frames[4]).toEqual(frames[2]);
    await page.evaluate(() => window.disposeBergs());
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]); expect(external).toEqual([]);
    await info.attach('far-berg-evidence', { body: JSON.stringify({ head: process.env.HEAD_SHA, browser: browser.version(), environment: 'software CI synthetic fixture', frames }, null, 2), contentType: 'application/json' });
  } finally {
    try { if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve())); }
    finally { await rm(outDir, { recursive: true, force: true }); }
  }
});
