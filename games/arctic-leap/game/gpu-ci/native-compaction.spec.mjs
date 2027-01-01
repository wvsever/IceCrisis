import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

if (process.env.GPU_CI_BACKEND === 'webgpu') test('AR-11 native compaction preserves ordered GPU-produced visibility', async ({ browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const page = await browser.newPage(), errors = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/native-compaction.html');
    await page.waitForFunction(() => window.nativeCompactionResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.nativeCompactionResult);
    expect(result.status, JSON.stringify(result)).toBe('executed');
    expect(result.actual).toBe('webgpu');
    expect(result.validation).toBeNull();
    expect(result.errors).toEqual([]);
    expect(errors).toEqual([]);
    const synthetic = result.cases.filter(c => c.name.startsWith('synthetic-'));
    expect(synthetic).toHaveLength(42);
    for (const n of [0, 1, 63, 64, 65, 131, 4097]) {
      const cases = synthetic.filter(c => c.n === n);
      expect(cases.map(c => c.count)).toEqual([n, 0, Math.ceil(n / 3), Number(n > 0), Math.ceil(n / 3), n]);
    }
    expect(synthetic.some(c => c.indexed)).toBe(true);
    expect(synthetic.some(c => !c.indexed)).toBe(true);
    const particles = result.cases.filter(c => c.name === 'particle-chain');
    expect(particles.map(c => c.count)).toEqual([65, 0, 22, 1, 0, 65]);
    const pack = result.cases.filter(c => c.name === 'pack-chain');
    expect(pack.length).toBeGreaterThan(1);
    expect(pack.some(c => c.count > 0)).toBe(true);
    expect(pack.some(c => c.count < c.n)).toBe(true);
    for (const c of result.cases) {
      expect(c.exact, JSON.stringify(c)).toBe(true);
      expect(c.inputExact, JSON.stringify(c)).toBe(true);
      expect(c.ordered, JSON.stringify(c)).toBe(true);
      expect(c.rasterExact, JSON.stringify(c)).toBe(true);
    }
    const lod = result.lodCases;
    expect(lod.filter(c => c.name === 'lod-synthetic-0').map(c => [c.near, c.far])).toEqual(Array(8).fill([0, 0]));
    expect(lod.filter(c => c.name === 'lod-synthetic-1').map(c => [c.near, c.far])).toEqual([
      [1, 0], [1, 0], [0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [0, 1],
    ]);
    const packLod = lod.filter(c => c.name === 'lod-pack');
    expect(packLod).toHaveLength(6);
    expect(packLod.some(c => c.near > 0)).toBe(true);
    expect(packLod.some(c => c.far > 0)).toBe(true);
    for (const c of lod) {
      expect(c.partition, JSON.stringify(c)).toBe(true);
      expect(c.policy, JSON.stringify(c)).toBe(true);
      expect(c.near + c.far).toBe(c.visible);
    }
    expect(result.snapshot).toMatchObject({ reservedBytes: 0, resourceCount: 0, uncapturedErrors: 0 });
  } finally {
    const path = info.outputPath('ar11-native-compaction.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested: 'webgpu',
      browser: browser.version(), environment: 'software CI; stable indices, indirect raster output and logical allocations, not hardware GPU timing', result, errors }, null, 2));
    await page.close();
    await server.close();
  }
});
