import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { execFileSync } from 'node:child_process';
import { reviewHead, reviewAssetSha256 } from '../e2e/pb10-node.mjs';
import { sha256 } from '../e2e/runtime-evidence.mjs';
import { PB09_TEST, PB09_WITNESS, PB09_SCOPE, pb09Cases, validPb09Receipt } from './pb09-receipt-contract.mjs';

// An independent live Fur witness, not the older NodeBearCoat or PB-10
// environment-lighting ablations. Native software lanes must never skip.
test(PB09_TEST, async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const requested = process.env.GPU_CI_BACKEND, head = reviewHead();
  expect(['webgpu', 'webgl2']).toContain(requested);
  // Read the exact commit object, including in a game-only sparse checkout (#598).
  const register = execFileSync('git', ['show', head + ':games/arctic-leap/docs/owner-approved-models.md'], { encoding: 'utf8' });
  const approved = register.match(/\| `polar-bear-cub\.glb` \| `([a-f0-9]{64})` \|/)?.[1];
  expect(approved, 'registered owner-approved hash').toBeTruthy();
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Missing PB-09 fixture address');
    const origin = 'http://127.0.0.1:' + address.port;
    const errors = [], external = [], failedResources = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    page.on('response', r => { if (r.status() >= 400) failedResources.push(r.status() + ' ' + r.url()); });
    await page.goto(origin + '/e2e/fixtures/pb09-registered.html?backend=' + requested);
    await page.waitForFunction(() => window.pb09RegisteredStatus !== undefined, undefined, { timeout: 120_000 });
    const status = await page.evaluate(() => window.pb09RegisteredStatus);
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe(requested);
    expect(status.glbSha256).toBe(approved);
    const identity = { approvedGlbSha256: approved, localGlbSha256: await reviewAssetSha256('polar-bear-cub.glb'),
      localLevelsSha256: await reviewAssetSha256('polar-bear-cub.levels') };
    expect(status.glbSha256).toBe(identity.localGlbSha256);
    expect(status.levelsSha256).toBe(identity.localLevelsSha256);
    expect(status.locks).toBeGreaterThan(0);
    expect(status.clips).toContain('walk');
    const cases = pb09Cases;
    const frames = [];
    try {
      for (const item of cases) {
        const f = await page.evaluate(item => window.pb09RegisteredDraw(item), item);
        expect(f.actual).toBe(requested);
        expect(f.name).toBe(item.name);
        expect(f.poseTime).toBeCloseTo(f.duration * item.phase);
        expect(f.locks).toBe(status.locks);
        expect(f.shellLayers).toBeGreaterThan(0);
        expect(f.shellLayers).toBeLessThanOrEqual(f.shellBudget);
        expect(f.draws).toBeGreaterThan(0);
        expect(f.triangles).toBeGreaterThan(0);
        expect(f.readback.bytes).toBe(f.width * f.height * 4);
        expect(f.readback.distinctColors).toBeGreaterThan(2);
        expect(f.readback.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(Number.isFinite(f.submissionMs)).toBe(true);
        expect(f.completedMs).toBeGreaterThanOrEqual(f.submissionMs);
        if (item.compare) {
          expect(f.comparison.reference).toBe(item.compare);
          expect(Number.isFinite(f.comparison.meanAbsoluteRgb)).toBe(true);
          if (item.name === 'close-repeat') {
            // Bounded same-state repeat drift; this is not a motion flicker threshold.
            expect(f.comparison.meanAbsoluteRgb).toBeLessThanOrEqual(1);
            expect(f.draws).toBe(frames[0].draws);
            expect(f.triangles).toBe(frames[0].triangles);
          } else expect(f.comparison.changedPixels).toBeGreaterThan(0);
        }
        const file = item.name + '.png', path = info.outputPath(file);
        const png = await page.locator('#pb09-registered').screenshot({ path, scale: 'css' });
        await info.attach(file, { path, contentType: 'image/png' });
        frames.push({ ...f, file, pngSha256: sha256(png) });
      }
      const close = frames.find(f => f.name === 'close-dry'), far = frames.find(f => f.name === 'far-dry');
      expect(far.meters).toBeGreaterThan(close.meters);
      expect(far.shellLayers).toBeLessThanOrEqual(close.shellLayers);
      expect(far.triangles).toBeLessThanOrEqual(close.triangles);
    } finally { await page.evaluate(() => { window.pb09RegisteredDispose(); window.pb09RegisteredDispose(); }); }
    await expect(page.locator('#pb09-registered')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    expect(failedResources).toEqual([]);
    const receipt = { head, requested, actual: status.actual, status: 'rendered', browser: browser.version(),
      asset: status, identity, frames, errors, external, failedResources, scope: PB09_SCOPE };
    expect(validPb09Receipt(receipt, head, requested), 'complete PB-09 receipt').toBe(true);
    await info.attach(PB09_WITNESS, { body: JSON.stringify(receipt, null, 2), contentType: 'application/json' });
  } finally { await server.close(); }
});
