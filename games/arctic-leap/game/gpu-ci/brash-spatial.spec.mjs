import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

const requested = process.env.GPU_CI_BACKEND;
test('spatial brash node material renders on actual requested backend', async ({ page, browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    await server.listen();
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
      expect(report.triangles).toBe(report.candidate.triangles);
      expect(report.bytes.instances).toBe(24 * 19 * 4);
      frames.push(report);
      await page.locator('canvas').screenshot({ path: info.outputPath('brash-' + frames.length + '.png') });
    }
    expect(frames[2]).toEqual(frames[0]);
    expect(await page.evaluate(() => window.disposeBrash())).toEqual({ geometry: 0, instances: 0, total: 0 });
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    await info.attach('brash-evidence', { body: JSON.stringify({ head: process.env.HEAD_SHA, browser: browser.version(), environment: 'software CI synthetic fixture', frames }, null, 2), contentType: 'application/json' });
  } finally { await server.close(); }
});
