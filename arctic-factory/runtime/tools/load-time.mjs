// How long Chromium takes to load packages over a line of a given speed. No graphics card is involved.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
import { serve } from './serve.mjs';

const ROUND_TRIP_MS = 20;

/** `packages` maps a name to a folder. Each is loaded once in a fresh page. */
export async function loadTimes(packages, mbit) {
  const dist = await mkdtemp(join(tmpdir(), 'af-load-')), root = fileURLToPath(new URL('..', import.meta.url)), result = { mbit, roundTripMs: ROUND_TRIP_MS };
  let browser;
  try {
    const { build } = await import('vite');
    await build({ root, configFile: false, publicDir: false, logLevel: 'error', build: { target: 'es2022', outDir: dist, emptyOutDir: true, chunkSizeWarningLimit: 2000, rollupOptions: { input: join(root, 'tools/load-time.html') } } });
    browser = await launch('webgl2');
    for (const [name, packageDir] of Object.entries(packages)) {
      const server = await serve({ dist, packageDir }), context = await browser.newContext();
      try {
        const page = await context.newPage(), session = await context.newCDPSession(page);
        await page.goto(`${server.origin}/tools/load-time.html`); await page.waitForFunction(() => window.measure);
        await session.send('Network.enable');
        await session.send('Network.emulateNetworkConditions', { offline: false, latency: ROUND_TRIP_MS, downloadThroughput: mbit * 125000, uploadThroughput: mbit * 125000 });
        result[name] = await page.evaluate(() => window.measure());
      } finally { await context.close(); await server.close(); }
    }
  } finally { await browser?.close(); await rm(dist, { recursive: true, force: true }); }
  return result;
}
