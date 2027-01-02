/**
 * Checks in a real browser which graphics the game really uses: node e2e/backend.mjs [folder] [--gpu] [--only=quick|start|whole]
 * With --gpu on the graphics card in the installed Chrome (or CHANNEL=msedge); without it in software, with Playwright's Chromium. Needs a build in dist/.
 * What is checked is in the engine's `e2e/backend.mjs`. In software most checks use low graphics; one of the game's own makes every shader of both levels on high graphics, with WebGPU only: WebGL 2 in software does not survive both levels.
 */
import { resolve } from 'node:path';
import { checkBackends } from '../../../arctic-engine/e2e/backend.mjs';
import { launch, listen, options, seen, serve } from './browser.mjs';

const { words, gpu = false, only } = options({ gpu: true, only: ['quick', 'start', 'whole'] });
/** Low graphics in software, where a picture takes seconds. */
const modest = (page) => gpu ? undefined : page.addInitScript(() => { if (!localStorage.getItem('last-ice-1')) localStorage.setItem('last-ice-1', '{"low":true}'); });

/** Prepares both levels whole, on high graphics, so that every shader of the game is made once. What the graphics card refuses would otherwise only be missing from the picture. */
async function whole({ browser, url, check, results, state, open }, want) {
  const id = `whole-${want}`, context = await browser.newContext({ viewport: { width: 320, height: 180 } }), page = await open(context), problems = [], took = [];
  try {
    listen(page, (p) => problems.push(p)); await page.goto(`${url}/?debug&backend=${want}`);
    await page.waitForFunction(() => window.lastIce, null, { timeout: 600_000 });
    for (const level of [2, 1]) { const from = Date.now(); check(await page.evaluate((n) => window.lastIce.load(n), level), `${id}: level ${level} is prepared`); took.push(Date.now() - from); }
    const now = await state(page), real = await seen(page); results.push({ id, ...now, real, took, problems });
    check(real.backend === want && now.hook.backend === want && !now.hook.fault && !now.hook.failure && !real.errors.length, `${id}: every shader works on ${real.backend}: ${JSON.stringify(now.hook)}, ${took.map((t) => Math.round(t / 1000)).join(' and ')} s`);
  } catch (e) { check(false, `${id}: ${String(e).split('\n')[0]}`); results.push({ id, error: String(e) }); }
  finally { check(!problems.length, `${id}: nothing in the console`); for (const p of new Set(problems)) console.log('    ', p); await context.close(); }
}

const told = () => { const start = document.querySelector('#start')?.textContent; return /cannot|stopped/.test(start) ? `${start}. ${document.querySelector('#pitch').textContent}` : ''; };
await checkBackends({ gpu, folder: resolve(words[0] ?? 'test-results/backend'), hook: 'lastIce', button: '#start', told, size: gpu ? undefined : { width: 480, height: 300 }, prepare: modest, launch, serve, listen }, async (t) => {
  if (only !== 'whole') await t.cases(only === 'quick' ? (id) => id === 'webgpu' : undefined);
  if (!only || only === 'whole') for (const want of gpu ? ['webgpu', 'webgl2'] : ['webgpu']) await whole(t, want);
  if (!only || only === 'start') await t.lose({ id: 'loss-webgpu', query: '?debug&backend=webgpu' });
  if (gpu && (!only || only === 'start')) await t.lose({ id: 'loss-auto', query: '?debug', after: 'webgl2' });
});
