// Frame times of a preview build on the graphics card of this computer, alternating between the two backdrops in one session.
// Usage: node measure.mjs --build DIR --out FILE [--size 1920x1080] [--rounds 3] [--quality high] [--channel msedge|chrome]
// Opens a visible browser window with its frame limit off. Keep it in front with the screen unlocked, and stop other heavy work first.
// The drawn size is held at 100%, so both backdrops do the same amount of work.
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../runtime/tools/serve.mjs';

const o = { size: '1920x1080', rounds: '3', quality: 'high', channel: 'msedge' }, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const name = argv[i].replace(/^--/, '');
  if (!['build', 'out', 'size', 'rounds', 'quality', 'channel'].includes(name) || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete argument ${argv[i]}`);
  o[name] = argv[i + 1];
}
if (!o.build || !o.out) throw new Error('--build and --out are required');
const [width, height] = o.size.split('x').map(Number), FRAMES = 700; // the game keeps the latest 600
const { chromium } = createRequire(new URL('../../../games/arctic-leap/game/package.json', import.meta.url))('@playwright/test');
const server = await serve({ dist: resolve(o.build), packageDir: fileURLToPath(new URL('.', import.meta.url)) });
const browser = await chromium.launch({ channel: process.env.AF_CHROMIUM ? undefined : o.channel, executablePath: process.env.AF_CHROMIUM, headless: false, args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const result = { settings: o, browser: browser.version(), errors: [], runs: [] };
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(180000);
  page.on('pageerror', e => result.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') result.errors.push(m.text()); });
  await page.goto(`${server.origin}/?debug&backend=webgpu&quality=${o.quality}&light=daylight&fullsize`);
  result.adapter = await page.evaluate(async () => { const i = (await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }))?.info; return i && { vendor: i.vendor, architecture: i.architecture, description: i.description, isFallbackAdapter: i.isFallbackAdapter }; });
  await page.check('#drag'); await page.click('#start');
  const frames = n => page.evaluate(count => new Promise(done => { const next = () => count-- > 0 ? requestAnimationFrame(next) : done(); next(); }), n);
  await page.waitForFunction(() => window.arcticLeap?.state().tick >= 2);
  await frames(FRAMES); // the first ones include loading and compiling
  for (let round = 0; round < Number(o.rounds); round++) for (const which of round % 2 ? ['prerendered', 'painted'] : ['painted', 'prerendered']) {
    if (await page.evaluate(() => document.documentElement.dataset.backdrop) !== which) await page.keyboard.press('KeyL');
    await frames(FRAMES);
    const r = await page.evaluate(() => window.arcticLeap.drawn());
    if (r.share !== 1) throw new Error(`Drawn at ${r.share} of the full size`);
    result.runs.push({ round, which, focused: await page.evaluate(() => document.hasFocus() && document.visibilityState === 'visible'), share: r.share, frame: r.frame, cpu: r.cpu, gpu: r.webgpuTiming?.timestamp, fence: r.webgpuTiming?.queueFence, passes: r.passes, width: r.width, height: r.height });
    console.log(round, which, `frame p50 ${r.frame.p50?.toFixed(2)} p95 ${r.frame.p95?.toFixed(2)} ms, GPU p50 ${r.webgpuTiming?.timestamp?.elapsed?.p50?.toFixed(2)} ms, drawn at ${Math.round(r.share * 100)}% size`);
  }
} finally { await browser.close(); await server.close(); }
await writeFile(resolve(o.out), JSON.stringify(result, null, 2) + '\n');
if (result.errors.length || result.adapter?.isFallbackAdapter !== false) { console.error('Not usable:', result.errors.join('\n') || `adapter ${JSON.stringify(result.adapter)}`); process.exitCode = 1; }
