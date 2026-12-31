import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

if (process.env.GPU_CI_BACKEND === 'webgpu') test('AR-11 native frustum masks conservatively match the CPU hierarchy', async ({ browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const page = await browser.newPage(), errors = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/native-frustum.html');
    await page.waitForFunction(() => window.nativeFrustumResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.nativeFrustumResult);
    expect(result.status, JSON.stringify(result)).toBe('executed');
    expect(result.actual).toBe('webgpu');
    expect(result.validation).toBeNull();
    expect(result.errors).toEqual([]);
    expect(errors).toEqual([]);
    expect(result.cases.filter(c => c.name === 'synthetic')).toHaveLength(6);
    expect(result.cases.filter(c => c.name === 'pack').length).toBeGreaterThan(0);
    expect(result.cases.some(c => c.actual < 131 && c.name === 'synthetic')).toBe(true);
    for (const c of result.cases) {
      expect(c.missing, JSON.stringify(c)).toEqual([]);
      expect(c.farExtra, JSON.stringify(c)).toEqual([]);
      expect(c.invalid).toBe(0);
    }
    expect(result.emptyNoDispatch).toBe(true);
    expect(result.snapshot).toMatchObject({ reservedBytes: 0, resourceCount: 0, uncapturedErrors: 0 });
  } finally {
    const path = info.outputPath('ar11-native-frustum.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested: 'webgpu',
      browser: browser.version(), environment: 'software CI; masks and logical allocations, not hardware GPU timing', result, errors }, null, 2));
    await page.close();
    await server.close();
  }
});
