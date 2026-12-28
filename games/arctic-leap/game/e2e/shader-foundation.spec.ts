import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

for (const backend of ['webgl2', 'webgpu'] as const) {
  test('GPU-02 shared TSL graph on actual ' + backend, async ({ page }, info) => {
    const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
    try {
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw Error('No fixture TCP address');
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/shader-foundation.html`);
      await page.waitForFunction(() => 'shaderWitness' in window);
      const result = await page.evaluate(async requested => {
        const fixture = window as unknown as { shaderWitness(backend: string): Promise<{ requested: string; actual?: string; status: string; reason?: string; first?: number[]; second?: number[]; afterRejected?: number[]; rejected?: boolean; nativeRejected?: boolean; texturePixel?: number[]; textureAfterRejected?: number[]; textureChangeRejected?: boolean; textureRetained?: boolean; opticsPixel?: number[]; extinctionPixel?: number[]; compute?: boolean; nativeDiagnostics?: { messages?: { type: string; message: string; line: number }[]; validation?: string | null; log?: string }; dispatch?: { status: string; plan: { status: string; count?: number; workgroups?: number; storageBytes?: number; paddedInvocations?: number }; oversized?: string; values?: number[] } }> };
        return fixture.shaderWitness(requested);
      }, backend);
      await info.attach('shader-backend-witness', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
      if (backend === 'webgpu' && result.status === 'unsupported') test.skip(true, result.reason);
      expect(result.actual).toBe(backend);
      expect(result.status).toBe('rendered');
      expect(result.first![0]).toBeGreaterThan(result.first![1] + 20);
      expect(result.second![1]).toBeGreaterThan(result.second![0] + 20);
      expect(result.afterRejected).toEqual(result.second);
      expect(result.rejected).toBe(true);
      expect(result.nativeRejected).toBe(true);
      expect(result.texturePixel![0]).toBeGreaterThan(result.texturePixel![1] + 30);
      expect(result.textureAfterRejected).toEqual(result.texturePixel);
      expect(result.textureChangeRejected).toBe(true);
      expect(result.textureRetained).toBe(true);
      // Monotonic channel relationships survive linear-to-display conversion;
      // use wide margins instead of assuming exact backend quantization.
      const optics = result.opticsPixel!;
      expect(optics[1]).toBeGreaterThan(optics[2] + 40);
      expect(optics[2]).toBeGreaterThan(optics[0] + 20);
      const extinction = result.extinctionPixel!;
      expect(extinction[1]).toBeGreaterThan(extinction[2] + 40);
      expect(extinction[0]).toBeGreaterThan(extinction[2] + 40);
      expect(result.compute).toBe(backend === 'webgpu');
      if (backend === 'webgpu') {
        expect(result.nativeDiagnostics?.messages?.some(m => m.type === 'error' && m.message.length > 0)).toBe(true);
        expect(result.dispatch?.status).toBe('executed');
        expect(result.dispatch?.plan).toMatchObject({ status: 'ready', count: 65, workgroups: 5, storageBytes: 260, paddedInvocations: 80 });
        expect(result.dispatch?.oversized).toBe('rejected');
        expect(result.dispatch?.values).toEqual(Array.from({ length: 65 }, (_, i) => i * 3 + 7));
      } else {
        expect(result.nativeDiagnostics?.log).toBeTruthy();
        expect(result.dispatch?.status).toBe('unsupported');
        expect(result.dispatch?.plan.status).toBe('unsupported');
      }
      expect(errors).toEqual([]);
      // Separate page/fixture so GPU-09 can independently maintain the
      // original backend and optical witness implementation.
      await page.goto(`http://127.0.0.1:${address.port}/e2e/fixtures/shader-normals.html`);
      await page.waitForFunction(() => 'normalWitness' in window);
      const normals = await page.evaluate(async requested => {
        const fixture = window as unknown as { normalWitness(backend: string): Promise<{
          actual: string; compile: { status: string }; negative: { status: string; reason?: string };
          flat: number[]; perturbed: number[]; afterRejected: number[]; invalidStrength: boolean;
          invalidColorSpace: boolean; replacementRejected: boolean; textureRetained: boolean;
        }> };
        return fixture.normalWitness(requested);
      }, backend);
      await info.attach('shader-normal-graph-witness', { body: JSON.stringify(normals, null, 2), contentType: 'application/json' });
      expect(normals.actual).toBe(backend);
      expect(normals.compile.status).toBe('completed');
      expect(normals.perturbed[0]).toBeGreaterThan(normals.flat[0] + 10);
      expect(normals.afterRejected).toEqual(normals.perturbed);
      expect(normals.invalidStrength).toBe(true);
      expect(normals.invalidColorSpace).toBe(true);
      expect(normals.replacementRejected).toBe(true);
      expect(normals.textureRetained).toBe(true);
      expect(normals.negative.status).toBe('failed');
      expect(normals.negative.reason).toContain('GPU02_INTENTIONAL_GRAPH_FAILURE');
      expect(errors).toEqual([]);
    } finally { await server.close(); }
  });
}
