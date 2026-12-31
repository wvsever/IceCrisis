/**
 * Render fixed scenery viewpoints from the built game, on the graphics that is asked for and no other.
 * Run after npm run build: node e2e/scenery.mjs [output-directory] [--backend=webgpu|webgl2] [--course=pack-ice|harbour] [--gpu] [--only=01,03-freight-quay]
 * --only draws the views whose names begin with these words. That is for work in progress: the manifest then says partial, and the review sheet refuses it.
 * In software (SwiftShader) with Playwright's Chromium, or with --gpu on the graphics card in the installed Chrome (or CHANNEL=msedge).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { courseOf } from '../src/sim/courses.ts';
import { launch, listen, options, seen, serve, SOFTWARE, witness } from './browser.mjs';

const { words, backend = 'webgpu', course = 'pack-ice', gpu = false, only } = options({ only: 'text', course: ['pack-ice', 'harbour'], backend: ['webgpu', 'webgl2'], gpu: true });
const folder = resolve(words[0] ?? 'test-results/scenery-' + (course === 'pack-ice' ? '' : course + '-') + backend), { LENGTH, pointAt, bank } = courseOf(course);
await mkdir(folder, { recursive: true });
const issues = [], captures = [];
let browser, server;
const width = 1920, height = 1080, time = 12;
const point = (fraction, offset, y) => { const p = pointAt(fraction * LENGTH, offset); return [p.x, y, p.z]; };
const shore = (fraction, side, inland) => side * (bank(fraction * LENGTH, side).edge + inland);
// Camera locations are in track fractions and offsets, not dependent on frame rate or driving.
const cases = course === 'harbour' ? [
  ['01-start', .955, 0, 3.5, .02, 0, 4, 64],
  ['02-village', .985, -9, 5, .03, shore(.03,1,20), 4, 66],
  ['03-freight-quay', .015, 8, 4, .05, shore(.05,-1,6), 3, 60],
  ['04-trawler', .06, -2, 3.5, .106, 14, 5, 62],
  ['05-first-corner', .15, 0, 3.5, .21, 2, 2, 68],
  ['06-cabins', .2, -4, 3.5, .235, shore(.235,1,8), 3, 58],
  ['07-jetty', .275, 0, 3.5, .313, 10, 1.5, 64],
  ['08-middle-quays', .37, 0, 3.5, .43, 0, 2, 68],
  ['09-open-side', .46, -3, 4, .52, 4, 3, 68],
  ['10-lighthouse', .455, -8, 3.5, .49, shore(.49,1,18), 7, 58],
  ['11-pier', .585, 0, 3.5, .62, 8, 2, 66],
  ['12-fish-racks', .7, 2, 3.5, .732, shore(.732,1,5), 3, 58],
  ['13-last-jetty', .775, 0, 3.5, .82, 4, 2, 68],
  ['14-above', .93, -4, 34, .06, 4, 0, 62],
] : [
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
  ['15-shipwreck-detail', .79, -4, 4.1, .79, shore(.79,-1,11), 4.8, 52],
];
const wanted = typeof only === 'string' ? cases.filter(([id]) => only.split(',').some((w) => w && id.startsWith(w))) : cases;
if (!wanted.length) { console.error('No such view: ' + only); process.exit(2); }
const manifest = { schema: 2, ...(wanted.length < cases.length ? { partial: true } : {}), backend: { requested: backend, actual: null }, course, graphics: gpu ? 'graphics card' : 'software', commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), run: process.env.GITHUB_RUN_ID ?? null, width, height, time, expectedCases: cases.map(([id]) => id), captures, issues };
try {
  server = await serve();
  browser = await launch({ gpu, backend });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await witness(page); listen(page, p => issues.push(p));
  page.on('requestfailed', r => issues.push('request failed: ' + r.url() + ' ' + r.failure()?.errorText));
  await page.goto(server.url + '/?capture=1&course=' + course + '&backend=' + backend, { timeout: 120_000 });
  await page.waitForFunction(() => window.iceRaceCapture?.ready, null, { timeout: 180_000 });
  manifest.browser = browser.version();
  // What the canvas of the game really is, seen from outside the game.
  const real = await seen(page); manifest.backend.actual = real.backend; manifest.card = real.card;
  if (real.backend !== backend) throw new Error('Asked for ' + backend + ', got ' + real.backend);
  if ((SOFTWARE.test(real.card) || real.software) === gpu) throw new Error('Not drawn ' + (gpu ? 'by the graphics card: ' : 'in software: ') + real.card);
  for (const [id, at, offset, y, aim, aimOffset, aimY, fov] of wanted) {
    const position = point(at, offset, y), target = point(aim, aimOffset, aimY);
    const { png, ...render } = await page.evaluate(({ position, target, fov, time }) => window.iceRaceCapture.capture(position, target, fov, time), { position, target, fov, time });
    if (render.width !== width || render.height !== height || render.backend !== backend || render.requested !== backend || !render.gpu || render.draws < 1 || render.triangles < 1) throw new Error('Invalid render receipt: ' + id + ' ' + JSON.stringify(render));
    if (!png.startsWith('data:image/png;base64,')) throw new Error('No PNG: ' + id);
    const bytes = Buffer.from(png.slice('data:image/png;base64,'.length), 'base64');
    if (bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) throw new Error('Invalid PNG dimensions: ' + id);
    const file = id + '.png', sha256 = createHash('sha256').update(bytes).digest('hex');
    if (captures.some(c => c.sha256 === sha256)) throw new Error('Duplicate framebuffer: ' + id);
    await writeFile(join(folder, file), bytes);
    captures.push({ id, file, sha256, bytes: bytes.length, position, target, fov, ...render });
    console.log(id, render.backend, render.gpu, bytes.length, sha256);
  }
  issues.push(...(await seen(page)).errors.map(e => 'WebGPU: ' + e));
} catch (e) { issues.push(String(e)); }
finally {
  try { await browser?.close(); } finally { server?.stop(); }
  await writeFile(join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}
if (captures.length !== wanted.length || issues.length) { console.error(issues); process.exitCode = 1; }
