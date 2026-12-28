import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

interface Measurement {
  profile: string; frames: number; subjectPixels: number; nearWhitePixels: number;
  drawCalls: number; triangles: number; estimatedStrandBytes: number;
  frameMs: { p50: number; p95: number; p99: number };
}
declare global {
  interface Window {
    furReady?: boolean;
    furVerification?: (profile: string, count: number) => Promise<Measurement>;
    furDispose?: () => void;
  }
}

// CI has no approved bear: exercise the real shader on an explicitly synthetic skin.
// The fixture is served from Vite's development server and is not in the release build.
test('fur material renders under five fixed illumination and camera conditions', async ({ page }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/fur-material.html?quality=medium`);
    await page.waitForFunction(() => window.furReady === true && typeof window.furVerification === 'function' && typeof window.furDispose === 'function');
    const results: Measurement[] = [];
    for (const profile of ['daylight', 'backlit', 'overcast', 'golden', 'gameplay']) {
      const result = await page.evaluate(profile => {
        if (!window.furVerification) throw Error('Fur verification fixture is not initialized');
        return window.furVerification(profile, 12);
      }, profile);
      expect(result.subjectPixels).toBeGreaterThan(100);
      expect(result.nearWhitePixels).toBeLessThan(result.subjectPixels);
      expect(result.drawCalls).toBeGreaterThanOrEqual(2);
      expect(result.triangles).toBeGreaterThan(0);
      expect(result.estimatedStrandBytes).toBeGreaterThan(0);
      expect(result.frameMs.p99).toBeGreaterThanOrEqual(result.frameMs.p50);
      results.push(result);
      await page.screenshot({ path: info.outputPath(`fur-${profile}.png`) });
    }
    await info.attach('synthetic-fur-measurements', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
    await page.evaluate(() => {
      if (!window.furDispose) throw Error('Fur verification fixture cannot be disposed');
      window.furDispose();
    });
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
