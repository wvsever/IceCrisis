// Draws the moments of the walkthrough on the real graphics card, the same way each time, so that two versions of the game can be compared.
// node e2e/views.mjs <folder of a built game> <folder for the pictures> [level] [names,with,commas] [extra address, such as backend=webgl2]
import { mkdirSync, writeFileSync } from 'node:fs';
import { examine } from '../../../arctic-engine/e2e/pictures.ts';
import { chromium, launch, serve } from './browser.mjs';
import { recording } from './record.mjs';

const dist = process.argv[2] ?? 'dist', out = process.argv[3] ?? 'test-results/views', level = Number(process.argv[4] ?? 1), only = process.argv[5]?.split(',').filter(Boolean) ?? [], extra = process.argv[6] ? `&${process.argv[6]}` : '';
mkdirSync(out, { recursive: true });
const server = await serve(dist);
// SOFTWARE=1 draws without a graphics card: slow, for how things look and never for speed. With PROFILE=<folder> the browser keeps its compiled shaders for the next time. SPEED=300 also times that many frames at each moment, each until the graphics card is done with it and without waiting for the screen; run nothing else then.
// SIZE=1280x720 is the size of the pictures. In software the way to a moment is drawn small, as a large picture takes seconds; only the last frames before a picture have its size.
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number), large = { width, height }, small = process.env.SOFTWARE ? { width: 160, height: 90 } : large;
// And a frame takes a second or more there, however small, so the same time passes in fewer and longer steps.
const quick = !!process.env.SOFTWARE;
const speedy = process.env.SPEED ? Math.max(40, Number(process.env.SPEED) || 0) : 0;
const options = { channel: process.env.CHANNEL ?? 'chrome', viewport: small, args: speedy ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] }, browser = process.env.PROFILE ? await chromium.launchPersistentContext(process.env.PROFILE, options) : process.env.SOFTWARE ? await launch({ backend: /webgl2/.test(extra) ? 'webgl2' : 'webgpu' }) : await chromium.launch(options);
const page = await browser.newPage(process.env.PROFILE ? undefined : { viewport: options.viewport }), errors = []; page.setDefaultTimeout(process.env.SOFTWARE ? 1800000 : 240000);
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (/404/.test(m.text()) || /warning X\d+/.test(m.text())) return; if (m.type() === 'error' || /THREE|shader|WGSL|GPU/i.test(m.text())) errors.push(m.text().slice(0, 1500)); });
// Chance and time run the same way in every version. Once the game is there it draws only the frames it is told to, so that how long something takes does not show in a picture.
await page.addInitScript(() => {
  let seed = 1; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; window.reseed = (n) => { seed = n; };
  let t = 0, asked = false, left = Infinity, done = null; window.pace = 1000 / 60; const real = window.requestAnimationFrame.bind(window), wait = [];
  const go = () => { if (asked || !wait.length || (window.lastIce && left <= 0)) return; asked = true; real(() => { asked = false; if (window.lastIce) left--; t += window.pace; for (const g of wait.splice(0)) g(t); if (left <= 0) { done?.(); done = null; } go(); }); };
  window.requestAnimationFrame = (f) => { wait.push(f); go(); return 0; };
  /** Draws so many frames and no more. */
  window.frames = (n) => new Promise((yes) => { left = n; done = yes; go(); });
  /** Draws freely while something is prepared. */
  window.freely = async (work) => { left = Infinity; go(); try { return await work(); } finally { left = 0; } };
});
await page.goto(`${server.url}/?debug${quick && !/far=/.test(extra) ? '&far=1024' : ''}${extra}`);
await page.waitForFunction(() => window.lastIce, null, { timeout: 600000 });
// On the way nobody sees the picture, so in software neither it nor what water mirrors is drawn: a frame with everything takes half a minute there. No pass uses the picture before it.
// The shadows take seconds as well; they start again shortly before a picture, which gives every part of them a turn.
if (quick) await page.evaluate(() => { const g = window.lastIce, r = g.renderer, render = r.render; window.blind = window.shade = true; r.render = function (scene, camera) { if (!window.blind || (camera !== g.follow.camera && scene !== g.world.scene)) return render.call(this, scene, camera); };
  const { shadows } = g.world, draw = shadows.draw; shadows.draw = function (...a) { if (!window.blind || window.shade) return draw.apply(this, a); }; });
