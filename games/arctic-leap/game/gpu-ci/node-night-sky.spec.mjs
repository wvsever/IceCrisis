import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('VQ-07 node night sky responds to explicit time and celestial visibility', async ({ page }, info) => {
  const outDir = await mkdtemp(join(tmpdir(), 'arctic-night-'));
  let server;
  try {
    await build({ configFile: false, resolve: { dedupe: ['three'] }, publicDir: false, base: '/', build: { outDir, target: 'es2022',
      rollupOptions: { input: resolve('gpu-ci/fixtures/node-night-sky.html') } } });
    server = await preview({ configFile: false, publicDir: false, base: '/', build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/node-night-sky.html?backend=' + requested);
    await page.waitForFunction(() => window.nightStatus !== undefined);
    const status = await page.evaluate(() => window.nightStatus);
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(requested);
    const frames = [];
    try {
      for (const [seconds, intensity] of [[0, 1], [0, 0], [45, 1], [0, 1]]) {
        const frame = await page.evaluate(([t, s]) => window.drawNight(t, s), [seconds, intensity]);
        expect(frame.actual).toBe(requested);
        expect(frame.draws).toBeGreaterThan(0);
        expect(Number.isFinite(frame.cpuSubmissionMs)).toBe(true);
        frames.push(frame);
        await page.locator('canvas').screenshot({ path: info.outputPath('night-' + frames.length + '.png') });
      }
      const changed = (a, b) => a.pixels.reduce((n, v, i) => n + (v !== b.pixels[i] ? 1 : 0), 0);
      expect(changed(frames[0], frames[1])).toBeGreaterThan(0);
      expect(changed(frames[0], frames[2])).toBeGreaterThan(0);
      expect(changed(frames[0], frames[3])).toBe(0);
      const moon = await page.evaluate(() => window.sampleMoon());
      expect(moon.actual).toBe(requested);
      expect(moon.coreMin).toBeGreaterThan(0);
      expect(moon.coreMax - moon.coreMin, 'visible lunar surface variation').toBeGreaterThan(5);
      expect(moon.outsideMax, 'no disc radiance outside angular rim').toBeLessThanOrEqual(2);
      await page.locator('canvas').screenshot({ path: info.outputPath('night-moon-disc.png') });
      await info.attach('wg04-moon-evidence', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested,
        ...moon, environment: 'magnified synthetic angular-disc readback; not playable qualification' }), contentType: 'application/json' });
      const fill = await page.evaluate(() => window.sampleNightFill());
      expect(fill.actual).toBe(requested);
      expect(fill.castsShadow).toBe(false);
      expect(fill.samples).toHaveLength(3);
      expect(fill.samples[0].intensity).toBe(0);
      expect(fill.samples[1].intensity).toBeGreaterThan(0);
      expect(fill.samples[1].total).toBeGreaterThan(fill.samples[0].total);
      expect(fill.samples[2]).toEqual(fill.samples[0]);
      await page.locator('canvas').screenshot({ path: info.outputPath('night-global-fill.png') });
      await info.attach('wg04-night-fill-evidence', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested,
        ...fill, environment: 'synthetic software CI fixture; not playable qualification' }), contentType: 'application/json' });
      await info.attach('vq07-night-evidence', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested,
        frames: frames.map(({ pixels, ...report }) => report), changedChannels: [changed(frames[0], frames[1]), changed(frames[0], frames[2])],
        environment: 'synthetic software CI fixture; not hardware qualification' }), contentType: 'application/json' });
    } finally { await page.evaluate(() => window.disposeNight()); }
    expect(errors).toEqual([]);
  } finally {
    try { if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve())); }
    finally { await rm(outDir, { recursive: true, force: true }); }
  }
});
