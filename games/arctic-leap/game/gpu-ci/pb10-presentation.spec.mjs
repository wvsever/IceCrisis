import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { writeFile } from 'node:fs/promises';
import { reviewHead, reviewBearSelection } from '../e2e/pb10-node.mjs';
import { sha256 } from '../e2e/runtime-evidence.mjs';
import { BEAR_REVIEW_LIGHTS, bearReviewLight } from '../src/rendering/bear-presentation-light.ts';
import { REVIEW_ABLATIONS, REVIEW_PATCHES, reviewComponents, reviewSnowCoverage, reviewWetCoat } from '../src/rendering/bear-presentation-diagnostics.ts';

test('PB-10 authored bear lighting on actual requested node backend', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const requested = process.env.GPU_CI_BACKEND, head = reviewHead();
  expect(['webgpu', 'webgl2']).toContain(requested);
  const selection = await reviewBearSelection(head);
  const staged = selection.identity.stage === 'DEV';
  const server = await createServer({ plugins: selection.plugins, server: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Missing PB-10 fixture address');
    const origin = 'http://127.0.0.1:' + address.port;
    const errors = [], external = [], failedResources = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    page.on('response', r => { if (r.status() >= 400) failedResources.push(r.status() + ' ' + r.url()); });
    const assetNames = ['polar-bear-cub.glb', 'polar-bear-cub.levels'];
    const pending = assetNames.map(name => page.waitForResponse(r => r.url() === origin + '/models/' + name));
    await page.goto(origin + '/e2e/fixtures/pb10-presentation.html?backend=' + requested + (staged ? '&stage=DEV' : ''));
    const assets = await Promise.all(pending.map(async (response, i) => {
      const r = await response, name = assetNames[i];
      expect(r.ok()).toBe(true);
      const bytes = await r.body(), digest = sha256(bytes);
      expect(digest).toBe(await selection.assetSha256(name));
      return { name, bytes: bytes.length, sha256: digest };
    }));
    await page.waitForFunction(() => window.pb10Status !== undefined, undefined, { timeout: 120_000 });
    const status = await page.evaluate(() => window.pb10Status);
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(requested);
    // Group by profile to reuse PMREM generation; preserve all baseline cases.
    const cases = BEAR_REVIEW_LIGHTS.flatMap(profile => [
      { profile, variant: 'dry' },
      ...(profile === 'neutral' ? [{ profile, variant: 'hidden' }] : []),
      ...(profile === 'daylight' ? ['no-bounce','wet',...REVIEW_ABLATIONS,'snow-rich','snow-rich-wet'].map(variant => ({profile,variant})) : []),
      ...(profile === 'golden-hour' ? [{profile,variant:'snow-rich'}] : []),
      ...(staged && profile === 'polar-night' ? [{profile,variant:'gameplay-exposure'}] : []),
    ]);
    const frames = [], snowComparisons = [];
    try {
      for (const item of cases) {
        const f = await page.evaluate(({ profile, variant }) => window.pb10Draw(profile, variant), item);
        const first = frames[0] ?? f;
        expect(f.backend).toBe(requested);
        expect(f.stage).toBe(selection.identity.stage);
        for (const key of ['camera','projection','quality','pose','width','height']) expect(f[key]).toEqual(first[key]);
        expect(f.profile).toBe(item.profile);
        expect(f.variant).toBe(item.variant);
        const exposureMode = item.variant === 'gameplay-exposure' ? 'gameplay-night' : 'fixed';
        expect(f.exposureMode).toBe(exposureMode);
        expect(f.exposure).toBe(bearReviewLight(item.profile, exposureMode).exposure);
        expect(f.calls).toBeGreaterThan(0);
        expect(f.triangles).toBeGreaterThan(0);
        expect(f.coat.shellLayers).toBeGreaterThan(0);
        expect(f.readback.bytes).toBe(f.width * f.height * 4);
        expect(f.readback.distinctColors).toBeGreaterThan(1);
        expect(f.readback.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(f.readback.nativeSha256).toMatch(/^[a-f0-9]{64}$/);
        expect(f.readback.nativeOrigin).toBe(requested === 'webgl2' ? 'bottom-left' : 'top-left');
        expect(f.readback.displayOrigin).toBe('top-left');
        if (item.profile === 'neutral' && item.variant === 'hidden') {
          const {top,bottom} = f.readback.orientationProbe;
          expect(top.reduce((a,b)=>a+b,0), 'Dark background must be above the snow plane').toBeLessThan(bottom.reduce((a,b)=>a+b,0));
        }
        const components = reviewComponents(item.variant);
        expect(f.components).toEqual(components);
        expect(f.environmentIntensity).toBe(components.sky ? 1 : 0);
        if (!components.direct) expect(f.sun.intensity).toBe(0);
        if (!components.bounce) expect(f.bounce.strength).toBe(0);
        expect(f.bounce.snowCoverage).toBe(reviewSnowCoverage(item.variant));
        expect(f.wetCoat).toBe(reviewWetCoat(item.variant));
        expect(f.readback.patches.map(p => [p.name,p.sampleCount])).toEqual(staged ? [] : REVIEW_PATCHES.map(p => [p.name,p.width*p.height]));
        for (const patch of f.readback.patches) {
          expect(patch.rgbMean).toHaveLength(3);
          expect([...patch.rgbMean, patch.lumaMean, patch.lumaP10, patch.lumaP90].every(v => Number.isFinite(v) && v >= 0 && v <= 255)).toBe(true);
          expect(patch.lumaP90).toBeGreaterThanOrEqual(patch.lumaP10);
          expect(patch.whiteEndpoint).toBeLessThanOrEqual(patch.sampleCount);
        }
        const file = item.profile + '-' + item.variant + '.png';
        const path = info.outputPath(file);
        const png = await page.locator('#pb10-capture').screenshot({ path, scale: 'css' });
        await info.attach(file, { path, contentType: 'image/png' });
        frames.push({ ...f, file, pngSha256: sha256(png) });
      }
      const digest = (profile, variant) => frames.find(f => f.profile === profile && f.variant === variant).readback.sha256;
      if (staged) {
        const a = frames.find(f => f.profile === 'polar-night' && f.variant === 'dry');
        const b = frames.find(f => f.profile === 'polar-night' && f.variant === 'gameplay-exposure');
        for (const key of ['sun','environmentIntensity','components','bounce','wetCoat','coat','calls','triangles']) expect(b[key]).toEqual(a[key]);
        expect(b.exposure).toBeGreaterThan(a.exposure);
        expect(b.readback.sha256).not.toBe(a.readback.sha256);
        // Catch stale/captured exposure uniforms without changing the saved baseline.
        const restored = await page.evaluate(() => window.pb10Draw('polar-night', 'dry'));
        expect(restored.exposureMode).toBe('fixed');
        expect(restored.exposure).toBe(a.exposure);
        expect(restored.readback.sha256).toBe(a.readback.sha256);
      }
      expect(digest('neutral','dry')).not.toBe(digest('neutral','hidden'));
      expect(digest('daylight','dry')).not.toBe(digest('daylight','no-bounce'));
      expect(digest('daylight','dry')).not.toBe(digest('daylight','wet'));
      for (const variant of REVIEW_ABLATIONS) expect(digest('daylight',variant)).not.toBe(digest('daylight','dry'));
      expect(new Set(['direct-only','sky-only','bounce-only'].map(v => digest('daylight',v))).size).toBe(3);
      expect(new Set(frames.filter(f => f.variant === 'dry').map(f => f.readback.sha256)).size).toBe(BEAR_REVIEW_LIGHTS.length);
      for (const [profile, baseline, candidate] of [
        ['daylight','dry','snow-rich'], ['daylight','wet','snow-rich-wet'], ['golden-hour','dry','snow-rich'],
      ]) {
        const a = frames.find(f => f.profile === profile && f.variant === baseline);
        const b = frames.find(f => f.profile === profile && f.variant === candidate);
        expect(a.bounce.strength).toBe(1);
        expect(b.bounce.strength).toBe(1.5);
        for (const key of ['sun','environmentIntensity','components','wetCoat','coat']) expect(b[key]).toEqual(a[key]);
        expect(b.bounce.ground).toEqual(a.bounce.ground);
        expect(b.readback.sha256).not.toBe(a.readback.sha256);
        const patches = b.readback.patches.map((p,i) => ({
          name:p.name, baseline:a.readback.patches[i], candidate:p,
          lumaDelta:p.lumaMean-a.readback.patches[i].lumaMean,
        }));
        // A stronger reflected-snow input must visibly contribute to at least
        // one of the reviewed regions. No minimum artistic brightness target.
        if (!staged) expect(patches.some(p => p.lumaDelta > 0)).toBe(true);
        snowComparisons.push({profile,baseline,candidate,patches});
      }
    } finally { await page.evaluate(() => { window.pb10Dispose(); window.pb10Dispose(); }); }
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    expect(failedResources).toEqual([]);
    const receipt = JSON.stringify({ head, requested, actual: status.actual,
      status: 'rendered', model: selection.identity, browser: browser.version(), assets, frames, snowComparisons, errors, external, failedResources,
      scope: 'exact-source controlled authored model fixture; not production build or physical GPU qualification; DEV regions require manual review' }, null, 2);
    if (staged) await writeFile(info.outputPath('pb10-node-presentation.json'), receipt + '\n');
    await info.attach('pb10-node-presentation', { body: receipt, contentType: 'application/json' });
  } finally { await server.close(); }
});
