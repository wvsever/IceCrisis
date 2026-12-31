import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

if (process.env.GPU_CI_BACKEND === 'webgpu') test('AR-03 native regional guides match the deterministic CPU reference', async ({ browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const page = await browser.newPage(), errors = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/fur-motion-compute.html');
    await page.waitForFunction(() => window.furMotionComputeResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.furMotionComputeResult);
    expect(result.status, JSON.stringify(result)).toBe('executed');
    expect(result.actual).toBe('webgpu');
    expect(result.validation).toBeNull();
    expect(result.errors).toEqual([]);
    expect(errors).toEqual([]);
    expect(result.comparisons.map(c => c.tick)).toEqual([60, 90, 150, 210, 360, 360]);
    for (const c of result.comparisons) {
      expect(c.actual).toHaveLength(16);
      expect(c.actual.every(Number.isFinite)).toBe(true);
      expect(c.maxError).toBeLessThan(0.0001);
      expect(Math.hypot(...c.actual.slice(0, 2))).toBeLessThanOrEqual(0.180001);
      expect(Math.hypot(...c.actual.slice(4, 6))).toBeLessThanOrEqual(0.180001);
    }
    expect(result.duplicateRejected).toBe(true);
    expect(result.gapRejected).toBe(true);
    expect(result.snapshot).toMatchObject({ reservedBytes: 128, resourceCount: 2, tslDispatches: 570, uncapturedErrors: 0 });
  } finally {
    const path = info.outputPath('ar03-native-fur-guides.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested: 'webgpu',
      browser: browser.version(), environment: 'software CI; logical allocations, not hardware GPU timing', result, errors }, null, 2));
    await page.close();
    await server.close();
  }
});
