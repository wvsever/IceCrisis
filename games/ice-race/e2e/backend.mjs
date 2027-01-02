/**
 * Checks in a real browser which graphics the game really uses: node e2e/backend.mjs [folder] [--gpu] [--only=quick]
 * With --gpu on the graphics card in the installed Chrome (or CHANNEL=msedge); without it in software, with Playwright's Chromium. Needs a build in dist/.
 * What is checked is in the engine's `e2e/backend.mjs`; the waves are the game's own.
 */
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { checkBackends } from '../../../arctic-engine/e2e/backend.mjs';
import { launch, listen, options, serve } from './browser.mjs';

const { words, gpu = false, only } = options({ gpu: true, only: ['quick'] });

/** The water that is drawn has to be the water of the rules. The page reads the sources, not the build. */
async function waves({ browser, check, results }) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const cacheDir = join(tmpdir(), `ice-race-waves-${process.pid}`), vite = await createServer({ root, configFile: false, cacheDir, logLevel: 'warn', server: { port: 0, host: '127.0.0.1' }, optimizeDeps: { entries: ['e2e/waves.html'], include: ['three', 'three/webgpu', 'three/tsl'] } });
  const page = await browser.newPage(), problems = [];
  try {
    await vite.listen(); listen(page, (p) => problems.push(p));
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/e2e/waves.html`); await page.waitForFunction(() => window.compareWaves, null, { timeout: 60_000 });
    for (const want of ['webgpu', 'webgl2']) {
      const r = await page.evaluate((gl) => window.compareWaves(gl), want === 'webgl2'); results.push({ id: `waves-${want}`, ...r });
      check(r.backend === want && r.points > 20_000 && r.highest > 1, `waves on ${r.backend}, wanted ${want}: ${r.points} places in ${r.moments} moments, up to ${r.highest.toFixed(2)} m`);
      check(r.apart < 0.002, `waves on ${want}: at most ${r.apart.toExponential(1)} from the rules`);
      check(r.control > 0.02, `waves on ${want}: a wave that is 0.05 s late would be noticed (${r.control.toFixed(3)})`);
    }
    check(!problems.length, 'waves: nothing in the console'); for (const p of new Set(problems)) console.log('    ', p);
  } catch (e) { check(false, `waves: ${String(e).split('\n')[0]}`); } finally { await page.close(); await vite.close(); await rm(cacheDir, { recursive: true, force: true }).catch(() => {}); }
}

const told = () => document.querySelector('#note')?.textContent ?? '';
await checkBackends({ gpu, folder: resolve(words[0] ?? 'test-results/backend'), hook: 'iceRace', button: '#join', told, launch, serve, listen }, async (t) => {
  if (only) return t.cases((id) => id === 'webgpu');
  await waves(t);
  await t.cases();
  await t.lose({ id: 'loss-webgpu', query: '?debug&backend=webgpu' });
  if (gpu) await t.lose({ id: 'loss-auto', query: '?debug', after: 'webgl2' });
});
