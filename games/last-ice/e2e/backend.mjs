/**
 * Checks in a real browser which graphics the game really uses: node e2e/backend.mjs [folder] [--gpu] [--only=quick|start|whole]
 * With --gpu on the graphics card in the installed Chrome (or CHANNEL=msedge); without it in software, with Playwright's Chromium.
 * WebGPU has to be there. Without it the checks fail; nothing is skipped. Needs a build in dist/. In software most checks use low graphics; one makes every shader of both levels on high graphics, with WebGPU only: WebGL 2 in software does not survive both levels.
 * The game does not choose a software WebGPU by itself, only when it is asked to. So only --gpu can show that it chooses WebGPU for a player.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { launch, listen, options, seen, serve, SOFTWARE, witness } from './browser.mjs';

const { words, gpu = false, only } = options({ gpu: true, only: ['quick', 'start', 'whole'] }), folder = resolve(words[0] ?? 'test-results/backend');
await mkdir(folder, { recursive: true });
const results = [], record = { schema: 1, graphics: gpu ? 'graphics card' : 'software', browser: null, results };
let failed = 0;
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failed++; return ok; };

/** What the game does by itself: WebGPU on a graphics card, and WebGL 2 where WebGPU is only software. */
const own = gpu ? { want: 'webgpu', requested: 'auto', reason: 'native-webgpu' } : { want: 'webgl2', requested: 'auto', reason: 'software-adapter' };
/** How the browser is changed before the game starts. */
const WITHOUT = {
  gpu: () => { delete Navigator.prototype.gpu; },
  adapter: () => { GPU.prototype.requestAdapter = async () => null; },
  device: () => { GPUAdapter.prototype.requestDevice = async () => { throw new DOMException('No device, for this check', 'OperationError'); }; },
};
const cases = [
  { id: 'player', query: '', ...own },
  { id: 'player-asks', query: '?backend=' + (gpu ? 'webgl2' : 'webgpu'), ...own, about: 'without ?debug the address does not choose' },
  { id: 'auto', query: '?debug', ...own },
  { id: 'webgpu', query: '?debug&backend=webgpu', want: 'webgpu', requested: 'webgpu', reason: 'native-webgpu' },
  { id: 'webgl2', query: '?debug&backend=webgl2', want: 'webgl2', requested: 'webgl2', reason: 'explicit-webgl2' },
  { id: 'auto-no-gpu', query: '?debug', without: 'gpu', want: 'webgl2', requested: 'auto', reason: 'api-unavailable' },
  { id: 'auto-no-adapter', query: '?debug', without: 'adapter', want: 'webgl2', requested: 'auto', reason: 'adapter-unavailable' },
  { id: 'auto-no-device', query: '?debug', without: 'device', want: 'webgl2', requested: 'auto', reason: gpu ? 'device-unavailable' : 'software-adapter' },
  { id: 'webgpu-no-gpu', query: '?debug&backend=webgpu', without: 'gpu', want: null },
  { id: 'webgpu-no-adapter', query: '?debug&backend=webgpu', without: 'adapter', want: null },
  { id: 'webgpu-no-device', query: '?debug&backend=webgpu', without: 'device', want: null },
];
const state = (page) => page.evaluate(() => { const d = document.querySelector('#view')?.dataset ?? {}, g = window.lastIce?.graphics; return { dataset: { backend: d.backend, requested: d.backendRequested, reason: d.backendReason }, hook: g ? { backend: g.backend, requested: g.requested, reason: g.reason, gpu: g.gpu, frames: g.frames, failure: g.failure, fault: g.fault } : null, note: /cannot|stopped/.test(document.querySelector('#start')?.textContent) ? `${document.querySelector('#start').textContent}. ${document.querySelector('#pitch').textContent}` : '' }; });
/** Low graphics in software, where a picture takes seconds. */
const modest = (page) => gpu ? undefined : page.addInitScript(() => { if (!localStorage.getItem('last-ice-1')) localStorage.setItem('last-ice-1', '{"low":true}'); });
/** Loading a page in software on a busy runner takes more than the usual 30 seconds. */
const PATIENCE = 240_000;
const size = gpu ? { width: 960, height: 540 } : { width: 480, height: 300 };
/** How many colours a picture of the page has, and how far its brightness is spread. */
const colours = async (page, png) => page.evaluate(async (data) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), c = new OffscreenCanvas(image.width, image.height).getContext('2d'); c.drawImage(image, 0, 0);
  const { data: d } = c.getImageData(0, 0, image.width, image.height), kinds = new Set(); let sum = 0, squares = 0;
  for (let n = 0; n < d.length; n += 4) { const v = (d[n] + d[n + 1] + d[n + 2]) / 3; kinds.add((d[n] << 16) | (d[n + 1] << 8) | d[n + 2]); sum += v; squares += v * v; }
  const count = d.length / 4; return { kinds: kinds.size, spread: Math.sqrt(squares / count - (sum / count) ** 2) };
}, png.toString('base64'));

