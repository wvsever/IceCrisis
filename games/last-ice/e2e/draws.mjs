// Counts what each picture asks of the graphics card, and how long the script takes for it, at the moments of the walkthrough. Nothing is really drawn, so it is quick and needs no graphics card.
// node e2e/draws.mjs <folder of a built game> [level] [names,with,commas] [file for the numbers]. With PROFILE=<folder> it also keeps where the script spends its time, to open in the developer tools of the browser.
import { writeFileSync } from 'node:fs';
import { launch, serve } from './browser.mjs';
import { recording } from './record.mjs';

const dist = process.argv[2] ?? 'dist', level = Number(process.argv[3] ?? 1), only = process.argv[4]?.split(',').filter(Boolean) ?? [], FRAMES = 24;
const server = await serve(dist), browser = await launch({ backend: 'webgpu' }), page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(900000);
page.on('pageerror', (e) => console.log('page error', e.message));
await page.addInitScript(() => {
  let seed = 1; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wait = []; let t = 0; window.requestAnimationFrame = (f) => { wait.push(f); return 0; };
  /** Draws one picture, and says how long the script took. */
  window.next = (ms = 1000 / 60) => { t += ms; const began = performance.now(); for (const f of wait.splice(0)) f(t); return performance.now() - began; };
  // Every program is the same small one and nothing is sent to the card. What WebGPU says about that does not matter.
  const make = GPUDevice.prototype.createRenderPipeline, module = GPUDevice.prototype.createShaderModule, made = new WeakMap();
  const plain = (device) => { let p = made.get(device); if (!p) { const m = module.call(device, { code: '@vertex fn v() -> @builtin(position) vec4f { return vec4f(0); } @fragment fn f() -> @location(0) vec4f { return vec4f(0); } @compute @workgroup_size(1) fn c() {}' }); p = { m, draw: make.call(device, { layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: 'rgba8unorm' }] } }), count: GPUDevice.prototype.createComputePipeline.call(device, { layout: 'auto', compute: { module: m } }) }; made.set(device, p); } return p; };
  const open = GPUAdapter.prototype.requestDevice; GPUAdapter.prototype.requestDevice = async function (...a) {
    const d = await open.apply(this, a); plain(d); d.addEventListener = () => {}; Object.defineProperty(d, 'onuncapturederror', { set() {} }); d.pushErrorScope('validation');
    GPUDevice.prototype.createShaderModule = function () { return plain(this).m; }; GPUDevice.prototype.createRenderPipeline = function () { return plain(this).draw; }; GPUDevice.prototype.createRenderPipelineAsync = async function () { return plain(this).draw; };
    GPUDevice.prototype.createComputePipeline = function () { return plain(this).count; }; GPUDevice.prototype.createComputePipelineAsync = async function () { return plain(this).count; }; GPUQueue.prototype.submit = () => {}; return d;
  };
});
await page.goto(`${server.url}/?debug&backend=webgpu`);
const pump = async (done) => { for (;;) { if (await page.evaluate(done)) return; await page.evaluate(() => { window.next(); }); await new Promise((r) => setTimeout(r, 50)); } };
await pump(() => !!window.lastIce);
if (level > 1) { await page.evaluate((n) => { window.ready = false; void window.lastIce.load(n).then(() => { window.ready = true; }); }, level); await pump(() => window.ready); }
await page.evaluate(() => {
  const r = window.lastIce.renderer, b = r.backend, draw = b.draw, { traverse } = Object.getPrototypeOf(Object.getPrototypeOf(window.lastIce.world.scene));
  window.noted = null; window.pieces = [0, 0];
  for (const pass of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype]) for (const name of ['draw', 'drawIndexed']) { const usual = pass[name]; pass[name] = function (count, many = 1, ...rest) { window.pieces[0]++; window.pieces[1] += count / 3 * many; return usual.call(this, count, many, ...rest); }; }
  const what = (o) => { const way = []; for (let p = o; p && !p.isScene; p = p.parent) way.unshift(p.name || p.type); return way.join('/'); };
  b.draw = function (one, info) {
    const before = window.pieces[1], drawn = draw.call(this, one, info);
    if (window.noted) {
      const t = r.getRenderTarget(), m = one.material, kind = m.isShadowPassMaterial ? `shadow ${t?.width}x${t?.height}` : one.object.isQuadMesh ? 'whole picture' : m.colorWrite === false ? 'depth first' : m.type === 'NodeMaterial' && m.fragmentNode && one.scene.overrideMaterial ? 'hollows' : t && t.width !== r.domElement.width ? `mirror ${t.width}x${t.height}` : 'picture';
      const source = one.object.material;
      window.noted.push([kind, what(one.object), (Array.isArray(source) ? source[0] : source).name || (Array.isArray(source) ? source[0] : source).type, window.pieces[1] - before]);
    }
    return drawn;
  };
});
const { inputs, marks } = await recording(level), all = {}; let at = 0;
const cdp = process.env.PROFILE ? await page.context().newCDPSession(page) : null; if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); }
for (const [name, tick, yaw, pitch] of marks) {
  if (only.length && !only.includes(name)) continue;
  await page.evaluate(({ steps, yaw, pitch }) => {
    const g = window.lastIce, { game } = g; for (const s of steps.slice(0, -60)) { game.step(s); game.events.length = 0; }
    g.run(steps.slice(-60), 1); while (g.script.length) window.next();
    g.follow.behind(yaw ?? game.yaw); if (pitch !== undefined) g.follow.pitch = pitch;
    for (let k = 0; k < 40; k++) window.next(1000 / 15); for (let k = 0; k < 10; k++) window.next();
  }, { steps: inputs.slice(at, tick), yaw, pitch });
  const time = (count) => page.evaluate((count) => { const times = []; for (let k = 0; k < count; k++) times.push(window.next()); return times; }, count);
  const times = await time(FRAMES); if (cdp) { await cdp.send('Profiler.start'); await time(FRAMES * 2); writeFileSync(`${process.env.PROFILE}/${level}-${name}.cpuprofile`, JSON.stringify((await cdp.send('Profiler.stop')).profile)); }
  const [noted, pieces, triangles] = await page.evaluate((count) => { window.noted = []; window.pieces = [0, 0]; for (let k = 0; k < count; k++) window.next(); const { noted } = window; window.noted = null; return [noted, ...window.pieces.map((n) => n / count)]; }, FRAMES);
  at = tick; times.sort((a, b) => a - b); const passes = {}, things = {}; for (const [kind, way, material, many] of noted) { passes[kind] = (passes[kind] ?? 0) + 1 / FRAMES; const key = `${way} · ${material}`; (things[key] ??= {})[kind] = (things[key][kind] ?? 0) + 1 / FRAMES; things[key].triangles = (things[key].triangles ?? 0) + many / FRAMES; }
  const draws = noted.length / FRAMES, ms = times[times.length >> 1], round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));
  all[name] = { draws, ms, pieces, triangles, passes, things };
  console.log(name.padEnd(9), String(Math.round(draws)).padStart(5), 'draws', (triangles / 1e6).toFixed(1).padStart(5), 'million triangles', ms.toFixed(1).padStart(6), 'ms', JSON.stringify(round(passes)));
}
const list = Object.values(all), mean = (f) => list.reduce((a, x) => a + f(x), 0) / list.length; console.log('mean'.padEnd(9), String(Math.round(mean((x) => x.draws))).padStart(5), 'draws', mean((x) => x.triangles / 1e6).toFixed(1).padStart(5), 'million triangles', mean((x) => x.ms).toFixed(1).padStart(6), 'ms');
if (process.argv[5]) writeFileSync(process.argv[5], JSON.stringify(all, null, 1));
await browser.close(); server.stop(); process.exit(0);
