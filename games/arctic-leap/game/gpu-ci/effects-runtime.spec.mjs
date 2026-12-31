import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('GPU-07 all pooled effect passes render on the actual requested backend', async ({ page, browser }, info) => {
  const outDir = await mkdtemp(join(tmpdir(), 'arctic-effects-'));
  let server, status;
  const errors = [], external = [], frames = [], nativeSnowfallFrames = [], nativeBurstFrames = [], nativeWeatherFrames = [];
  try {
    await build({ configFile: false, resolve: { dedupe: ['three'] }, publicDir: false, base: '/', build: {
      outDir, target: 'es2022', rollupOptions: { input: resolve('gpu-ci/fixtures/effects-runtime.html') },
    } });
    server = await preview({ configFile: false, publicDir: false, base: '/', build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Missing fixture address');
    const origin = 'http://127.0.0.1:' + address.port;
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    await page.goto(origin + '/gpu-ci/fixtures/effects-runtime.html?backend=' + requested);
    await page.waitForFunction(() => window.effectsStatus !== undefined);
    status = await page.evaluate(() => window.effectsStatus);
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(requested);
    const draw = async (pass, time, name, phase = 0, fullCapacity = false) => {
      const result = await page.evaluate(({ pass, time, phase, fullCapacity }) => window.drawEffects(pass, time, phase, fullCapacity), { pass, time, phase, fullCapacity });
      // Only comparable shared-pool frames belong in the cross-backend projection.
      // Preserve native-only captures in the same exact-head witness separately.
      (result.nativeWeather ? nativeWeatherFrames : result.nativeBursts ? nativeBurstFrames : result.nativeSnowfall === null ? frames : nativeSnowfallFrames).push(result);
      expect(result.actual).toBe(requested);
      expect(result.draws, JSON.stringify(result)).toBeGreaterThan(0);
      expect(result.changed, JSON.stringify(result)).toBeGreaterThan(0);
      await page.locator('#effects-capture').screenshot({ path: info.outputPath(name + '.png') });
      return result;
    };
    for (const pass of ['prints', 'foam', 'air', 'snowfall']) await draw(pass, 1.55, pass);
    const first = await draw('all', 1.55, 'all-initial');
    const paused = await draw('all', 1.55, 'all-paused');
    expect(paused.hash).toBe(first.hash);
    expect(paused.alive).toEqual(first.alive);
    const full = await draw('all', 1.55, 'all-full-capacity-control', 0, true);
    expect(full.hash).toBe(first.hash);
    expect(full.alive).toEqual(first.alive);
    expect(first.submittedInstances).toBeLessThan(full.submittedInstances);
    expect(first.triangles).toBeLessThan(full.triangles);
    expect(first.draws).toBe(full.draws);
    const later = await draw('all', 1.85, 'all-later');
    expect(later.hash).not.toBe(first.hash);
    await page.evaluate(() => window.replayEffects());
    const restarted = await draw('all', 1.55, 'all-reset');
    expect(restarted.hash).toBe(first.hash);
    expect(restarted.alive).toEqual(first.alive);
    await page.evaluate(() => window.recreateEffects());
    const recreated = await draw('all', 1.55, 'all-recreated');
    expect(recreated.hash).toBe(first.hash);
    expect(recreated.alive).toEqual(first.alive);
    // Same wet-coat events, time, camera and seed: only the animation phase changes.
    await page.evaluate(() => window.seedWetEffects());
    const runoff = await draw('air', 5.6, 'wet-runoff');
    await page.evaluate(() => window.seedWetEffects());
    const shake = await draw('air', 5.6, 'wet-shake', 0.6);
    expect(shake.alive.air - runoff.alive.air).toBe(30);
    expect(shake.hash).not.toBe(runoff.hash);
    const pausedShake = await draw('air', 5.6, 'wet-shake-paused', 0.6);
    expect(pausedShake.hash).toBe(shake.hash);
    expect(pausedShake.alive).toEqual(shake.alive);
    await page.evaluate(() => window.seedWetEffects());
    const replayedShake = await draw('air', 5.6, 'wet-shake-reset', 0.6);
    expect(replayedShake.hash).toBe(shake.hash);
    expect(replayedShake.alive).toEqual(shake.alive);
    // AR-10: isolated snow ejection at fixed event time and bounded burst
    // saturation, with exact same-backend replay (not cross-backend pixel equality).
    await page.evaluate(() => window.seedLandingEffects());
    const landing = await draw('air', 0.25, 'ar10-landing-gust');
    expect(landing.alive.air).toBeGreaterThan(0);
    await page.evaluate(() => window.seedLandingEffects());
    const landingReplay = await draw('air', 0.25, 'ar10-landing-replay');
    expect(landingReplay.hash).toBe(landing.hash);
    expect(landingReplay.alive).toEqual(landing.alive);
    await page.evaluate(() => window.seedBurstEffects());
    const burst = await draw('air', 0.35, 'ar10-saturated-burst');
    expect(burst.alive.air).toBe(burst.capacities[2]);
    expect(burst.submittedInstances).toBe(burst.capacities[2]);
    expect(burst.instanceAttributeBytes).toBe(landing.instanceAttributeBytes);
    expect(burst.instanceAttributeBytes).toBeGreaterThan(0);
    if (requested === 'webgpu') {
      const initialized = await page.evaluate(() => window.enableComputeSnowfall());
      expect(initialized).toMatchObject({ resourceCount: 1, reservedBytes: 600 * 16, uncapturedErrors: 0 });
      const nativeSnow = await draw('snowfall', 1.55, 'ar10-compute-snowfall');
      expect(nativeSnow.nativeSnowfall.tslDispatches).toBe(initialized.tslDispatches);
      expect(nativeSnow.submittedInstances).toBe(600);
      const nativePaused = await draw('snowfall', 1.55, 'ar10-compute-paused');
      expect(nativePaused.hash).toBe(nativeSnow.hash);
      expect(nativePaused.nativeSnowfall.tslDispatches).toBe(nativeSnow.nativeSnowfall.tslDispatches);
      const nativeLater = await draw('snowfall', 2.75, 'ar10-compute-later');
      expect(nativeLater.hash).not.toBe(nativeSnow.hash);
      expect(nativeLater.nativeSnowfall.tslDispatches).toBe(nativeSnow.nativeSnowfall.tslDispatches + 1);
      await page.evaluate(() => window.replayEffects());
      const nativeReplay = await draw('snowfall', 1.55, 'ar10-compute-replay');
      expect(nativeReplay.hash).toBe(nativeSnow.hash);
      expect(nativeReplay.nativeSnowfall.reservedBytes).toBe(initialized.reservedBytes);
      expect(nativeReplay.nativeSnowfall.uncapturedErrors).toBe(0);
      await page.evaluate(() => window.recreateEffects());
      const nativeRecreated = await draw('snowfall', 1.55, 'ar10-compute-recreated');
      expect(nativeRecreated.hash).toBe(nativeSnow.hash);
      expect(nativeRecreated.nativeSnowfall.resourceCount).toBe(1);
      const burstInit = await page.evaluate(() => window.enableComputeBursts());
      expect(burstInit).toMatchObject({ resourceCount: 2, reservedBytes: 600 * 16 + 400 * 64, uncapturedErrors: 0 });
      const gpuLanding = await draw('native-burst', 0.25, 'ar10-gpu-landing');
      expect(gpuLanding.nativeBursts).toMatchObject({ capacity: 400, events: 1, emitted: 40, overwritten: 0 });
      expect(gpuLanding.alive.air).toBe(0);
      expect(await page.evaluate(() => window.inspectNativeBursts())).toMatchObject({ occupied: 40, finite: true, bytes: 25600 });
      const gpuPaused = await draw('native-burst', 0.25, 'ar10-gpu-landing-paused');
      expect(gpuPaused.hash).toBe(gpuLanding.hash);
      expect(gpuPaused.nativeSnowfall.tslDispatches).toBe(gpuLanding.nativeSnowfall.tslDispatches);
      await page.evaluate(() => window.seedLandingEffects());
      const gpuReplay = await draw('native-burst', 0.25, 'ar10-gpu-landing-replay');
      expect(gpuReplay.hash).toBe(gpuLanding.hash);
      await page.evaluate(() => window.seedNativeSplash());
      const gpuSplash = await draw('native-burst', 0.3, 'ar10-gpu-splash');
      expect(gpuSplash.nativeBursts).toMatchObject({ events: 1, emitted: 110, overwritten: 0 });
      expect(gpuSplash.alive.air).toBe(0);
      await page.evaluate(() => window.seedNativeSplash(5));
      const gpuSaturated = await draw('native-burst', 0.3, 'ar10-gpu-saturated');
      expect(gpuSaturated.nativeBursts).toMatchObject({ capacity: 400, events: 5, emitted: 550, overwritten: 150, next: 150 });
      expect(gpuSaturated.submittedInstances).toBe(400);
      expect(gpuSaturated.nativeSnowfall.reservedBytes).toBe(burstInit.reservedBytes);
      expect(gpuSaturated.nativeSnowfall.uncapturedErrors).toBe(0);
      expect(await page.evaluate(() => window.inspectNativeBursts())).toMatchObject({ occupied: 400, finite: true, bytes: 25600 });
      await page.evaluate(() => window.seedNativeSplash(0));
      const empty = await page.evaluate(() => window.drawEffects('native-burst', 0.3));
      expect(empty.changed).toBe(0);
      expect(empty.submittedInstances).toBe(0);
      expect(await page.evaluate(() => window.inspectNativeBursts())).toMatchObject({ occupied: 0, allZero: true });
      const weatherInit = await page.evaluate(() => window.enableNativeWeather());
      expect(weatherInit).toMatchObject({ resourceCount: 3, reservedBytes: 600 * 16 + 400 * 64 + 240 * 16, uncapturedErrors: 0 });
      const calm = await draw('snowfall', 1.55, 'ar10-weather-calm');
      await page.evaluate(() => window.setStormSeverity(1));
      const storm = await draw('snowfall', 1.55, 'ar10-weather-storm');
      expect(storm.hash).not.toBe(calm.hash);
      expect(storm.nativeWeather.severity).toBe(1);
      const drift = await draw('spindrift', 1.55, 'ar10-spindrift');
      expect(drift.submittedInstances).toBe(240);
      const support = await page.evaluate(() => window.inspectSpindrift(1.55));
      expect(support).toMatchObject({ outside: 0, finite: true, bytes: 3840 });
      expect(support.active).toBeGreaterThan(0);
      const pausedDrift = await draw('spindrift', 1.55, 'ar10-spindrift-paused');
      expect(pausedDrift.hash).toBe(drift.hash);
      expect(pausedDrift.nativeSnowfall.tslDispatches).toBe(drift.nativeSnowfall.tslDispatches);
      const laterDrift = await draw('spindrift', 2.75, 'ar10-spindrift-later');
      expect(laterDrift.hash).not.toBe(drift.hash);
      await page.evaluate(() => window.replayEffects());
      const replayDrift = await draw('spindrift', 1.55, 'ar10-spindrift-replay');
      expect(replayDrift.hash).toBe(drift.hash);
      expect(replayDrift.nativeSnowfall.reservedBytes).toBe(weatherInit.reservedBytes);
      await page.evaluate(() => window.resetNativeWeather());
      expect(await page.evaluate(() => window.inspectSpindrift(0))).toMatchObject({ active: 0, outside: 0, finite: true });
    } else {
      expect(first.nativeSnowfall).toBeNull();
      await expect(page.evaluate(() => window.enableComputeSnowfall())).rejects.toThrow('Native snowfall requires');
    }
    expect(nativeSnowfallFrames).toHaveLength(requested === 'webgpu' ? 5 : 0);
    expect(nativeBurstFrames).toHaveLength(requested === 'webgpu' ? 5 : 0);
    expect(nativeWeatherFrames).toHaveLength(requested === 'webgpu' ? 6 : 0);
    expect(frames.every(frame => frame.nativeSnowfall === null)).toBe(true);
    await page.evaluate(() => { window.disposeEffects(); window.disposeEffects(); });
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  } finally {
    const report = { head: process.env.HEAD_SHA ?? null, browser: browser.version(), requested, status, frames, nativeSnowfallFrames, nativeBurstFrames, nativeWeatherFrames, errors, external,
      environment: 'software CI, isolated shared Effects runtime, not integrated gameplay or hardware performance' };
    await writeFile(info.outputPath('effects-runtime.json'), JSON.stringify(report, null, 2));
    await info.attach('effects-runtime-witness', { body: JSON.stringify(report), contentType: 'application/json' });
    try {
      if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
    } finally { await rm(outDir, { recursive: true, force: true }); }
  }
});
