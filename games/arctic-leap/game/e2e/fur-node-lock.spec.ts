import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
interface LockResult { status: string; actual?: string; reason?: string }
interface LockMeasurement { actual: string; profile: string; triangles: number; draws: number }
declare global {
  interface Window {
    lockResult?: LockResult;
    drawLock?: (profile: string) => Promise<LockMeasurement>;
    disposeLock?: () => void;
  }
}
for (const backend of ['webgl', 'webgpu']) {
  test('synthetic node fur lock and shadow: ' + backend, async ({ page }, info) => {
    const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto('http://127.0.0.1:' + address.port + '/e2e/fixtures/fur-node-lock.html?backend=' + backend);
      await page.waitForFunction(() => window.lockResult !== undefined);
      const status = await page.evaluate(() => window.lockResult!);
      await info.attach('backend-status', { body: JSON.stringify(status), contentType: 'application/json' });
      test.skip(backend === 'webgpu' && status.status === 'unavailable', status.reason);
      expect(status.status, status.reason).toBe('ready');
      expect(status.actual).toBe(backend);
      const results: LockMeasurement[] = [], captures: Uint8Array[] = [];
      for (const profile of ['dry', 'wet', 'rotated', 'no-lock', 'no-shadow', 'lock-snow', 'lock-wet', 'lock-wet-snow']) {
        const measurement = await page.evaluate(profile => window.drawLock!(profile), profile);
        expect(measurement.actual).toBe(backend);
        expect(measurement.triangles).toBeGreaterThan(0);
        expect(measurement.draws).toBeGreaterThan(0);
        results.push(measurement);
        captures.push(await page.locator('canvas').screenshot({ path: info.outputPath('node-lock-' + profile + '.png') }));
      }
      for (const image of captures.slice(1)) expect(image.length === captures[0]!.length && image.every((byte, i) => byte === captures[0]![i])).toBe(false);
      const wetLock = captures[results.findIndex(x => x.profile === 'lock-wet')]!;
      const wetSnowLock = captures[results.findIndex(x => x.profile === 'lock-wet-snow')]!;
      // Full wetness suppresses retained powder; the dry lock-snow control
      // must differ from dry in the existing distinct-image assertions.
      expect(wetLock.length).toBe(wetSnowLock.length);
      expect(wetLock.every((byte, i) => byte === wetSnowLock[i])).toBe(true);
      expect(results.find(x => x.profile === 'dry')!.triangles).toBeGreaterThan(results.find(x => x.profile === 'no-lock')!.triangles);
      await info.attach('synthetic-lock-measurements', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
      await page.evaluate(() => window.disposeLock!());
      expect(errors).toEqual([]);
    } finally { await server.close(); }
  });
}