async function play(browser, blank, url, { id, query, without, want, requested, reason, about }) {
  const context = await browser.newContext({ viewport: size }), page = await context.newPage(), problems = []; page.setDefaultTimeout(PATIENCE);
  try {
    await witness(page); await modest(page); if (without) await page.addInitScript(WITHOUT[without]);
    // Where the check takes WebGPU away itself, a message that says so is right.
    listen(page, (p) => problems.push(p), without && /WebGPU is not available|No device, for this check|No available adapters/i);
    await page.goto(url + '/' + query);
    if (!want) {
      // Long enough for a fallback to show itself: the other cases draw within this time, or at least open their canvas.
      await page.waitForFunction(() => /cannot|stopped/.test(document.querySelector('#start')?.textContent) || window.__graphics.context, null, { timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(3000);
      const now = await state(page), real = await seen(page); results.push({ id, ...now, real });
      check(real.backend !== 'webgl2' && now.dataset.backend !== 'webgl2' && now.hook?.backend !== 'webgl2', `${id}: does not fall back`);
      check(!now.hook?.frames && !real.presented, `${id}: draws nothing`);
      check(!!now.note.trim() && await page.isDisabled('#start'), `${id}: the page says so, and nobody can start: ${JSON.stringify(now.note)}`);
      return;
    }
    await page.waitForFunction(() => document.querySelector('#view')?.dataset.backend, null, { timeout: 240_000 });
    const frames = () => page.evaluate(() => window.lastIce?.graphics?.frames ?? window.__graphics.presented);
    await page.waitForFunction(() => (window.lastIce?.graphics?.frames ?? window.__graphics.presented) > 2, null, { timeout: 300_000 });
    const from = await frames(); await page.waitForFunction((n) => (window.lastIce?.graphics?.frames ?? window.__graphics.presented) >= n + 5, from, { timeout: 240_000 });
    await page.addStyleTag({ content: 'body *:not(#view) { visibility: hidden !important; }' });
    const png = await page.screenshot({ path: join(folder, `${id}.png`), timeout: 240_000 }), look = await colours(blank, png), now = await state(page), real = await seen(page);
    results.push({ id, ...now, real, look, problems });
    check(real.backend === want, `${id}: the canvas is ${real.backend}, wanted ${want}${about ? ` (${about})` : ''}; ${real.card}`);
    check(now.dataset.backend === want && now.dataset.requested === requested, `${id}: the page says ${now.dataset.backend}, asked ${now.dataset.requested}`);
    if (query.includes('debug')) check(now.hook?.backend === want && now.hook.requested === requested && !!now.hook.gpu && !now.hook.failure && !now.hook.fault, `${id}: lastIce.graphics says ${JSON.stringify(now.hook)}`);
    check(now.dataset.reason === reason, `${id}: gives the reason ${now.dataset.reason}, wanted ${reason}`);
    check(real.presented > 5, `${id}: the canvas was drawn on ${real.presented} times`);
    // A canvas of one colour has far fewer.
    check(look.kinds > 1000 && look.spread > 8, `${id}: a real picture, ${look.kinds} colours, spread ${look.spread.toFixed(1)}`);
    check(SOFTWARE.test(real.card) || real.software ? !gpu : gpu, `${id}: drawn ${gpu ? 'by the graphics card' : 'in software'}`);
    check(!real.errors.length, `${id}: no WebGPU errors`);
  } catch (e) { check(false, `${id}: ${String(e).split('\n')[0]}`); results.push({ id, error: String(e), ...await state(page).catch(() => ({})) }); }
  finally { if (want) { check(!problems.length, `${id}: nothing in the console`); for (const p of new Set(problems)) console.log('    ', p); } await context.close(); }
}

/** Prepares both levels whole, on high graphics, so that every shader of the game is made once. What the graphics card refuses would otherwise only be missing from the picture. */
async function whole(browser, url, want) {
  const id = `whole-${want}`, context = await browser.newContext({ viewport: { width: 320, height: 180 } }), page = await context.newPage(), problems = [], took = []; page.setDefaultTimeout(PATIENCE);
  try {
    await witness(page); listen(page, (p) => problems.push(p)); await page.goto(`${url}/?debug&backend=${want}`);
    await page.waitForFunction(() => window.lastIce, null, { timeout: 600_000 });
    for (const level of [2, 1]) { const from = Date.now(); check(await page.evaluate((n) => window.lastIce.load(n), level), `${id}: level ${level} is prepared`); took.push(Date.now() - from); }
    const now = await state(page), real = await seen(page); results.push({ id, ...now, real, took, problems });
    check(real.backend === want && now.hook.backend === want && !now.hook.fault && !now.hook.failure && !real.errors.length, `${id}: every shader works on ${real.backend}: ${JSON.stringify(now.hook)}, ${took.map((t) => Math.round(t / 1000)).join(' and ')} s`);
  } catch (e) { check(false, `${id}: ${String(e).split('\n')[0]}`); results.push({ id, error: String(e) }); }
  finally { check(!problems.length, `${id}: nothing in the console`); for (const p of new Set(problems)) console.log('    ', p); await context.close(); }
}

/** Takes the graphics card away while the game draws, twice. The game reloads itself, and never changes to another backend than it may. */
async function lose(browser, url, { id, query, after }) {
  const context = await browser.newContext({ viewport: size }), page = await context.newPage(), backends = []; page.setDefaultTimeout(PATIENCE);
  try {
    await witness(page); await modest(page); await page.goto(url + '/' + query);
    const draws = () => page.waitForFunction(() => window.lastIce?.graphics?.frames > 5, null, { timeout: 240_000 });
    for (let n = 0; n < 2; n++) {
      await draws(); backends.push((await seen(page)).backend);
      await page.evaluate(() => { window.__before = true; window.__graphics.lose(); });
      if (n === 0 || after) await page.waitForFunction(() => !window.__before && window.lastIce, null, { timeout: PATIENCE });
    }
    if (after) { await draws(); const now = await state(page); backends.push((await seen(page)).backend); check(now.dataset.backend === after && now.dataset.reason === 'repeated-loss', `${id}: after two losses ${now.dataset.backend} because of ${now.dataset.reason}`); }
    else { await page.waitForFunction(() => /cannot|stopped/.test(document.querySelector('#start').textContent), null, { timeout: 30_000 }); await page.waitForTimeout(2000); const now = await state(page); check(!!now.hook?.failure && now.dataset.backend !== 'webgl2', `${id}: after two losses it stops and says so: ${JSON.stringify(now.note)}`); }
    check(backends.join() === ['webgpu', 'webgpu', after].filter(Boolean).join(), `${id}: drew with ${backends.join(', then ')}`);
  } catch (e) { check(false, `${id}: ${String(e).split('\n')[0]}`); }
  finally { results.push({ id, backends }); await context.close(); }
}

let browser, server;
try {
  browser = await launch({ gpu }); record.browser = browser.version();
  server = await serve(); const blank = await browser.newPage();
  if (only !== 'whole') for (const c of cases) if (only !== 'quick' || c.id === 'webgpu') await play(browser, blank, server.url, c);
  if (!only || only === 'whole') for (const want of gpu ? ['webgpu', 'webgl2'] : ['webgpu']) await whole(browser, server.url, want);
  if (!only || only === 'start') await lose(browser, server.url, { id: 'loss-webgpu', query: '?debug&backend=webgpu' });
  if (gpu && (!only || only === 'start')) await lose(browser, server.url, { id: 'loss-auto', query: '?debug', after: 'webgl2' });
} catch (e) { check(false, String(e)); }
finally { await browser?.close(); server?.stop(); await writeFile(join(folder, 'backend.json'), JSON.stringify({ ...record, failed }, null, 2) + '\n'); }
console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
