/** What the browser checks share: options, the server, the browser, and a witness that sees for itself which graphics a page uses. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');

export const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

/** `--backend=webgpu`, `--gpu` and the like, and the other words in order. Unknown options are an error. */
export function options(known) {
  const words = [], found = {};
  for (const a of process.argv.slice(2)) {
    const [, name, value] = /^--([^=]+)(?:=(.*))?$/.exec(a) ?? [];
    if (!name) words.push(a);
    else if (!(name in known) || (Array.isArray(known[name]) && !known[name].includes(value))) { console.error(`Unknown option ${a}`); process.exit(2); }
    else found[name] = value ?? true;
  }
  return { words, ...found };
}

/**
 * Real graphics card: installed Chrome (or CHANNEL=msedge), without a switch that turns WebGPU on, as players have it.
 * Software: Playwright's Chromium with SwiftShader (or CHANNEL=chrome), for computers without a graphics card.
 */
export function launch({ gpu, backend = 'webgpu', args = [] }) {
  if (gpu) return chromium.launch({ channel: process.env.CHANNEL ?? 'chrome', args });
  const flags = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  if (backend === 'webgpu') {
    flags.push('--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader');
    // On Linux the page and WebGPU have to share Vulkan, as in Arctic Leap's software checks.
    if (process.platform === 'linux') flags.push('--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader');
  }
  return chromium.launch({ channel: process.env.CHANNEL ?? 'chromium', args: [...flags, ...args] });
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
/** Serves a built game on a free port. */
export async function serve(folder = 'dist') {
  if (!existsSync(`${folder}/index.html`)) throw new Error(`There is no build in ${folder}/`);
  const server = createServer((q, r) => {
    const file = `${folder}${decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')}`;
    if (file.includes('..') || !existsSync(file) || !statSync(file).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); createReadStream(file).pipe(r);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, stop: () => { server.close(); server.closeAllConnections(); } };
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
    // Advice about speed: from Chrome about reading back a picture, which only these checks do, and from the software driver.
    if (/GPU stall due to ReadPixels|GL Driver Message \(OpenGL, Performance, GL_CLOSE_PATH_NV, High\): Running out of reserved|favicon|404/.test(text) || allow?.test(text)) return;
    if (m.type() === 'error' || (m.type() === 'warning' && /shader|WebGL|WebGPU|GPU|WGSL|pipeline|TSL|THREE\.(?!BufferGeometry)/i.test(text))) tell(`${m.type()}: ${text.slice(0, 600)}`);
  });
}
