import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
interface CanonicalResult { status: string; actual?: string; reason?: string; glbSha256?: string; derivativeSha256?: string; clips?: string[] }
interface CanonicalFrame { actual: string; name: string; time: number; duration: number; draws: number; triangles: number; layers: number; lockCount: number; lockGeometryBytes: number; shellGeometryBytes: number; lockTriangles: number; lockLevels: number[] }
declare global {
  interface Window {
    canonicalCoat?: CanonicalResult;
    drawCanonicalCoat?: (name: string) => Promise<CanonicalFrame>;
    restoreCanonicalCoat?: () => boolean;
    disposeCanonicalCoat?: () => void;
  }
}
for (const backend of ['webgl', 'webgpu']) {
  test('canonical polar bear node coat: ' + backend, async ({ page }, info) => {
    test.setTimeout(180_000);
    const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      const origin = 'http://127.0.0.1:' + address.port;
      await page.goto(origin + '/e2e/fixtures/fur-node-canonical.html?backend=' + backend);
      await page.waitForFunction(() => window.canonicalCoat !== undefined, undefined, { timeout: 90_000 });
      const status = await page.evaluate(() => window.canonicalCoat!);
      await info.attach('backend-status', { body: JSON.stringify(status), contentType: 'application/json' });
      test.skip(backend === 'webgpu' && status.status === 'unavailable', status.reason);
      expect(status.status, status.reason).toBe('ready');
      expect(status.actual).toBe(backend);
      expect(status.glbSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(status.derivativeSha256).toMatch(/^[a-f0-9]{64}$/);
      const frames: CanonicalFrame[] = [], captures: Uint8Array[] = [];
      for (const name of ['walk','crouch','launch','catch','land','swim','climb']) {
        const frame = await page.evaluate(name => window.drawCanonicalCoat!(name), name);
        expect(frame.actual).toBe(backend);
        expect(frame.time).toBeCloseTo(frame.duration * 0.45);
        for (const value of [frame.draws, frame.triangles, frame.layers, frame.lockCount, frame.lockGeometryBytes, frame.shellGeometryBytes, frame.lockTriangles]) expect(value).toBeGreaterThan(0);
        expect(frame.lockLevels).toHaveLength(frame.lockCount);
        expect(frame.lockLevels.every(n => Number.isInteger(n) && n >= 1)).toBe(true);
        frames.push(frame);
        captures.push(await page.locator('canvas').screenshot({ path: info.outputPath('canonical-' + name + '.png') }));
      }
      for (const image of captures.slice(1)) expect(image.length === captures[0]!.length && image.every((byte, i) => byte === captures[0]![i])).toBe(false);
      const walk = frames.find(f => f.name === 'walk')!, swim = frames.find(f => f.name === 'swim')!, climb = frames.find(f => f.name === 'climb')!;
      expect(swim.lockTriangles).toBeLessThanOrEqual(walk.lockTriangles);
      if (walk.lockLevels.some(n => n > 1)) expect(swim.lockTriangles).toBeLessThan(walk.lockTriangles);
      expect(climb.lockTriangles).toBe(walk.lockTriangles);
      expect(await page.evaluate(() => window.restoreCanonicalCoat!())).toBe(true);
      await info.attach('canonical-coat-receipt', { body: JSON.stringify({ status, frames, restored: true }, null, 2), contentType: 'application/json' });
      await page.evaluate(() => window.disposeCanonicalCoat!());
      expect(errors).toEqual([]);
    } finally { await server.close(); }
  });
}
