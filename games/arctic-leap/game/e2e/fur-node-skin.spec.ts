import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

interface CoatResult { status: string; actual?: string; reason?: string }
interface CoatMeasurement { requested: string; actual: string; profile: string; triangles: number; draws: number; shellLayers: number }
declare global {
  interface Window {
    coatResult?: CoatResult;
    drawCoat?: (profile: string) => Promise<CoatMeasurement>;
    disposeCoat?: () => void;
  }
}

for (const backend of ['webgl', 'webgpu']) {
  test('synthetic node base coat: ' + backend, async ({ page }, info) => {
    const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto('http://127.0.0.1:' + address.port + '/e2e/fixtures/fur-node-skin.html?backend=' + backend);
      await page.waitForFunction(() => window.coatResult !== undefined);
      const status = await page.evaluate(() => window.coatResult!);
      await info.attach('backend-status', { body: JSON.stringify(status), contentType: 'application/json' });
      test.skip(backend === 'webgpu' && status.status === 'unavailable', status.reason);
      expect(status.status, status.reason).toBe('ready');
      expect(status.actual).toBe(backend);
      const measurements: CoatMeasurement[] = [], captures: Uint8Array[] = [];
      for (const profile of ['dry', 'wet', 'wet-directional-baseline', 'snow', 'deformed', 'skin-only', 'skin-baseline', 'reduced']) {
        const measurement = await page.evaluate(profile => window.drawCoat!(profile), profile);
        expect(measurement.actual).toBe(backend);
        expect(measurement.triangles).toBeGreaterThan(0);
        expect(measurement.draws).toBeGreaterThan(0);
        expect(measurement.shellLayers).toBe((profile === 'skin-only' || profile === 'skin-baseline') ? 0 : profile === 'reduced' ? 4 : 12);
        measurements.push(measurement);
        captures.push(await page.locator('canvas').screenshot({ path: info.outputPath('node-coat-' + profile + '.png') }));
      }
      for (const image of captures.slice(1)) expect(image.length === captures[0]!.length && image.every((byte, i) => byte === captures[0]![i])).toBe(false);
      const full = measurements.find(x => x.profile === 'dry')!;
      const skinOnly = measurements.find(x => x.profile === 'skin-only')!;
      const reduced = measurements.find(x => x.profile === 'reduced')!;
      const baseline = measurements.find(x => x.profile === 'skin-baseline')!;
      const oldImage = captures[measurements.indexOf(baseline)]!;
      const detailedImage = captures[measurements.indexOf(skinOnly)]!;
      // Same camera, geometry, lighting, pose and weather; only root detail
      // changes. This rejects a no-op material without claiming artistic QA.
      expect(oldImage.length === detailedImage.length && oldImage.every((byte, i) => byte === detailedImage[i])).toBe(false);
      expect(baseline.draws).toBe(skinOnly.draws);
      expect(baseline.triangles).toBe(skinOnly.triangles);
      const wet = measurements.find(x => x.profile === 'wet')!;
      const wetBaseline = measurements.find(x => x.profile === 'wet-directional-baseline')!;
      const wetImage = captures[measurements.indexOf(wet)]!;
      const wetBefore = captures[measurements.indexOf(wetBaseline)]!;
      expect(wetBefore.length === wetImage.length && wetBefore.every((byte, i) => byte === wetImage[i])).toBe(false);
      expect(wetBaseline.draws).toBe(wet.draws);
      expect(wetBaseline.triangles).toBe(wet.triangles);
      expect(full.draws).toBeGreaterThan(skinOnly.draws);
      expect(full.triangles).toBeGreaterThan(reduced.triangles);
      expect(reduced.triangles).toBeGreaterThan(skinOnly.triangles);
      await info.attach('synthetic-node-coat-measurements', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' });
      await page.evaluate(() => window.disposeCoat!());
      expect(errors).toEqual([]);
    } finally {
      await server.close();
    }
  });
}
