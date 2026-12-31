/** What the browser checks share: options, the server, the browser, and a witness that sees for itself which graphics a page uses. */
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from '@playwright/test';

export const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

/** `--backend=webgpu`, `--gpu` and the like, and the other words in order. Unknown options are an error, and a `list` may be given more than once. */
export function options(known) {
  const words = [], found = {};
  for (const a of process.argv.slice(2)) {
    const [, name, value] = /^--([^=]+)(?:=(.*))?$/.exec(a) ?? [];
    if (!name) words.push(a);
    else if (!(name in known) || (Array.isArray(known[name]) && !known[name].includes(value))) { console.error(`Unknown option ${a}`); process.exit(2); }
    else if (known[name] === 'list') (found[name] ??= []).push(value ?? '');
    else found[name] = value ?? true;
  }
  return { words, ...found };
}

/**
 * Real graphics card: installed Chrome (or CHANNEL=msedge), without a switch that turns WebGPU on, as players have it.
 * Software: Playwright's Chromium with SwiftShader (or CHANNEL=chrome), for computers without a graphics card.
 */
export function launch({ gpu, backend = 'webgpu', args = [], headless = true }) {
  if (gpu) return chromium.launch({ channel: process.env.CHANNEL ?? 'chrome', headless, args });
  const flags = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  if (backend === 'webgpu') {
    flags.push('--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader');
    // On Linux the page and WebGPU have to share Vulkan, as in Arctic Leap's software checks.
    if (process.platform === 'linux') flags.push('--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader');
  }
  return chromium.launch({ channel: process.env.CHANNEL ?? 'chromium', headless, args: [...flags, ...args] });
}

/** Runs the server on a free port. `root` is the game folder it belongs to, and `before` are words for Node itself. */
export async function serve(root = '.', before = []) {
  const port = 8100 + Math.floor(Math.random() * 800), url = `http://localhost:${port}`;
  const server = spawn(process.execPath, [...before, join(root, 'server/main.ts')], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'] });
  const until = Date.now() + 60_000;
  for (;;) {
    if (server.exitCode !== null) throw new Error(`The server stopped: ${server.exitCode}`);
    try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return { url, port, stop: () => server.kill() }; } catch { /* Not there yet. */ }
    if (Date.now() > until) { server.kill(); throw new Error('The server does not answer. Is there a build in dist/?'); }
    await new Promise((r) => setTimeout(r, 200));
  }
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };
/** Serves the files of a build in another folder, such as the preview with Factory objects. There is no race server behind it: for pictures only. */
export async function files(folder) {
  const root = resolve(folder); await stat(join(root, 'index.html'));
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname), file = join(root, path === '/' ? 'index.html' : path), info = file.startsWith(root + sep) ? await stat(file).catch(() => null) : null;
    if (!info?.isFile()) return void response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': info.size }); createReadStream(file).pipe(response);
  });
  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  const { port } = server.address(); return { url: `http://localhost:${port}`, port, stop: () => server.close() };
}

/** Runs in the page before the game. It does not ask the game: it notes what the game asks of the browser. */
function watch() {
  const seen = { context: null, adapter: null, presented: 0, errors: [], gl: null };
  window.__graphics = seen;
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const context = get.call(this, type, ...rest);
    if (context && this.id === 'view') { seen.context = type; if (type === 'webgl2') seen.gl = context; }
    return context;
  };
  // A picture on a WebGL canvas: the drawing that goes to the canvas itself and not to a target of the game.
  const gl = WebGL2RenderingContext.prototype, bind = gl.bindFramebuffer; let target = null;
  gl.bindFramebuffer = function (where, buffer) { if (this === seen.gl && where !== this.READ_FRAMEBUFFER) target = buffer; return bind.call(this, where, buffer); };
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer']) { const draw = gl[name]; gl[name] = function (...a) { if (this === seen.gl && !target) seen.presented++; return draw.apply(this, a); }; }
  if (typeof GPUAdapter === 'undefined') return;
  const adapt = GPU.prototype.requestAdapter, open = GPUAdapter.prototype.requestDevice, texture = GPUCanvasContext.prototype.getCurrentTexture;
  GPU.prototype.requestAdapter = async function (...a) { const adapter = await adapt.apply(this, a); if (adapter) { const { vendor, architecture, description, isFallbackAdapter } = adapter.info; seen.adapter = { vendor, architecture, description, isFallbackAdapter }; } return adapter; };
  GPUAdapter.prototype.requestDevice = async function (...a) { const device = await open.apply(this, a); seen.lose = () => device.destroy(); device.addEventListener('uncapturederror', (e) => seen.errors.push(e.error.message)); return device; };
  GPUCanvasContext.prototype.getCurrentTexture = function () { seen.presented++; return texture.call(this); };
}
export const witness = (page) => page.addInitScript(watch);

/** What the page really uses: the kind of canvas it opened, and the graphics card behind it. */
export const seen = (page) => page.evaluate(() => {
  const { context, adapter, presented, errors, gl } = window.__graphics, e = gl?.getExtension('WEBGL_debug_renderer_info');
  return { backend: context, card: context === 'webgpu' ? Object.values(adapter ?? {}).filter((v) => typeof v === 'string' && v).join(' ') : gl ? String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '', software: context === 'webgpu' && adapter?.isFallbackAdapter === true, presented, errors };
});

/** Errors of a page, and warnings about graphics. `allow` is for a warning that a check brings about itself. */
export function listen(page, tell, allow) {
  page.on('pageerror', (e) => tell(`page error: ${e.message}`));
  page.on('console', (m) => {
    const text = m.text();
    // Chrome says this about reading back a picture, which only these checks do.
    if (/GPU stall due to ReadPixels/.test(text) || allow?.test(text)) return;
    if (m.type() === 'error' || (m.type() === 'warning' && /shader|WebGL|WebGPU|GPU|WGSL|pipeline|TSL|THREE\.(?!BufferGeometry)/i.test(text))) tell(`${m.type()}: ${text.slice(0, 600)}`);
  });
}
