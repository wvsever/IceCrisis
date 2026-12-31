import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

if (process.env.GPU_CI_BACKEND === 'webgpu') test('AR-03 native compute storage directly deforms AR-02 ribbons', async ({ browser }, info) => {
  const server = await createServer({ server: { host:'127.0.0.1', port:0, strictPort:true } });
  const page = await browser.newPage(), errors = [], frames = [];
  const dry = { alpha:1, strength:1, wetness:0, waterline:0, snow:0 };
  let status;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/strand-dynamics.html');
    await page.waitForFunction(() => window.dynamicsStatus !== undefined);
    status = await page.evaluate(() => window.dynamicsStatus);
    expect(status.status, status.reason).toBe('ready');
    expect(status.actual).toBe('webgpu');
    const capture = async (name, input = dry, count = 5000) => {
      const frame = await page.evaluate(({ input, count }) => window.drawDynamics(input, count), { input, count });
      const path = info.outputPath(name + '.png');
      await page.locator('canvas').screenshot({ path });
      frames.push({ ...frame, name, sha256: createHash('sha256').update(await readFile(path)).digest('hex') });
      return frame.hash;
    };
    const baseline = await capture('ar03-rest');
    await page.evaluate(() => window.advanceGuides(60, 1));
    const bent = await capture('ar03-wind');
    expect(bent).not.toBe(baseline);
    expect(await capture('ar03-wind-repeat')).toBe(bent);
    expect(await capture('ar03-motion-disabled', { ...dry, strength:0 })).toBe(baseline);
    await page.evaluate(() => window.advanceGuides(61, -1));
    expect(await capture('ar03-previous-endpoint', { ...dry, alpha:0 })).toBe(bent);
    const current = await capture('ar03-current-endpoint');
    expect(current).not.toBe(bent);
    expect(await capture('ar03-wet', { ...dry, wetness:1, waterline:1 })).not.toBe(current);
    expect(await capture('ar03-dry-restored')).toBe(current);
    await capture('ar03-reduced-prefix', dry, 1250);
    expect(await capture('ar03-full-restored')).toBe(current);
    const final = frames.at(-1);
    expect(final.compute).toMatchObject({ reservedBytes:64, resourceCount:1, tslDispatches:61, uncapturedErrors:0 });
    expect(frames[8].logicalRibbonBytes).toBe(final.logicalRibbonBytes);
    expect(frames[8].triangles).toBe(final.triangles - 3750 * 8);
    expect(errors).toEqual([]);
    await page.evaluate(() => window.disposeDynamics());
  } finally {
    await writeFile(info.outputPath('ar03-strand-dynamics.json'), JSON.stringify({ head:process.env.HEAD_SHA ?? null,
      requested:'webgpu', status, frames, errors, environment:'synthetic rest-space groom; software CI; no Frost, GPU timing or physical VRAM claim' }, null, 2));
    await page.close(); await server.close();
  }
});
