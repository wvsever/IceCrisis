// Plays the built game with the recorded walkthrough, takes pictures on the way, and fails on any error or when another backend draws than was asked for.
// node e2e/play.mjs [folder] [names,with,commas] [level] [--backend=webgpu|webgl2] [--gpu]
import { mkdirSync } from 'node:fs';
import { launch, listen, options, seen, serve, SOFTWARE, witness } from './browser.mjs';
import { recording } from './record.mjs';

const { words, gpu = false, backend = 'webgpu' } = options({ gpu: true, backend: ['webgpu', 'webgl2'] }), out = words[0] ?? 'test-results', only = words[1]?.split(',').filter(Boolean) ?? [], level = Number(words[2] ?? 1);
mkdirSync(out, { recursive: true });
const server = await serve(), base = `${server.url}/`, browser = await launch({ gpu, backend });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = []; page.setDefaultTimeout(400000);
await witness(page); listen(page, (e) => errors.push(e));
page.on('request', (q) => { if (!/^(data|blob):/.test(q.url()) && !q.url().startsWith(base)) errors.push(`outside request ${q.url()}`); });
await page.goto(`${base}?debug&backend=${backend}`);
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
const real = await seen(page), right = real.backend === backend && real.presented > 0 && (SOFTWARE.test(real.card) || real.software) !== gpu;
const info = await page.evaluate(() => ({ calls: window.lastIce.renderer.info.render, memory: window.lastIce.renderer.info.memory, ended: window.lastIce.game.ended, placed: window.lastIce.game.placed }));
console.log(JSON.stringify({ backend: real.backend, card: real.card, right }), JSON.stringify(info), errors.length ? errors.slice(0, 8) : 'no errors');
await browser.close(); server.stop();
process.exit(errors.length || real.errors.length || !right || (!only.length && !info.ended) ? 1 : 0);
