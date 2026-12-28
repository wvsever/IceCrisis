import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

interface DaylightStatus { status: string; requested: string; actual?: string; reason?: string }
interface DaylightMeasurement {
  requested: string; actual: string; mode: string; triangles: number; draws: number;
  bakeSubmissionMs: number; cpuSubmissionMs: number[]; gpuTime: string; hardware: string;
  transmissionReference: number;
  cloudOctaves: { cirrus: number; middle: number };
  hazeReference: { depth: number; factor: number }[];
  shadowTracking: { texel: number; subTexelShift: number; boundaryShift: number };
}
declare global {
  interface Window {
    daylightStatus?: DaylightStatus;
    drawDaylight?: (mode: string) => Promise<DaylightMeasurement>;
    disposeDaylight?: () => void;
  }
}

for (const backend of ['webgl', 'webgpu']) {
  test('GPU-06 isolated daylight illumination: ' + backend, async ({ page }, info) => {
    const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto('http://127.0.0.1:' + address.port + '/e2e/fixtures/gpu06-daylight.html?backend=' + backend);
      await page.waitForFunction(() => window.daylightStatus !== undefined);
      const status = await page.evaluate(() => window.daylightStatus!);
      console.log('GPU-06 backend:', JSON.stringify(status));
      await info.attach('backend-status', { body: JSON.stringify(status), contentType: 'application/json' });
      test.skip(backend === 'webgpu' && status.status === 'unavailable', status.reason);
      expect(status.status, status.reason).toBe('ready');
      expect(status.actual).toBe(backend);
      const measurements: DaylightMeasurement[] = [], captures: Uint8Array[] = [];
      try {
        for (const mode of ['combined', 'direct-only', 'environment-only', 'no-shadows', 'no-haze', 'no-layered-clouds', 'sunward']) {
          const measurement = await page.evaluate(mode => window.drawDaylight!(mode), mode);
          expect(measurement.actual).toBe(backend);
          expect(measurement.triangles).toBeGreaterThan(0);
          expect(measurement.draws).toBeGreaterThan(0);
          expect(measurement.cpuSubmissionMs.every(n => Number.isFinite(n) && n >= 0)).toBe(true);
          expect(measurement.shadowTracking.subTexelShift).toBeLessThan(1e-10);
          expect(measurement.shadowTracking.boundaryShift).toBeCloseTo(measurement.shadowTracking.texel, 10);
          expect(measurement.hazeReference).toHaveLength(3);
          expect(measurement.hazeReference[0]!.factor).toBeLessThan(0.05);
          expect(measurement.hazeReference[2]!.factor).toBeGreaterThan(0.8);
          expect(measurement.cloudOctaves).toEqual({ cirrus: 5, middle: 3 });
          expect(measurement.transmissionReference).toBeCloseTo(0.15, 12);
          measurements.push(measurement);
          captures.push(await page.locator('canvas').screenshot({ path: info.outputPath('daylight-' + mode + '.png') }));
        }
        // Positive/negative controls: the contributions must change the actual frame.
        for (const image of captures.slice(1)) {
          expect(image.length === captures[0]!.length && image.every((byte, i) => byte === captures[0]![i])).toBe(false);
        }
        console.log('GPU-06 daylight measurements:', JSON.stringify(measurements));
        await info.attach('daylight-measurements', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' });
      } finally {
        await page.evaluate(() => { window.disposeDaylight!(); window.disposeDaylight!(); });
      }
      expect(await page.locator('canvas').count()).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      await server.close();
    }
  });
}
