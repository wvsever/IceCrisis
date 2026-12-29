import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

interface Measurement {
  actual: string; profile: string; quality: string; triangles: number; draws: number;
  shellLayers: number; shellBudget: number; submissionMs: number; completedMs: number;
}
declare global {
  interface Window {
    pb09Result?: { status: string; actual?: string; reason?: string };
    drawPB09?: (profile: string) => Promise<Measurement>;
    disposePB09?: () => void;
  }
}
for (const backend of ['webgl', 'webgpu']) {
  test('PB-09 live node optics and quality profiles: ' + backend, async ({ page }, info) => {
    test.setTimeout(240_000);
    const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw Error('Missing fixture address');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      const results: Measurement[] = [];
      for (const quality of ['low', 'medium', 'high']) {
        await page.goto('http://127.0.0.1:' + address.port + '/e2e/fixtures/fur-pb09.html?backend=' + backend + '&quality=' + quality);
        await page.waitForFunction(() => window.pb09Result !== undefined, undefined, { timeout: 90_000 });
        const status = await page.evaluate(() => window.pb09Result!);
        await info.attach('backend-' + quality, { body: JSON.stringify(status), contentType: 'application/json' });
        test.skip(backend === 'webgpu' && status.status === 'unavailable', status.reason);
        expect(status.status, status.reason).toBe('ready');
        expect(status.actual).toBe(backend);
        const images = new Map<string, Uint8Array>();
        for (const profile of quality === 'high' ? ['dry', 'wet', 'snow', 'wet-snow', 'backlit', 'distant', 'grazing', 'grazing-wet', 'distant-grazing', 'grazing-repeat', 'bare-matte', 'bare-gloss', 'bare-snow'] : ['dry']) {
          const m = await page.evaluate(profile => window.drawPB09!(profile), profile);
          expect(m.actual).toBe(backend);
          expect(m.quality).toBe(quality);
          expect(m.draws).toBeGreaterThan(0);
          expect(m.triangles).toBeGreaterThan(0);
          if (profile.startsWith('bare-')) expect(m.shellLayers).toBe(0);
          else expect(m.shellLayers).toBeGreaterThan(0);
          expect(m.shellLayers).toBeLessThanOrEqual(m.shellBudget);
          expect(Number.isFinite(m.submissionMs)).toBe(true);
          expect(m.completedMs).toBeGreaterThanOrEqual(m.submissionMs);
          results.push(m);
          images.set(profile, await page.locator('canvas').screenshot({ path: info.outputPath(quality + '-' + profile + '.png') }));
        }
        if (quality === 'high') {
          expect(images.get('snow')).not.toEqual(images.get('dry'));
          expect(images.get('wet')).not.toEqual(images.get('dry'));
          // All fixture roots are below 0.96 m: a fully wet coat retains no powder.
          expect(images.get('wet-snow')).toEqual(images.get('wet'));
          expect(images.get('grazing')).not.toEqual(images.get('dry'));
          expect(images.get('grazing-wet')).not.toEqual(images.get('grazing'));
          expect(images.get('distant-grazing')).not.toEqual(images.get('distant'));
          // Same camera, light, pose, and dry material after intervening profiles.
          expect(images.get('grazing-repeat')).toEqual(images.get('grazing'));
          const find = (name: string) => results.find(m => m.quality === 'high' && m.profile === name)!;
          expect(find('grazing').draws).toBe(find('grazing-repeat').draws);
          expect(find('grazing').triangles).toBe(find('grazing-repeat').triangles);
          // Same groom, pose and lighting. Dark skin retains PBR roughness
          // and rejects powder even when the authored groom is nonzero.
          expect(images.get('bare-gloss')).not.toEqual(images.get('bare-matte'));
          expect(images.get('bare-snow')).toEqual(images.get('bare-matte'));
        }
        await page.evaluate(() => window.disposePB09!());
      }
      const dry = results.filter(m => m.profile === 'dry');
      expect(dry.map(m => m.shellLayers)).toEqual([5, 10, 16]);
      expect(dry[1]!.triangles).toBeGreaterThan(dry[0]!.triangles);
      expect(dry[2]!.triangles).toBeGreaterThan(dry[1]!.triangles);
      await info.attach('pb09-measurements', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
      expect(errors).toEqual([]);
    } finally { await server.close(); }
  });
}
