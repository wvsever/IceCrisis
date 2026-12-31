import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('GPU-06 daylight and numeric cloud transmission on actual requested backend', async ({ page, browser }, info) => {
  const outDir = await mkdtemp(join(tmpdir(), 'arctic-daylight-'));
  let server;
  try {
    expect(['webgpu', 'webgl2']).toContain(requested);
    expect(process.env.HEAD_SHA).toMatch(/^[a-f0-9]{40}$/);
    await build({ configFile: false, resolve: { dedupe: ['three'] }, publicDir: false, base: '/', build: {
      outDir, target: 'es2022', rollupOptions: { input: resolve('e2e/fixtures/gpu06-daylight.html') },
    } });
    server = await preview({ configFile: false, publicDir: false, base: '/', build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
    const origin = 'http://127.0.0.1:' + address.port;
    const errors = [], external = [], failedResources = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text() + ' @ ' + m.location().url); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    page.on('response', response => { if (response.status() >= 400) failedResources.push(response.status() + ' ' + response.url()); });
    const fixtureBackend = requested === 'webgpu' ? 'webgpu' : 'webgl';
    await page.goto(origin + '/e2e/fixtures/gpu06-daylight.html?backend=' + fixtureBackend + '&capture=readback');
    await page.waitForFunction(() => window.daylightStatus !== undefined);
    const status = await page.evaluate(() => window.daylightStatus);
    // Unlike the ordinary browser suite, no unavailable/skipped or fallback result is acceptable.
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(fixtureBackend);
    const frames = [], captures = [];
    try {
      for (const mode of ['combined', 'direct-only', 'environment-only', 'no-shadows', 'no-haze', 'no-layered-clouds', 'sunward']) {
        const frame = await page.evaluate(mode => window.drawDaylight(mode), mode);
        expect(frame.actual).toBe(fixtureBackend);
        expect(frame.draws).toBeGreaterThan(0);
        expect(frame.triangles).toBeGreaterThan(0);
        expect(frame.readback, mode + ' readback').not.toBeNull();
        expect(frame.readback.distinctColors, mode + ' distinct colors').toBeGreaterThan(16);
        expect(frame.readback.changedPixels, mode + ' pixels changed vs combined')[mode === 'combined' ? 'toBe' : 'toBeGreaterThan'](0);
        frames.push({ ...frame, actual: requested });
        console.log('GPU-06 readback mode:', JSON.stringify({ mode, ...frame.readback }));
        captures.push(await page.locator('#daylight-capture').screenshot({ path: info.outputPath('daylight-' + mode + '.png') }));
      }
      for (const [i, capture] of captures.slice(1).entries()) expect(capture.equals(captures[0]), frames[i + 1].mode + ' screenshot matches combined').toBe(false);
      const filter = await page.evaluate(() => window.sampleShadowFilter());
      expect(filter.radius).toBeCloseTo(1.5, 12);
      expect(filter.footprint).toBeCloseTo(0.046875, 12);
      expect(filter.narrow.distinctColors).toBeGreaterThan(16);
      expect(filter.calibrated.changedPixels, 'PCF filter radius visibly affects actual frame').toBeGreaterThan(0);
      expect(filter.draws[0]).toBe(filter.draws[1]);
      expect(filter.triangles[0]).toBe(filter.triangles[1]);
      await page.locator('#daylight-capture').screenshot({ path: info.outputPath('daylight-calibrated-shadow.png') });
      console.log('GPU-06 metric shadow filter:', JSON.stringify(filter));
      const overcastFilter = await page.evaluate(() => window.sampleOvercastShadowFilter());
      expect(overcastFilter.baseRadius).toBeCloseTo(1.5, 12);
      expect(overcastFilter.radius).toBeCloseTo(2.25, 12);
      expect(overcastFilter.footprint).toBeCloseTo(0.0703125, 12);
      expect(overcastFilter.candidate.changedPixels, 'profile PCF filter visibly affects actual frame').toBeGreaterThan(0);
      expect(overcastFilter.draws[0]).toBe(overcastFilter.draws[1]);
      expect(overcastFilter.triangles[0]).toBe(overcastFilter.triangles[1]);
      await page.locator('#daylight-capture').screenshot({ path: info.outputPath('daylight-overcast-filter-only.png') });
      const stability = await page.evaluate(() => window.sampleShadowStability());
      expect(stability.initial.distinctColors).toBeGreaterThan(16);
      expect(stability.initial.changedPixels).toBe(0);
      // One RGBA8 code allows negligible rounding differences, not visible
      // changes in a shadow edge. Check the actual moving-caster control too.
      expect(stability.subTexel.maxChannelDelta, 'sub-texel shadow stability').toBeLessThanOrEqual(1);
      expect(stability.movingCaster.changedPixels, 'moving-caster positive control').toBeGreaterThan(0);
      expect(stability.movingCaster.maxChannelDelta).toBeGreaterThan(1);
      expect(stability.restored.maxChannelDelta, 'restored scene').toBeLessThanOrEqual(1);
      console.log('GPU-06 rendered shadow stability:', JSON.stringify(stability));
      const samples = await page.evaluate(() => window.sampleCloudTransmission());
      expect(samples.map(s => s.opacities)).toEqual([[0, 0, 0], [0.6, 0.5, 0.25], [0.2, 1, 0.3]]);
      for (const sample of samples) {
        expect(sample.pixel).toHaveLength(4);
        expect(Math.abs(sample.pixel[0] - Math.round(sample.reference * 255))).toBeLessThanOrEqual(2);
        expect(sample.pixel[1]).toBeLessThanOrEqual(2);
        expect(sample.pixel[2]).toBeLessThanOrEqual(2);
        expect(sample.pixel[3]).toBeGreaterThanOrEqual(253);
      }
      expect(await page.evaluate(() => window.daylightGpuErrors)).toEqual([]);
      const evidence = { head: process.env.HEAD_SHA, requested, actual: requested, status: 'verified',
        browser: browser.version(), frames, samples, stability, filter, overcastFilter, environment: 'software CI synthetic lighting, not physical hardware or playable qualification' };
      await info.attach('gpu06-lighting-witness', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' });
      console.log('GPU-06 strict lighting witness:', JSON.stringify(evidence));
    } finally {
      await page.evaluate(() => { window.disposeDaylight(); window.disposeDaylight(); });
    }
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    expect(failedResources).toEqual([]);
  } finally {
    try {
      if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
    } finally { await rm(outDir, { recursive: true, force: true }); }
  }
});
