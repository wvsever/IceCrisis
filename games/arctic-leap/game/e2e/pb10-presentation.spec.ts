import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { sha256 } from './runtime-evidence.mjs';
import { BEAR_REVIEW_LIGHTS } from '../src/rendering/bear-presentation-light';

interface Witness {
  profile: string; variant: string; backend: string; exposure: number; width: number; height: number;
  quality: string; pose: string; camera: number[]; projection: number[]; calls: number; triangles: number;
  coat: { shellLayers: number };
}
declare global {
  interface Window {
    pb10Draw?: (name: string, variant?: string) => Witness;
    pb10Dispose?: () => void;
  }
}

test('PB-10 authored bear controlled lighting captures', async ({ page }, info) => {
  test.setTimeout(180_000);
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (process.env.HEAD_SHA) expect(commit).toBe(process.env.HEAD_SHA);
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Missing fixture address');
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const assetNames = ['polar-bear-cub.glb', 'polar-bear-cub.levels'];
    const responses = assetNames.map(name => page.waitForResponse(r => new URL(r.url()).pathname === '/models/' + name));
    await page.goto('http://127.0.0.1:' + address.port + '/e2e/fixtures/pb10-presentation.html');
    const assets = await Promise.all(responses.map(async (pending, index) => {
      const response = await pending, name = assetNames[index]!;
      expect(response.ok()).toBe(true);
      const bytes = await response.body();
      expect(sha256(bytes)).toBe(sha256(await readFile(new URL('../public/models/' + name, import.meta.url))));
      return { name, bytes: bytes.length, sha256: sha256(bytes) };
    }));
    await page.waitForFunction(() => typeof window.pb10Draw === 'function', { }, { timeout: 60_000 });
    const cases = [...BEAR_REVIEW_LIGHTS.map(profile => ({ profile, variant: 'dry' })),
      { profile: 'neutral', variant: 'hidden' }, { profile: 'daylight', variant: 'no-bounce' }, { profile: 'daylight', variant: 'wet' }];
    const results = [];
    let baseline: Witness | undefined;
    for (const item of cases) {
      const witness = await page.evaluate(({ profile, variant }) => window.pb10Draw!(profile, variant), item);
      baseline ??= witness;
      expect(witness.backend).toContain('WebGL 2');
      expect(witness.camera).toEqual(baseline.camera);
      expect(witness.projection).toEqual(baseline.projection);
      expect(witness.exposure).toEqual(baseline.exposure);
      expect(witness.quality).toEqual(baseline.quality);
      expect(witness.pose).toEqual(baseline.pose);
      expect(witness.calls).toBeGreaterThan(0);
      expect(witness.triangles).toBeGreaterThan(0);
      expect(witness.coat.shellLayers).toBeGreaterThan(0);
      const file = item.profile + '-' + item.variant + '.png';
      const path = info.outputPath(file);
      const bytes = await page.locator('canvas').screenshot({ path, scale: 'css' });
      await info.attach(file, { path, contentType: 'image/png' });
      results.push({ ...witness, file, sha256: sha256(bytes) });
    }
    const hash = (profile: string, variant: string) => results.find(r => r.profile === profile && r.variant === variant)!.sha256;
    expect(hash('neutral', 'dry')).not.toBe(hash('neutral', 'hidden'));
    expect(hash('daylight', 'dry')).not.toBe(hash('daylight', 'no-bounce'));
    expect(hash('daylight', 'dry')).not.toBe(hash('daylight', 'wet'));
    expect(new Set(results.filter(r => r.variant === 'dry').map(r => r.sha256)).size).toBe(BEAR_REVIEW_LIGHTS.length);
    await info.attach('pb10-review-evidence', { body: JSON.stringify({ commit, assets, results, scope: 'exact-source Vite review fixture; not production build or hardware qualification' }, null, 2), contentType: 'application/json' });
    await page.evaluate(() => window.pb10Dispose!());
    expect(errors).toEqual([]);
  } finally { await server.close(); }
});
