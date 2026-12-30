// Matched pictures of a preview build: the same moment with the prerendered and with the painted backdrop.
// Usage: xvfb-run -a node shots.mjs --build DIR --out DIR [--size 1280x720] [--turns 0,-90,90,180] [--backend webgpu|webgl2] [--quality medium] [--light daylight] [--hardware]
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../runtime/tools/browser.mjs';
import { serve } from '../../runtime/tools/serve.mjs';

const o = { size: '1280x720', turns: '0,-90,90,180', backend: 'webgpu', quality: 'medium', light: 'daylight', hardware: false }, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const name = argv[i].replace(/^--/, '');
  if (name === 'hardware') o.hardware = true;
  else if (!['build', 'out', 'size', 'turns', 'backend', 'quality', 'light'].includes(name) || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete argument ${argv[i]}`);
  else o[name] = argv[++i];
}
if (!o.build || !o.out) throw new Error('--build and --out are required');
const [width, height] = o.size.split('x').map(Number), out = resolve(o.out), build = resolve(o.build);
await mkdir(out, { recursive: true });
const server = await serve({ dist: build, packageDir: fileURLToPath(new URL('.', import.meta.url)) }), browser = await launch(o.backend, o), record = { ...o, shots: [], errors: [] };
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', e => record.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') record.errors.push(m.text()); });
  await page.goto(`${server.origin}/?debug&backend=${o.backend}&quality=${o.quality}&light=${o.light}`);
  await page.check('#drag');
  await page.click('#start');
  await page.waitForFunction(() => window.arcticLeap?.state().tick >= 2);
  record.graphics = await page.evaluate(() => { const { backend, startup } = window.arcticLeap.graphics(); return { backend, startup }; });
  const yaw = () => page.evaluate(() => window.arcticLeap.aim().yaw);
  const drag = async pixels => { await page.mouse.move(width / 2, height / 2); await page.mouse.down(); await page.mouse.move(width / 2 + pixels, height / 2, { steps: 2 }); await page.mouse.up(); };
  const start = await yaw();
  await drag(100);
  const perPixel = ((await yaw()) - start) / 100;
  if (!perPixel) throw new Error('Dragging does not turn the view');
  for (const turn of o.turns.split(',').map(Number)) {
    for (let k = 0; k < 6; k++) {
      const left = start + turn * Math.PI / 180 - await yaw(), rest = Math.atan2(Math.sin(left), Math.cos(left));
      if (Math.abs(rest) < 0.02) break;
      await drag(Math.max(-width * 0.45, Math.min(width * 0.45, rest / perPixel)));
    }
    // Let the camera arrive.
    const tick = await page.evaluate(() => window.arcticLeap.state().tick);
    await page.waitForFunction(t => window.arcticLeap.state().tick >= t + 45, tick);
    for (const which of ['prerendered', 'painted']) {
      if (await page.evaluate(() => document.documentElement.dataset.backdrop) !== which) await page.keyboard.press('KeyL');
      const seen = await page.evaluate(() => window.arcticLeap.state().tick);
      await page.waitForFunction(t => window.arcticLeap.state().tick >= t + 2, seen);
      const name = `turn-${turn}-${which}.png`;
      await page.screenshot({ path: join(out, name), timeout: 120000 });
      record.shots.push({ name, drawn: await page.evaluate(() => window.arcticLeap.drawn()) });
    }
  }
} finally { await browser.close(); await server.close(); }
await writeFile(join(out, 'shots.json'), JSON.stringify(record, null, 2) + '\n');
console.log(record.errors.length ? `FAIL ${record.errors.join('\n')}` : `PASS ${record.shots.length} pictures, ${record.graphics.backend}`);
process.exitCode = record.errors.length ? 1 : 0;
