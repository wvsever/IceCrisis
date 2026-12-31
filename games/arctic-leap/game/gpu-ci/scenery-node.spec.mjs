import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('painted panorama and near-iceberg slush render on the actual requested backend', async ({ page, browser }, info) => {
  const outDir = await mkdtemp(join(tmpdir(), 'arctic-scenery-'));
  let server;
  try {
    await build({ configFile: false, resolve: { dedupe: ['three'] }, publicDir: false, base: '/', build: {
      outDir, target: 'es2022', rollupOptions: { input: resolve('gpu-ci/fixtures/scenery-node.html') },
    } });
    server = await preview({ configFile: false, publicDir: false, base: '/', build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
    const origin = 'http://127.0.0.1:' + address.port, errors = [], external = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    await page.goto(origin + '/gpu-ci/fixtures/scenery-node.html?backend=' + requested);
    await page.waitForFunction(() => window.sceneryResult !== undefined);
    const status = await page.evaluate(() => window.sceneryResult);
    await info.attach('backend-status', { body: JSON.stringify(status), contentType: 'application/json' });
    expect(status.status, status.reason).toBe('ready'); expect(status.actual).toBe(requested);
    const frames = [];
    for (const profile of ['daylight', 'aurora']) {
      const current = [];
      for (const [mode, time] of [['baseline', 0], ['node', 0], ['slush', 0], ['slush', 12], ['slush', 0]]) {
        const report = await page.evaluate(([p, m, t]) => window.drawScenery(p, m, t), [profile, mode, time]);
        expect(report.actual).toBe(requested); expect(report.draws).toBeGreaterThan(0);
        expect(report.triangles).toBeGreaterThan(0); expect(report.distinctColors).toBeGreaterThan(1);
        current.push(report); frames.push(report);
        await page.locator('canvas').screenshot({ path: info.outputPath('scenery-' + frames.length + '.png') });
      }
      // The baseline is the ordinary basic material on the SAME node renderer.
      expect(current[1].digest).toBe(current[0].digest);
      expect(current[2].digest).not.toBe(current[1].digest);
      expect(current[3].digest).not.toBe(current[2].digest);
      expect(current[4]).toEqual(current[2]);
    }
    expect(frames[0].digest).not.toBe(frames[5].digest);
    await page.evaluate(() => window.disposeScenery());
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]); expect(external).toEqual([]);
    await info.attach('scenery-node-evidence', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested, browser: browser.version(), frames, errors, external, environment: 'software CI, isolated scenery fixture' }, null, 2), contentType: 'application/json' });
  } finally {
    try { if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve())); }
    finally { await rm(outDir, { recursive: true, force: true }); }
  }
});
