import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

if (process.env.GPU_CI_BACKEND === 'webgpu') test('AR-01 native TSL and indirect compute execute on the admitted device', async ({ browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const page = await browser.newPage();
  const errors = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/native-compute.html');
    await page.waitForFunction(() => window.nativeComputeResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.nativeComputeResult);
    expect(result.status, JSON.stringify(result)).toBe('executed');
    expect(result.actual).toBe('webgpu');
    expect(result.native).toEqual([17, 20, 23, 26]);
    expect(result.tsl).toEqual([7, 11, 15, 19]);
    expect(result.validation).toBeNull();
    expect(result.errors).toEqual([]);
    expect(errors).toEqual([]);
    expect(result.beforeRelease).toMatchObject({ reservedBytes: 76, peakReservedBytes: 76, submissions: 1, tslDispatches: 2, uncapturedErrors: 0 });
    expect(result.afterRelease).toMatchObject({ reservedBytes: 16, resourceCount: 1 });
    expect(result.afterLoss).toMatchObject({ phase: 'lost', reservedBytes: 0, resourceCount: 0 });
    expect(result.staleRejected).toBe(true);
    expect(result.replacementDevice).toBe(true);
    expect(result.replacement).toMatchObject({ phase: 'ready', reservedBytes: 0, resourceCount: 0 });
    expect(result.fallbackCompute).toBe(false);
  } finally {
    const path = info.outputPath('ar01-native-compute.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested: 'webgpu',
      browser: browser.version(), environment: 'software CI; CPU submit time and logical reservations, not GPU timings or VRAM', result, errors }, null, 2));
    await page.close();
    await server.close();
  }
});
