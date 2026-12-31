import { chromium, expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const backend = process.env.GPU_CI_BACKEND;
test('GPU-05 actual-backend material fixture and authored floe comparison', async ({}, info) => {
  // Build once before launching Chromium. A live Vite module graph can
  // invalidate the document and its WebGPU instance; static preview has
  // neither HMR nor runtime dependency optimization.
  const outDir = await mkdtemp(join(tmpdir(), 'arctic-ice-material-'));
  let server;
  const errors = [], external = [], measurements = [];
  let status, browser, page, navigations = 0;
  // The preceding native capability test deliberately destroys devices. Use a
  // fresh browser process, retaining the exact matrix launch arguments.
  const { channel, launchOptions, viewport } = info.project.use;
  try {
    await build({
      configFile: false, resolve: { dedupe: ['three'] },
      base: '/',
      build: {
        outDir, target: 'es2022',
        rollupOptions: { input: resolve('gpu-ci/fixtures/ice-material.html') },
      },
    });
    server = await preview({
      configFile: false, base: '/',
      build: { outDir },
      preview: { host: '127.0.0.1', port: 0, strictPort: true },
    });
    browser = await chromium.launch({ ...launchOptions, channel });
    page = await browser.newPage({ viewport });
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    const origin = 'http://127.0.0.1:' + address.port;
    page.on('response', response => { if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url()); });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', request => {
      const url = new URL(request.url());
      if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(request.url());
    });
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
    await page.goto(origin + '/gpu-ci/fixtures/ice-material.html?backend=' + backend);
    await page.waitForFunction(() => window.iceStatus !== undefined);
    status = await page.evaluate(() => window.iceStatus);
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(backend);
    const images = new Map(), receipts = new Map();
    for (const [kind, detail, distance, variant = 'full', features = {}, pressure = 'none', seeded = 123, waterline = null, lighting = 'standard'] of [
      ['proxy', 'authored', 4], ['proxy', 'low', 4], ['proxy', 'medium', 4], ['proxy', 'high', 4],
      ['model', 'authored', 6], ['model', 'high', 6], ['model', 'low', 12],
      ['proxy', 'high', 4, 'no-optics', { iceOptics: false }],
      ['proxy', 'high', 4, 'no-crystals', { crystalDetail: false }],
      ['proxy', 'high', 16],
      ['proxy', 'high', 16, 'no-crystals', { crystalDetail: false }],
      ['pressure', 'high', 4],
      ['pressure', 'high', 4, 'no-powder-diffusion', { powderDiffusion: false }],
      ['pressure', 'high', 4, 'grazing', {}, 'none', 123, null, 'grazing'],
      ['pressure', 'high', 4, 'grazing-no-powder-diffusion', { powderDiffusion: false }, 'none', 123, null, 'grazing'],
      ['pressure', 'high', 4, 'legacy-dry-snow', { wetSnowResponse: false }],
      ['pressure', 'high', 4, 'paw', {}, 'paw'],
      ['pressure', 'high', 4, 'paw-no-compression', { contactCompression: false }, 'paw'],
      ['pressure', 'high', 4, 'other-level', {}, 'other-level'],
      ['pressure', 'high', 4, 'other-level-no-compression', { contactCompression: false }, 'other-level'],
      ['pressure', 'high', 4, 'body', {}, 'body'],
      ['pressure', 'high', 4, 'body-no-compression', { contactCompression: false }, 'body'],
      ['pressure', 'high', 4, 'released'],
      ...['drifted', 'swept', 'soiled', 'washed'].flatMap(history => [
        ['history', 'low', 7, history, {}, 'none', status.historySeeds[history]],
        ['history', 'low', 7, history + '-neutral', { floeHistory: false }, 'none', status.historySeeds[history]],
      ]),
      ['history', 'low', 7, 'legacy-wet-snow', { wetSnowResponse: false }, 'none', status.historySeeds.washed],
      ['waterline', 'low', 4, 'wet-start', {}, 'none', 123, { time: 0 }],
      ['waterline', 'low', 4, 'wet-later', {}, 'none', 123, { time: 1.7, reuse: true }],
      ['waterline', 'low', 4, 'wet-reset', {}, 'none', 123, { time: 0, reuse: true }],
      ['waterline', 'low', 4, 'dry-start', { waterlineWetness: false }, 'none', 123, { time: 0 }],
      ['waterline', 'low', 4, 'dry-later', { waterlineWetness: false }, 'none', 123, { time: 1.7, reuse: true }],
      // A fresh ablation must follow the dry-start/dry-later reuse pair.
      ['waterline', 'low', 4, 'legacy-strata', { waterlineWetness: false, filteredStrata: false }, 'none', 123, { time: 0 }],
      ['waterline', 'low', 4, 'raised-wet', {}, 'none', 123, { time: 0, elevation: 0.8 }],
      ['waterline', 'low', 4, 'raised-dry', { waterlineWetness: false }, 'none', 123, { time: 0, elevation: 0.8 }],
      ['waterline', 'low', 4, 'bare-wall', { waterlineWetness: false }, 'none', 123, { time: 0, wallOnly: true }],
      ['waterline', 'low', 4, 'bare-wall-no-powder-diffusion', { waterlineWetness: false, powderDiffusion: false }, 'none', 123, { time: 0, wallOnly: true }],
      ['waterline', 'low', 4, 'legacy-rim', { waterlineWetness: false, rimOpticalPath: false }, 'none', 123, { time: 0, wallOnly: true }],
      ['waterline', 'low', 4, 'thin-rim', { waterlineWetness: false }, 'none', 123, { time: 0, wallOnly: true, rimScale: 0.35 }],
      ['waterline', 'low', 4, 'thin-rim-legacy', { waterlineWetness: false, rimOpticalPath: false }, 'none', 123, { time: 0, wallOnly: true, rimScale: 0.35 }],
    ]) {
      const settings = { kind, detail, distance, seeded, features, pressure, waterline, lighting };
      const result = await page.evaluate(s => window.drawIce(s), settings);
      measurements.push(result);
      expect(result.actual).toBe(backend);
      expect(result.draws).toBeGreaterThan(0);
      expect(result.triangles).toBeGreaterThan(0);
      expect(result.submissions.every(n => Number.isFinite(n) && n >= 0)).toBe(true);
      expect(result.pixelHash).toMatch(/^[a-f0-9]{64}$/);
      const name = kind + '-' + detail + '-' + distance + (variant === 'full' ? '' : '-' + variant);
      receipts.set(name, result);
      const image = await page.locator('canvas').screenshot({ path: info.outputPath(name + '.png') });
      images.set(name, image);
    }
    // Negative control: merely attaching a material without changing the frame is not a pass.
    expect(images.get('proxy-authored-4').equals(images.get('proxy-high-4'))).toBe(false);
    expect(images.get('model-authored-6').equals(images.get('model-high-6'))).toBe(false);
    // Same geometry, camera and seed: each near-field feature must independently change real pixels.
    const near = receipts.get('proxy-high-4');
    const far = receipts.get('proxy-high-16');
    for (const variant of ['no-optics', 'no-crystals']) {
      const control = receipts.get('proxy-high-4-' + variant);
      expect(control.pixelHash, variant + ' must change near-field pixels').not.toBe(near.pixelHash);
      expect(control.draws).toBe(near.draws);
      expect(control.triangles).toBe(near.triangles);
    }
    expect(far.pixelHash, 'crystal highlights must vanish beyond 10 m').toBe(receipts.get('proxy-high-16-no-crystals').pixelHash);
    // Compression is distinguishable from the pre-existing AO because each
    // pair has identical contact depth, position, camera and geometry.
    const untouched = receipts.get('pressure-high-4');
    // Powder diffusion must affect dry snow under both illumination angles,
    // with no topology changes. A horizontal camera sees only vertical
    // ice faces, on which the snow mask and new response must be zero.
    for (const [active, disabled] of [
      ['pressure-high-4', 'pressure-high-4-no-powder-diffusion'],
      ['pressure-high-4-grazing', 'pressure-high-4-grazing-no-powder-diffusion'],
    ]) {
      const a = receipts.get(active), b = receipts.get(disabled);
      expect(a.lighting).toBe(b.lighting);
      expect(a.pixelHash, active + ' must respond to powder diffusion').not.toBe(b.pixelHash);
      expect(a.draws).toBe(b.draws);
      expect(a.triangles).toBe(b.triangles);
    }
    const wall = receipts.get('waterline-low-4-bare-wall');
    const wallDisabled = receipts.get('waterline-low-4-bare-wall-no-powder-diffusion');
    expect(wall.pixelHash, 'vertical bare ice must be invariant').toBe(wallDisabled.pixelHash);
    expect(wall.draws).toBe(wallDisabled.draws);
    expect(wall.triangles).toBe(wallDisabled.triangles);
    const paw = receipts.get('pressure-high-4-paw');
    const without = receipts.get('pressure-high-4-paw-no-compression');
    expect(paw.pixelHash, 'paw compression must change near-field pixels').not.toBe(without.pixelHash);
    expect(without.pixelHash, 'existing contact AO must respond to the pressure stimulus').not.toBe(untouched.pixelHash);
    expect(paw.draws).toBe(untouched.draws);
    expect(paw.triangles).toBe(untouched.triangles);
    for (const variant of ['other-level', 'body']) {
      expect(receipts.get('pressure-high-4-' + variant).pixelHash, variant + ' must not compress snow')
        .toBe(receipts.get('pressure-high-4-' + variant + '-no-compression').pixelHash);
    }
    expect(receipts.get('pressure-high-4-other-level').pixelHash, 'contact on another level must not shade snow').toBe(untouched.pixelHash);
    expect(receipts.get('pressure-high-4-body').pixelHash, 'supported body contact must shade without compression').not.toBe(untouched.pixelHash);
    expect(receipts.get('pressure-high-4-released').pixelHash, 'released paw must restore untouched snow').toBe(untouched.pixelHash);
    // Each history is compared to the same seed, view, geometry and quality.
    for (const history of ['drifted', 'swept', 'soiled', 'washed']) {
      const active = receipts.get('history-low-7-' + history);
      const neutral = receipts.get('history-low-7-' + history + '-neutral');
      expect(active.history).toBe(history);
      expect(neutral.history).toBe(history);
      expect(active.pixelHash, history + ' must change actual rendered pixels').not.toBe(neutral.pixelHash);
      expect(active.draws).toBe(neutral.draws);
      expect(active.triangles).toBe(neutral.triangles);
    }
    expect(new Set(['drifted', 'swept', 'soiled', 'washed'].map(history => receipts.get('history-low-7-' + history).pixelHash)).size).toBe(4);
    // Wet-snow optical response changes washed snow but not a neutral dry
    // coupon. This isolates the new response from the existing wash history.
    const washedSnow = receipts.get('history-low-7-washed');
    const legacyWetSnow = receipts.get('history-low-7-legacy-wet-snow');
    expect(washedSnow.pixelHash, 'wet snow response must affect rendered pixels').not.toBe(legacyWetSnow.pixelHash);
    expect(washedSnow.draws).toBe(legacyWetSnow.draws);
    expect(washedSnow.triangles).toBe(legacyWetSnow.triangles);
    expect(receipts.get('pressure-high-4-legacy-dry-snow').pixelHash, 'dry snow must remain invariant').toBe(untouched.pixelHash);
    // Same material instance follows the shared wave clock and can rewind
    // deterministically. Disabled and above-water controls must be invariant.
    const water = variant => receipts.get('waterline-low-4-' + variant);
    // Compare each rim envelope at identical geometry, view and illumination.
    // These controls establish real optical influence, not physical accuracy.
    for (const [active, disabled] of [['bare-wall', 'legacy-rim'], ['thin-rim', 'thin-rim-legacy']]) {
      expect(water(active).pixelHash, active + ' must respond to intrinsic rim optics').not.toBe(water(disabled).pixelHash);
      expect(water(active).draws).toBe(water(disabled).draws);
      expect(water(active).triangles).toBe(water(disabled).triangles);
    }
    expect(water('wet-start').pixelHash, 'waterline wetness must change pixels').not.toBe(water('dry-start').pixelHash);
    expect(water('wet-later').pixelHash, 'live wave clock must move the wet band').not.toBe(water('wet-start').pixelHash);
    expect(water('wet-reset').pixelHash).toBe(water('wet-start').pixelHash);
    // AR-06: isolate the strata change on steep ice with no moving wetness.
    // The exact same seeded geometry and illumination must render differently.
    expect(water('legacy-strata').pixelHash, 'refined strata must affect actual ice pixels').not.toBe(water('dry-start').pixelHash);
    expect(water('legacy-strata').draws).toBe(water('dry-start').draws);
    expect(water('legacy-strata').triangles).toBe(water('dry-start').triangles);
    expect(water('dry-later').pixelHash).toBe(water('dry-start').pixelHash);
    expect(water('raised-wet').pixelHash, 'dry ice above the wave band must be unaffected').toBe(water('raised-dry').pixelHash);
    for (const variant of ['wet-later', 'wet-reset', 'dry-start', 'dry-later', 'raised-wet', 'raised-dry']) {
      expect(water(variant).draws).toBe(water('wet-start').draws);
      expect(water(variant).triangles).toBe(water('wet-start').triangles);
    }
    expect(measurements[0].triangles).toBe(measurements[3].triangles);
    expect(measurements[4].triangles).toBe(measurements[5].triangles);
    expect(navigations, 'Fixture document must not reload during GPU qualification').toBe(1);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
    await page.evaluate(() => { window.disposeIce(); window.disposeIce(); });
    await expect(page.locator('canvas')).toHaveCount(0);
  } finally {
    const report = info.outputPath('ice-material.json');
    await mkdir(dirname(report), { recursive: true });
    await writeFile(report, JSON.stringify({
      head: process.env.HEAD_SHA ?? null, browser: browser?.version() ?? null, requested: backend, status,
      environment: 'software CI, isolated material fixture, not playable scene or physical performance',
      measurements, errors, external, navigations, fixtureDelivery: 'prebuilt-static-preview',
    }, null, 2));
    try {
      await browser?.close();
    } finally {
      try {
        if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    }
  }
});
