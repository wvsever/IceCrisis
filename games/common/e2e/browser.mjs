/** What the browser checks of the games on foot share. Run from the folder of a game: its packages are used. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(join(process.cwd(), 'package.json'))('@playwright/test');
export const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;
/** With `gpu` the installed Chrome as players have it. Without it Chromium with SwiftShader: that shows which backend really runs, and nothing about speed. */
export function launch(gpu) {
  if (gpu) return chromium.launch({ channel: process.env.CHANNEL ?? 'chrome' });
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'];
  if (process.platform === 'linux') args.push('--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader');
  return chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args } : { channel: 'chromium', args });
}
/** Waiting for the page, a button or a picture in software: a busy runner needs more than the usual 30 seconds. */
const PATIENCE = 120_000;
/** `at` is a seed and a second at which the match is met, played by computer bears. */
export async function serve(at) {
  const port = 8200 + Math.floor(Math.random() * 1500), url = `http://localhost:${port}`, server = spawn(process.execPath, at ? ['e2e/at.ts', ...at.map(String)] : ['server/main.ts'], { env: { ...process.env, PORT: String(port), GRACE_SECONDS: process.env.GRACE_SECONDS ?? '180' }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (const until = Date.now() + 30_000; ;) {
    if (server.exitCode !== null) throw new Error(`The server stopped: ${server.exitCode}`);
    try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return { url, stop: () => server.kill() }; } catch { /* Not there yet. */ }
    if (Date.now() > until) { server.kill(); throw new Error('The server does not answer'); } await new Promise((r) => setTimeout(r, 150));
  }
}
/** Notes in the page what the game asks of the browser, without asking the game. */
function watch() {
  const seen = window.__graphics = { context: null, adapter: null, presented: 0, errors: [] }, get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) { const c = get.call(this, type, ...rest); if (c && this.id === 'view') { seen.context = type; if (type === 'webgl2') { const e = c.getExtension('WEBGL_debug_renderer_info'); seen.adapter = String(c.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : c.RENDERER)); } } return c; };
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced']) { const gl = WebGL2RenderingContext.prototype, draw = gl[name]; gl[name] = function (...a) { if (seen.context === 'webgl2') seen.presented++; return draw.apply(this, a); }; }
  if (typeof GPUAdapter === 'undefined') return;
  const adapt = GPU.prototype.requestAdapter, open = GPUAdapter.prototype.requestDevice, texture = GPUCanvasContext.prototype.getCurrentTexture;
  GPU.prototype.requestAdapter = async function (...a) { const r = await adapt.apply(this, a); if (r) seen.adapter = [r.info.vendor, r.info.architecture, r.info.description].filter(Boolean).join(' '); return r; };
  GPUAdapter.prototype.requestDevice = async function (...a) { const d = await open.apply(this, a); seen.lose = () => d.destroy(); d.addEventListener('uncapturederror', (e) => seen.errors.push(e.error.message)); return d; };
  GPUCanvasContext.prototype.getCurrentTexture = function () { seen.presented++; return texture.call(this); };
}
/** A page that is watched, with everything that goes wrong in it. */
export async function open(browser, url, { size = { width: 1280, height: 720 }, before, context } = {}) {
  const c = context ?? await browser.newContext({ viewport: size }), page = await c.newPage(), problems = []; page.setDefaultTimeout(PATIENCE); await page.addInitScript(watch); if (before) await page.addInitScript(before);
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { const t = m.text(); if (/GL Driver Message \(OpenGL, Performance/.test(t)) return; if (m.type() === 'error' || (m.type() === 'warning' && /shader|WebGL|WebGPU|WGSL|pipeline|TSL|THREE\./i.test(t))) problems.push(`${m.type()}: ${t.slice(0, 500)}`); });
  await page.goto(url); return { page, context: c, problems };
}
export const seen = (page) => page.evaluate(() => { const { context, adapter, presented, errors } = window.__graphics; return { context, adapter, presented, errors }; });
export const drawn = (page, n = 4) => page.waitForFunction((k) => { const g = window.game?.graphics; if (g?.failure) throw new Error(g.failure); return g?.frames > k; }, n, { timeout: 150_000 });
