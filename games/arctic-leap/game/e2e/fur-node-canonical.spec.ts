import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import type { CoatRecoveryStage } from '../src/rendering/fur-node-recovery-witness';
import type { Weathering } from '../../../../arctic-engine/creatures/fur-weather.ts';

interface RecoveryFrame { stage: CoatRecoveryStage; tick: number; mode: string; charge: number; floe: number; energy: number; outcome: string | null; events: string[]; weather: Weathering; stateUnchanged: boolean; actual: string; seed: number; draws: number; triangles: number; layers: number; lockCount: number }
interface AnatomyMaterial { name: string; physical: boolean; roughness: number; clearcoat: number; clearcoatRoughness: number; mapped: boolean }
interface CanonicalResult { status: string; actual?: string; reason?: string; glbSha256?: string; derivativeSha256?: string; clips?: string[]; anatomy?: AnatomyMaterial[] }
interface CanonicalFrame { actual: string; name: string; time: number; duration: number; draws: number; triangles: number; layers: number; lockCount: number; lockGeometryBytes: number; shellGeometryBytes: number; lockTriangles: number; lockLevels: number[] }
declare global {
  interface Window {
    canonicalCoat?: CanonicalResult;
    drawCanonicalCoat?: (name: string) => Promise<CanonicalFrame>;
    drawCanonicalRecovery?: (stage: CoatRecoveryStage) => Promise<RecoveryFrame>;
    restoreCanonicalCoat?: () => boolean;
    disposeCanonicalCoat?: () => void;
  }
}
for (const backend of ['webgl', 'webgpu']) {
  test('canonical polar bear node coat: ' + backend, async ({ page }, info) => {
    test.setTimeout(240_000);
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
      const eyes = status.anatomy?.filter(m => m.name === 'bear-eye') ?? [];
      const claws = status.anatomy?.filter(m => m.name === 'bear-claw') ?? [];
      expect(eyes.length).toBeGreaterThan(0);
      expect(claws.length).toBeGreaterThan(0);
      for (const eye of eyes) {
        expect(eye.physical).toBe(true);
        expect(eye.mapped).toBe(true);
        expect(eye.clearcoat).toBeGreaterThan(0);
        expect(eye.clearcoatRoughness).toBeLessThan(eye.roughness);
      }
      for (const claw of claws) expect(claw.mapped).toBe(true);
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
      const recovery: RecoveryFrame[] = [];
      const stages = ['crouch','flight','swim','climb','recovered'] as const;
      for (const stage of stages) {
        const frame = await page.evaluate(stage => window.drawCanonicalRecovery!(stage), stage);
        expect(frame.actual).toBe(backend);
        expect(frame.seed).toBe(2);
        expect(frame.stage).toBe(stage);
        expect(frame.stateUnchanged).toBe(true);
        expect(frame.tick).toBeGreaterThan(recovery.at(-1)?.tick ?? 0);
        expect(frame.energy).toBeGreaterThan(0);
        expect(frame.outcome).toBeNull();
        expect(frame.draws).toBeGreaterThan(0);
        expect(frame.triangles).toBeGreaterThan(0);
        expect(frame.layers).toBeGreaterThan(0);
        expect(frame.lockCount).toBeGreaterThan(0);
        recovery.push(frame);
        await page.locator('canvas').screenshot({ path: info.outputPath('recovery-' + stage + '.png') });
      }
      expect(recovery.map(f => f.mode)).toEqual(['ice','air','swim','climb','ice']);
      expect(recovery[0]!.charge).toBeGreaterThan(0);
      expect(recovery[0]!.weather.wet).toBe(0);
      expect(recovery[2]!.weather.wet).toBeGreaterThan(0);
      expect(recovery[3]!.weather.wet).toBeGreaterThan(0);
      expect(recovery[4]!.weather.wet).toBeGreaterThan(0);
      expect(recovery[4]!.floe).toBe(0);
      expect(recovery[4]!.events).toEqual(['launch','splash','climb']);
      expect(await page.evaluate(() => window.restoreCanonicalCoat!())).toBe(true);
      await info.attach('canonical-coat-receipt', { body: JSON.stringify({ status, frames, recovery, restored: true }, null, 2), contentType: 'application/json' });
      await page.evaluate(() => window.disposeCanonicalCoat!());
      expect(errors).toEqual([]);
    } finally { await server.close(); }
  });
}
