// Draws the moments of the walkthrough on the real graphics card, the same way each time, so that two versions of the game can be compared.
// node e2e/views.mjs <folder of a built game> <folder for the pictures> [level] [names,with,commas] [extra address, such as renderer=webgl2]
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import { recording } from './record.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = process.argv[2] ?? 'dist', out = process.argv[3] ?? 'test-results/views', level = Number(process.argv[4] ?? 1), only = process.argv[5]?.split(',').filter(Boolean) ?? [], extra = process.argv[6] ? `&${process.argv[6]}` : '';
mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer((q, r) => { const f = `${dist}${q.url.split('?')[0].replace(/\/$/, '/index.html')}`; if (!existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(r); }).listen(0);
// With PROFILE=<folder> the browser keeps its compiled shaders for the next time. SPEED=1 also measures; run nothing else then.
const options = { channel: process.env.CHANNEL ?? 'chrome', viewport: { width: 1280, height: 720 } }, browser = process.env.PROFILE ? await chromium.launchPersistentContext(process.env.PROFILE, options) : await chromium.launch(options);
const page = await browser.newPage(process.env.PROFILE ? undefined : { viewport: options.viewport }), errors = []; page.setDefaultTimeout(240000);
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (/404/.test(m.text()) || /warning X\d+/.test(m.text())) return; if (m.type() === 'error' || /THREE|shader|WGSL|GPU/i.test(m.text())) errors.push(m.text().slice(0, 1500)); });
// Chance and time run the same way in every version.
await page.addInitScript(() => {
  let seed = 1; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; window.reseed = (n) => { seed = n; };
  let t = 0; window.pace = 1000 / 60; const real = window.requestAnimationFrame.bind(window), wait = []; let asked = false;
  window.requestAnimationFrame = (f) => { wait.push(f); if (!asked) { asked = true; real(() => { asked = false; t += window.pace; for (const g of wait.splice(0)) g(t); }); } return 0; };
});
await page.goto(`http://127.0.0.1:${server.address().port}/?debug${extra}`);
await page.waitForFunction(() => window.lastIce, null, { timeout: 240000 });
await page.addStyleTag({ content: 'body > :not(canvas):not(script) { visibility: hidden !important; } body > :not(canvas) * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
await page.evaluate((n) => { if (n > 1) window.lastIce.load(n); }, level);
await page.waitForTimeout(3000);
const { inputs, marks } = await recording(level), speed = {};
await page.evaluate((all) => { window.recording = all; }, inputs);
if (!only.length || only.includes('title')) await page.screenshot({ path: `${out}/00-title.png` });
await page.evaluate(() => window.lastIce.run([], 1));
let at = 0, n = 0;
for (const [name, tick, yaw, pitch] of marks) {
  n++; if (only.length && !only.includes(name)) continue;
  speed[name] = await page.evaluate(async ({ from, to, yaw, pitch, n, measure }) => {
    const g = window.lastIce, next = () => new Promise((r) => requestAnimationFrame(r));
    g.script.push(...window.recording.slice(from, to)); g.run([], Math.max(1, to - from - 60)); while (g.script.length > 60) await next();
    window.reseed(n * 1000 + 1); g.run([], 1); while (g.script.length) await next();
    g.follow.behind(yaw ?? g.game.yaw); if (pitch !== undefined) g.follow.pitch = pitch;
    window.pace = 1000 / 15; for (let k = 0; k < 40; k++) await next(); window.pace = 1000 / 60; for (let k = 0; k < 6; k++) await next(); // Light, fog and lamps settle.
    if (!measure) return 0;
    const began = performance.now(); for (let k = 0; k < 40; k++) await next(); return Math.round((performance.now() - began) / 40 * 10) / 10;
  }, { from: at, to: tick, yaw, pitch, n, measure: !!process.env.SPEED });
  at = tick; await page.screenshot({ path: `${out}/${String(n).padStart(2, '0')}-${name}.png` });
}
if (!only.length || only.includes('ending')) for (const t of (level === 2 ? [4, 14] : [12.9, 19])) {
  await page.evaluate(async (t) => { const next = () => new Promise((r) => requestAnimationFrame(r)); window.reseed(5); window.lastIce.stop(); for (const s of [level(), t]) { window.lastIce.end(s); for (let k = 0; k < 30; k++) await next(); } function level() { return window.lastIce.game.level.id === 2 ? 1.45 : 5.95; } }, t);
  await page.screenshot({ path: `${out}/99-ending-${t}.png` });
}
const info = await page.evaluate(() => ({ backend: document.getElementById('view').dataset.backend ?? 'webgl (old)', gpu: document.getElementById('view').dataset.gpu, calls: window.lastIce.renderer.info.render }));
writeFileSync(`${out}/report.json`, JSON.stringify({ info, milliseconds: speed, errors }, null, 1));
console.log(JSON.stringify(info), JSON.stringify(speed), errors.length ? errors.slice(0, 6) : 'no errors');
await browser.close(); server.close(); process.exit(errors.length ? 1 : 0);
