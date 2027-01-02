/**
 * Render fixed scenery viewpoints from the built game, on the graphics that is asked for and no other.
 * Run after npm run build: node e2e/scenery.mjs [output-directory] [--backend=webgpu|webgl2] [--course=pack-ice|harbour|...] [--gpu] [--only=01,03-freight-quay] [--build=folder]
 * --only draws the views whose names begin with these words. That is for work in progress: the manifest then says partial, and the review sheet refuses it.
 * --build takes the pictures of a build in another folder than dist/, such as the preview with Factory objects.
 * In software (SwiftShader) with Playwright's Chromium, or with --gpu on the graphics card in the installed Chrome (or CHANNEL=msedge).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { demand, files, launch, listen, options, seen, serve, witness } from './browser.mjs';
import { examine } from '../../../arctic-engine/e2e/pictures.ts';
import { choose, courses, height, time, viewsOf, width } from './views.mjs';

const { words, backend = 'webgpu', course = 'pack-ice', gpu = false, only, build } = options({ only: 'text', build: 'text', course: courses, backend: ['webgpu', 'webgl2'], gpu: true });
const folder = resolve(words[0] ?? 'test-results/scenery-' + (course === 'pack-ice' ? '' : course + '-') + backend);
await mkdir(folder, { recursive: true });
const issues = [], captures = [];
let browser, server;
const cases = viewsOf(course), wanted = choose(cases, only);
const manifest = { schema: 2, ...(wanted.length < cases.length ? { partial: true } : {}), backend: { requested: backend, actual: null }, course, graphics: gpu ? 'graphics card' : 'software', ...(build ? { build } : {}), commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), run: process.env.GITHUB_RUN_ID ?? null, width, height, time, expectedCases: cases.map(({ id }) => id), captures, issues };
try {
  server = build ? await files(build) : await serve();
  browser = await launch({ gpu, backend });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  // The menu scene stands still until the first picture. Otherwise the ice that drifts by is somewhere else after a slow start than after a quick one, and is seen like that in the mirror.
  await page.addInitScript(() => { const real = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => real(() => f(0)); });
  await witness(page); listen(page, p => issues.push(p));
  page.on('requestfailed', r => issues.push('request failed: ' + r.url() + ' ' + r.failure()?.errorText));
  await page.goto(server.url + '/?capture=1&course=' + course + '&backend=' + backend + (gpu ? '' : '&far=1024'), { timeout: 120_000 });
  // In software on a shared machine, building a landscape for WebGL 2 took up to 200 seconds.
  await page.waitForFunction(() => window.iceRaceCapture?.ready, null, { timeout: 420_000 });
  manifest.browser = browser.version();
  // What the canvas of the game really is, seen from outside the game.
  const real = await seen(page); manifest.backend.actual = real.backend; manifest.card = real.card;
  demand(real, { backend, gpu });
  for (const { id, position, target, fov, collapses } of wanted) {
    const { png, ...render } = await page.evaluate(({ position, target, fov, time, collapses }) => window.iceRaceCapture.capture(position, target, fov, time, collapses), { position, target, fov, time, collapses });
    if (render.width !== width || render.height !== height || render.backend !== backend || render.requested !== backend || !render.gpu || render.draws < 1 || render.triangles < 1) throw new Error('Invalid render receipt: ' + id + ' ' + JSON.stringify(render));
    if (!png.startsWith('data:image/png;base64,')) throw new Error('No PNG: ' + id);
    const bytes = Buffer.from(png.slice('data:image/png;base64,'.length), 'base64');
    if (bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) throw new Error('Invalid PNG dimensions: ' + id);
    const file = id + '.png', sha256 = createHash('sha256').update(bytes).digest('hex');
    if (captures.some(c => c.sha256 === sha256)) throw new Error('Duplicate framebuffer: ' + id);
    issues.push(...(await examine(page, bytes, real.backend, { width, height, backend })).map((f) => id + ' ' + f));
    await writeFile(join(folder, file), bytes);
    captures.push({ id, file, sha256, bytes: bytes.length, position, target, fov, ...(collapses ? { collapses } : {}), ...render });
    console.log(id, render.backend, render.gpu, bytes.length, sha256);
  }
  issues.push(...(await seen(page)).errors.map(e => 'WebGPU: ' + e));
} catch (e) { issues.push(String(e)); }
finally {
  try { await browser?.close(); } finally { server?.stop(); }
  await writeFile(join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}
if (captures.length !== wanted.length || issues.length) { console.error(issues); process.exitCode = 1; }