await page.addStyleTag({ content: 'body > :not(canvas):not(script) { visibility: hidden !important; } body > :not(canvas) * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
await page.evaluate((n) => n > 1 ? window.freely(() => window.lastIce.load(n)) : undefined, level);
await page.evaluate(async (count) => { window.reseed(3); if (count < 240) window.pace = 100; await window.frames(count); window.pace = 1000 / 60; }, !quick ? 240 : !only.length || only.includes('title') ? 30 : 2); // The light of a new level settles.
const { inputs, marks } = await recording(level), speed = {};
await page.evaluate((all) => { window.recording = all; }, inputs);
/** The size reaches the game as a resize event, which comes with the next frame of the browser. */
const resize = async (size) => { if (small === large) return; await page.setViewportSize(size); await page.waitForFunction((w) => innerWidth === w && document.getElementById('view').width === w, size.width, { polling: 50 }); };
const shoot = async (name) => { await resize(large); await page.evaluate(async () => { window.blind = false; await window.frames(3); window.blind = true; }); const png = await page.screenshot({ path: `${out}/${name}.png` }), drew = await page.evaluate(() => document.getElementById('view').dataset.backend ?? null); errors.push(...(await examine(page, png, drew, { ...large, backend: drew })).map((f) => `${name} ${f}`)); await resize(small); console.log(name); };
if (!only.length || only.includes('title')) await shoot('00-title');
await page.evaluate(() => window.lastIce.run([], 1));
let at = 0, n = 0;
for (const [name, tick, yaw, pitch] of marks) {
  n++; if (only.length && !only.includes(name)) continue;
  speed[name] = await page.evaluate(async ({ from, to, yaw, pitch, n, measure, quick }) => {
    const g = window.lastIce, next = () => window.frames(1); window.shade = !quick;
    g.script.push(...window.recording.slice(from, to)); g.run([], Math.max(1, to - from - 60)); while (g.script.length > 60) await next();
    window.reseed(n * 1000 + 1); g.run([], quick ? 5 : 1); window.pace = quick ? 5000 / 60 : 1000 / 60; while (g.script.length) await next();
    g.follow.behind(yaw ?? g.game.yaw); if (pitch !== undefined) g.follow.pitch = pitch;
    window.pace = quick ? 100 : 1000 / 15; for (let k = 0; k < (quick ? 20 : 40); k++) { window.shade ||= k >= 18; await next(); } window.pace = 1000 / 60; if (!quick) for (let k = 0; k < 6; k++) await next(); // Light, fog and lamps settle.
    if (!measure) return 0;
    const { device, gl } = g.renderer.backend, times = []; for (let k = 0; k < measure; k++) { const began = performance.now(); await next(); if (device) await device.queue.onSubmittedWorkDone(); else gl?.finish(); times.push(performance.now() - began); }
    times.sort((a, b) => a - b); const part = (p) => Math.round(times[Math.min(measure - 1, Math.floor(measure * p))] * 100) / 100; return { median: part(0.5), p95: part(0.95), frames: measure };
  }, { from: at, to: tick, yaw, pitch, n, measure: speedy, quick });
  at = tick; await shoot(`${String(n).padStart(2, '0')}-${name}`);
}
if (!only.length || only.includes('ending')) for (const t of (level > 1 ? [4, 14] : [12.9, 19])) {
  await page.evaluate(async ({ t, n }) => { const next = () => window.frames(1); window.reseed(5); window.lastIce.stop(); for (const s of [level(), t]) { window.lastIce.end(s); for (let k = 0; k < n; k++) await next(); } function level() { return window.lastIce.game.level.id > 1 ? 1.45 : 5.95; } }, { t, n: quick ? 4 : 30 });
  await shoot(`99-ending-${t}`);
}
const info = await page.evaluate(() => ({ backend: document.getElementById('view').dataset.backend ?? 'webgl (old)', gpu: document.getElementById('view').dataset.gpu, calls: window.lastIce.renderer.info.render }));
writeFileSync(`${out}/report.json`, JSON.stringify({ info, milliseconds: speed, errors }, null, 1));
console.log(JSON.stringify(info), JSON.stringify(speed), errors.length ? errors.slice(0, 6) : 'no errors');
await browser.close(); server.stop(); process.exit(errors.length ? 1 : 0);
