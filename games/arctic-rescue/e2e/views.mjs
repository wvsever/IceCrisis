/**
 * Pictures to compare: the same match, moment and place to look from, every time.
 * node e2e/views.mjs [folder] [--gpu] [--only=name,name] [--size=1920x1080] [--backend=webgl2] [--frames=300] [--query=contact=0] [--passes] [--split=Scene]. Needs a build in dist/.
 * --land takes the development build with its landscape, in dist-development/.
 * With --frames each view is also drawn that many times in a row, and the record says how many milliseconds one picture takes: in a row, and one at a time (median and p95). --query goes to the page, to leave parts out.
 * With --passes the graphics card also says how long each pass takes; --split=Scene cuts the passes into pictures of that name at each other material. That slows the whole, so only the shares count.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { examine, sha256, revision } from '../../../arctic-engine/e2e/pictures.ts';
import { takeFrames } from '../../../arctic-engine/e2e/frames.mjs';
import { launch, open, seen, serve } from '../../../arctic-engine/e2e/on-foot.mjs';
import { VIEWS, world } from './views.ts';

const words = process.argv.slice(2), option = (name) => words.find((w) => w.startsWith(`--${name}=`))?.slice(name.length + 3), gpu = words.includes('--gpu'), folder = resolve(words.find((w) => !w.startsWith('--')) ?? 'test-results/views');
const only = option('only')?.split(','), [width, height] = (option('size') ?? '1920x1080').split('x').map(Number), backend = option('backend') ?? 'webgpu', split = option('split') ?? '', passes = split !== '' || words.includes('--passes'); await mkdir(folder, { recursive: true });
/** Chance and time run the same way every time. The clock stands still until the game is there; from then on only the frames that are asked for are drawn, so that how long something takes does not show in a picture. */
function steady() {
  let seed = 1; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; window.reseed = (n) => { seed = n; };
  let t = 0, asked = false, left = Infinity, done = null; const real = window.requestAnimationFrame.bind(window), wait = [], begun = () => left < Infinity || window.game?.graphics.frames > 3;
  const go = () => { if (asked || !wait.length || left <= 0 || (left === Infinity && begun())) return; asked = true; real(() => { if (left < Infinity) { left--; t += 1000 / 60; } for (const f of wait.splice(0)) f(t); const next = () => { asked = false; if (left <= 0) { done?.(); done = null; } go(); };
    // The game skips frames when the graphics card is behind. So each one is waited for.
    const card = left < Infinity && window.game.renderer.backend.device; if (card) card.queue.onSubmittedWorkDone().then(next); else next(); }); };
  window.requestAnimationFrame = (f) => { wait.push(f); go(); return 0; }; window.draw = (n) => new Promise((yes) => { left = n; done = yes; go(); });
}
const frames = Number(option('frames') ?? 0), server = await serve(words.includes('--land') ? [1, 1, '--development'] : undefined), pictures = [], problems = [];
try {
  const browser = await launch(gpu);
  try {
    // Before `steady`, which then holds the frames that this passes on.
    const context = await browser.newContext({ viewport: { width, height } }); if (passes) await takeFrames(context, { timers: true, split });
    const at = await open(browser, `${server.url}/?debug&backend=${backend}${option('query') ? `&${option('query')}` : ''}`, { size: { width, height }, before: steady, context }), { page } = at;
    await page.waitForFunction(() => { const g = window.game?.graphics; if (g?.failure) throw new Error(g.failure); return g?.frames > 3; }, null, { timeout: 300_000 });
    await page.addStyleTag({ content: '#menu, #hud { display: none !important }' });
    for (const [name, view] of Object.entries(VIEWS)) {
      if (only && !only.includes(name)) continue;
      const { world: w, eye, at: to } = world(view); await page.evaluate((s) => { window.reseed(7); window.game.still = s; }, { world: w, now: view.now ?? 20, eye, at: to, fov: view.fov });
      // Long enough for the bears to take the pose they should have, and the quality not to drop on the way.
      await page.evaluate(() => window.draw(6));
      const ms = frames && await page.evaluate(async (n) => {
        // The time until the graphics card is done with all of them. The browser draws none of its own in between, as this holds the page.
        const { stage, camera } = window.game, { renderer } = stage, { device, gl } = renderer.backend, done = () => device ? device.queue.onSubmittedWorkDone() : gl.finish();
        for (let i = 0; i < 20; i++) stage.render(camera); await done(); const start = performance.now(); let at = start;
        for (let i = 0; i < n; i++) { stage.render(camera); if (i % 20 === 19) await done(); } await done(); at = performance.now(); return +((at - start) / n).toFixed(2);
      }, frames); 
      // And each by itself, waited for, for the slow ones among them.
      const each = frames && await page.evaluate(async (n) => {
        const { stage, camera } = window.game, { device, gl } = stage.renderer.backend, times = [];
        for (let i = 0; i < n; i++) { const from = performance.now(); stage.render(camera); if (device) await device.queue.onSubmittedWorkDone(); else gl.finish(); times.push(performance.now() - from); }
        times.sort((a, b) => a - b); const part = (p) => +times[Math.min(n - 1, Math.floor(n * p))].toFixed(2); return { median: part(0.5), p95: part(0.95) };
      }, frames); if (frames) console.log(`${ms} ms, one at a time ${each.median}, slow ones (p95) ${each.p95}`);
      const card = passes && await page.evaluate(async (n) => {
        const { stage, camera } = window.game, { device } = stage.renderer.backend, f = window.__frames, whole = [], parts = {};
        for (let i = 0; i < n + 5; i++) {
          const timer = f.begin(); stage.render(camera); const t = await f.end(timer); await device?.queue.onSubmittedWorkDone(); if (!t || i < 5) continue;
          whole.push(t.work); for (const [part, ms] of Object.entries(t.parts ?? {})) parts[part] = (parts[part] ?? 0) + ms;
        }
        whole.sort((a, b) => a - b); return whole.length ? { median: +whole[whole.length >> 1].toFixed(2), passes: Object.entries(parts).map(([name, ms]) => ({ name, ms: +(ms / whole.length).toFixed(3) })).sort((a, b) => b.ms - a.ms) } : null;
      }, Math.max(1, Math.min(frames, 100))); if (card) { console.log(`card ${card.median} ms`); for (const p of card.passes.slice(0, 45)) console.log(`${p.ms.toFixed(3).padStart(9)}  ${p.name}`); }
      const file = join(folder, `${name}.png`); await page.screenshot({ path: file, timeout: 300_000 }); const data = await readFile(file); pictures.push({ name, ...(frames && { ms, each }), ...(card && { card }), sha256: sha256(data), ...view, tick: w.tick, eye, at: to }); problems.push(...(await examine(page, data, (await seen(page)).backend, { width, height, backend })).map((f) => `${name} ${f}`)); console.log(name);
    }
    const g = await seen(page); problems.push(...at.problems, ...g.errors);
    await writeFile(join(folder, 'record.json'), JSON.stringify({ ...revision('.', '../common', '../../arctic-engine'), backend: g.backend, card: g.card, graphics: gpu ? 'graphics card' : 'software', browser: browser.version(), size: [width, height], problems, pictures }, null, 1));
  } finally { await browser.close(); }
} finally { server.stop(); }
if (problems.length) { console.log(problems.slice(0, 5).join('\n')); process.exitCode = 1; }
