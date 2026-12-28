import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

interface Measurement {
  version: string; view: string; triangles: number; vertices: number; geometryBytes: number;
  drawCalls: number; renderedTriangles: number; modelTextures: number; rendererTextures: number; subjectPixels: number;
}
declare global {
  interface Window {
    proxyCompare?: (version: string, view: string) => Measurement;
    proxyDispose?: () => void;
  }
}

// Review-only Vite page: not part of dist or a canonical asset.
test('proxy front, side, rear and gameplay-distance comparison', async ({ page }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/bear-proxy.html`);
    await page.waitForFunction(() => typeof window.proxyCompare === 'function');
    const results: Measurement[] = [];
    for (const view of ['front', 'side', 'rear', 'gameplay-distance']) {
      const pair: Measurement[] = [];
      for (const version of ['before', 'after']) {
        const measured = await page.evaluate(({ version, view }) => window.proxyCompare!(version, view), { version, view });
        expect(measured.subjectPixels).toBeGreaterThan(100);
        expect(measured.drawCalls).toBe(7);
        expect(measured.renderedTriangles).toBe(measured.triangles);
        expect(measured.modelTextures).toBe(0);
        pair.push(measured);
        await page.screenshot({ path: info.outputPath(`proxy-${view}-${version}.png`) });
      }
      expect(pair[1]!.triangles).toBeLessThan(pair[0]!.triangles);
      expect(pair[1]!.geometryBytes).toBeLessThan(pair[0]!.geometryBytes);
      expect(pair[1]!.rendererTextures).toBe(pair[0]!.rendererTextures);
      results.push(...pair);
    }
    await info.attach('proxy-comparison', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
    console.log('proxy comparison:', JSON.stringify(results));
    await page.evaluate(() => window.proxyDispose!());
    expect(errors).toEqual([]);
  } finally { await server.close(); }
});
