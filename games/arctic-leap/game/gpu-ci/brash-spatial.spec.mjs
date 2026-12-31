import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('spatial brash node material renders on actual requested backend', async ({ page, browser }, info) => {
  // Bundle before navigation: development-server reloads must not disrupt GPU devices.
  const outDir = await mkdtemp(join(tmpdir(), 'arctic-brash-'));
  let server;
  try {
    await build({ configFile: false, resolve: { dedupe: ['three'] }, publicDir: false, base: '/', build: {
      outDir, target: 'es2022', rollupOptions: { input: resolve('gpu-ci/fixtures/brash-spatial.html') },
    } });
    server = await preview({ configFile: false, publicDir: false, base: '/', build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
    const errors = [], external = [], origin = 'http://127.0.0.1:' + address.port;
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    await page.goto(origin + '/gpu-ci/fixtures/brash-spatial.html?backend=' + requested);
    await page.waitForFunction(() => window.brashResult !== undefined);
    const status = await page.evaluate(() => window.brashResult);
    await info.attach('backend-status', { body: JSON.stringify(status), contentType: 'application/json' });
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(requested);
    const frames = [];
    for (const time of [0, 12, 0]) {
      const report = await page.evaluate(t => window.drawBrash(t), time);
      expect(report.actual).toBe(requested);
      expect(report.draws).toBeGreaterThan(0);
      expect(report.triangles).toBeGreaterThan(0);
      expect(report.candidate.instances).toBeGreaterThan(0);
      expect(report.candidate.instances).toBeLessThan(report.totalInstances);
      expect(report.submitted).toEqual(report.candidate);
      // The canvas output pass may contribute exactly one extra draw/triangle.
      // Keep raw renderer totals as evidence; never count them as brash geometry.
      const outputDraws = report.draws - report.submitted.batches;
      expect([0, 1]).toContain(outputDraws);
      expect(report.triangles - report.submitted.triangles).toBe(outputDraws);
      expect(report.bytes.instances).toBe(24 * 19 * 4);
      frames.push(report);
      await page.locator('canvas').screenshot({ path: info.outputPath('brash-' + frames.length + '.png') });
    }
    expect(frames[2]).toEqual(frames[0]);
    expect(await page.evaluate(() => window.disposeBrash())).toEqual({ geometry: 0, instances: 0, total: 0 });
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    await info.attach('brash-evidence', { body: JSON.stringify({ head: process.env.HEAD_SHA, browser: browser.version(), environment: 'software CI synthetic fixture', frames }, null, 2), contentType: 'application/json' });
  } finally {
    try {
      if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
    } finally { await rm(outDir, { recursive: true, force: true }); }
  }
});
