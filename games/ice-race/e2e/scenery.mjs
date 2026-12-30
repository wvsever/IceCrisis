/**
 * Render fixed scenery viewpoints from the built game, using actual WebGL 2.
 * Run after npm run build: node e2e/scenery.mjs [output-directory]
 */
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from '@playwright/test';
import { LENGTH, pointAt, bank } from '../src/sim/track.ts';

const folder = resolve(process.argv[2] ?? 'test-results/scenery');
await mkdir(folder, { recursive: true });
const port = 8194, url = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['server/main.ts'], { env: { ...process.env, PORT: String(port) }, stdio: 'inherit' });
const issues = [], captures = [];
let browser;
const width = 1920, height = 1080, time = 12;
const point = (fraction, offset, y) => { const p = pointAt(fraction * LENGTH, offset); return [p.x, y, p.z]; };
const shore = (fraction, side, inland) => side * (bank(fraction * LENGTH, side).edge + inland);
// Camera locations are in track fractions and offsets, not dependent on frame rate or driving.
const cases = [
  ['01-village-wide', .073, 0, 3.5, .115, shore(.115,-1,8), 3, 64],
  ['02-village-harbour', .118, 5, 3.5, .118, shore(.118,-1,4), 2.5, 58],
  ['03-village-houses', .136, -4, 4, .136, shore(.136,-1,11), 4, 52],
  ['04-glacier-front', .325, 4, 4, .325, shore(.325,-1,3), 9, 64],
  ['05-basalt-wide', .443, -3, 3.5, .468, shore(.468,1,7), 5, 65],
  ['06-basalt-detail', .468, -5, 4, .468, shore(.468,1,9), 5, 56],
  ['07-dark-cliffs', .555, 3, 4, .555, shore(.555,-1,4), 8, 65],
  ['08-ice-tunnel', .681, 0, 3.5, .706, 0, 4, 65],
  ['09-shipwreck', .774, 5, 4, .79, shore(.79,-1,11), 5, 64],
  ['10-walruses', .888, -2, 3, .888, shore(.888,-1,4), 1.5, 52],
  ['11-lighthouse', .923, 3, 3.5, .945, shore(.945,-1,11), 7, 64],
  ['12-open-channel', .835, 0, 3.5, .87, 0, 1, 68],
  // The original village camera remains a matched historical view. The extra view avoids the ramp at .07.
  ['13-village-clear', .088, 3, 4.2, .125, shore(.125,-1,8), 3, 65],
  ['14-walrus-detail', .888, -8, 2.8, .888, shore(.888,-1,4), 1.5, 43],
];
const manifest = { schema: 1, commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), run: process.env.GITHUB_RUN_ID ?? null, width, height, time, expectedCases: cases.map(([id]) => id), captures, issues };
try {
  const deadline = Date.now() + 60_000;
  while (true) {
    if (server.exitCode !== null) throw new Error('Server exited: ' + server.exitCode);
    try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) break; } catch {}
    if (Date.now() > deadline) throw new Error('Server startup timed out');
    await new Promise(r => setTimeout(r, 500));
  }
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', e => issues.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') issues.push('console: ' + m.text()); });
  page.on('requestfailed', r => issues.push('request failed: ' + r.url() + ' ' + r.failure()?.errorText));
  await page.goto(url + '/?capture=1', { timeout: 120_000 });
  await page.waitForFunction(() => window.iceRaceCapture?.ready, null, { timeout: 180_000 });
  manifest.browser = browser.version();
  for (const [id, at, offset, y, aim, aimOffset, aimY, fov] of cases) {
    const position = point(at, offset, y), target = point(aim, aimOffset, aimY);
    const { png, ...render } = await page.evaluate(({ position, target, fov, time }) => window.iceRaceCapture.capture(position, target, fov, time), { position, target, fov, time });
    if (render.width !== width || render.height !== height || render.backend !== 'webgl2' || !/SwiftShader/i.test(render.gpu) || render.draws < 1 || render.triangles < 1) throw new Error('Invalid render receipt: ' + id + ' ' + JSON.stringify(render));
    if (!png.startsWith('data:image/png;base64,')) throw new Error('No PNG: ' + id);
    const bytes = Buffer.from(png.slice('data:image/png;base64,'.length), 'base64');
    if (bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) throw new Error('Invalid PNG dimensions: ' + id);
    const file = id + '.png', sha256 = createHash('sha256').update(bytes).digest('hex');
    if (captures.some(c => c.sha256 === sha256)) throw new Error('Duplicate framebuffer: ' + id);
    await writeFile(join(folder, file), bytes);
    captures.push({ id, file, sha256, bytes: bytes.length, position, target, fov, ...render });
    console.log(id, render.gpu, bytes.length, sha256);
  }
} catch (e) { issues.push(String(e)); }
finally {
  try { await browser?.close(); } finally { server.kill(); }
  await writeFile(join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}
if (captures.length !== cases.length || issues.length) { console.error(issues); process.exitCode = 1; }
