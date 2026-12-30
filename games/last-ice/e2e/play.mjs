// Plays the built game in Chromium with the recorded walkthrough, takes pictures on the way, and fails on any error.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import { recording } from './record.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'test-results', only = process.argv[3]?.split(',').filter(Boolean) ?? [], level = Number(process.argv[4] ?? 1);
mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer((q, r) => {
  const file = `dist${q.url.split('?')[0].replace(/\/$/, '/index.html')}`;
  if (!existsSync(file)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); createReadStream(file).pipe(r);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = []; page.setDefaultTimeout(400000);
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) errors.push(m.text()); });
page.on('request', (q) => { if (!/^(data|blob):/.test(q.url()) && !q.url().startsWith(base)) errors.push(`outside request ${q.url()}`); });
await page.goto(`${base}?debug`);
await page.waitForFunction(() => window.lastIce, null, { timeout: 120000 });
await page.evaluate((n) => { if (n > 1) { window.lastIce.load(n); document.getElementById('pitch').textContent = window.lastIce.game.level.pitch; } }, level);
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/00-title.png` });

const { inputs, marks } = await recording(level);
// Steps through the recording without drawing, then draws a few pictures at each mark.
await page.evaluate((all) => { window.recording = all; window.lastIce.run([], 1); }, inputs);
let at = 0, n = 0;
for (const [name, tick, yaw, pitch] of marks) {
  n++;
  if (only.length && !only.includes(name)) continue;
  await page.evaluate(async ({ from, to, yaw, pitch }) => {
    const g = window.lastIce;
    g.script.push(...window.recording.slice(from, to));
    g.run([], Math.max(1, to - from - 3)); // one long step, then a few pictures
    while (g.script.length > 3) await new Promise((r) => requestAnimationFrame(r));
    g.run([], 1);
    while (g.script.length) await new Promise((r) => requestAnimationFrame(r));
    g.follow.behind(yaw ?? g.game.yaw); if (pitch !== undefined) g.follow.pitch = pitch;
    for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r));
  }, { from: at, to: tick, yaw, pitch });
  at = tick;
  await page.screenshot({ path: `${out}/${String(n).padStart(2, '0')}-${name}.png` });
}
if (!only.length || only.includes('finale')) for (const t of (level === 2 ? [1.45, 4, 18.4] : [5.95, 12.9, 19.9])) {
  await page.evaluate((t) => { window.lastIce.stop(); window.lastIce.end(t); }, t); // the ending, at three moments; the first crosses to the shore
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/99-ending-${t}.png` });
}
const info = await page.evaluate(() => ({ calls: window.lastIce.renderer.info.render, memory: window.lastIce.renderer.info.memory, ended: window.lastIce.game.ended, placed: window.lastIce.game.placed }));
console.log(JSON.stringify(info), errors.length ? errors.slice(0, 8) : 'no errors');
await browser.close(); server.close();
process.exit(errors.length || (!only.length && !info.ended) ? 1 : 0);
