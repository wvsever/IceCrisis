/**
 * Compiles every function of tsl/ on WebGPU and on WebGL 2 and compares it with plain numbers: npm run test:shaders
 * In software (SwiftShader), with Playwright's Chromium, or the one in CHROMIUM. It shows that the numbers are right and says nothing about speed.
 */
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url)), cacheDir = join(tmpdir(), `arctic-engine-tsl-${process.pid}`);
let failed = 0, browser;
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failed++; };
const vite = await createServer({ root, configFile: false, cacheDir, logLevel: 'warn', server: { port: 0, host: '127.0.0.1' }, optimizeDeps: { entries: ['tests/tsl/index.html'], include: ['three', 'three/webgpu', 'three/tsl'] } });
try {
  await vite.listen();
  const linux = process.platform === 'linux' ? ['--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader'] : [];
  browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chromium' }), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', ...linux] });
  const page = await browser.newPage(), problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/tests/tsl/index.html`); await page.waitForFunction(() => window.compare, null, { timeout: 60_000 });
  for (const want of ['webgpu', 'webgl2']) {
    const { backend, results, steps, wanted, reference } = await page.evaluate((gl) => window.compare(gl), want === 'webgl2');
    check(backend === want, `runs on ${backend}, wanted ${want}`);
    for (const { name, apart, allowed, spread } of results) check(apart <= allowed && spread > 0.1, `${want}: ${name} is at most ${apart.toExponential(1)} from plain numbers, ${allowed} allowed`);
    if (want === 'webgpu') check(reference.length > 0, 'native reference fixtures executed');
    for (const { name, apart, allowed } of reference) check(Number.isFinite(apart) && apart <= allowed, `reference: ${name} (error ${apart}, allowed ${allowed})`);
    check(JSON.stringify(steps.map((s) => s.map((v) => Math.round(v * 1000) / 1000))) === JSON.stringify(wanted), `${want}: shared values arrive in each picture and calculation: ${JSON.stringify(steps)}`);
  }
  check(!problems.length, 'nothing in the console'); for (const p of new Set(problems)) console.log('    ', p);
} catch (e) { check(false, String(e)); } finally { await browser?.close(); await vite.close(); await rm(cacheDir, { recursive: true, force: true }); }
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
