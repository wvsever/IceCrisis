/** What the browser checks of all games share: options, servers, the browser, and a witness that sees for itself which graphics a page uses. A game hands in its own Playwright. */
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';

export const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

/** As much of Playwright's page as is used here. */
export interface Page {
  addInitScript(script: () => void): Promise<unknown>;
  evaluate<T>(run: () => T): Promise<T>;
  on(event: 'pageerror', hear: (e: Error) => void): unknown;
  on(event: 'console', hear: (m: { type(): string; text(): string }) => void): unknown;
}

type Known = Record<string, true | readonly string[] | 'text' | 'number' | 'list'>;
/** `--backend=webgpu`, `--gpu` and the like, and the other words in order. Unknown options are an error, and a `list` may be given more than once. */
export function options(known: Known, given = process.argv.slice(2)): { words: string[]; [name: string]: any } {
  const words: string[] = [], found: Record<string, any> = {};
  for (const a of given) {
    const [, name, value] = /^--([^=]+)(?:=(.*))?$/.exec(a) ?? [], kind = name === undefined ? undefined : known[name];
    if (name === undefined) words.push(a);
    else if (kind === undefined || (Array.isArray(kind) && !kind.includes(value))) { console.error(`Unknown option ${a}`); process.exit(2); }
    else if (kind === 'list') (found[name] ??= []).push(value ?? '');
    else found[name] = value ?? true;
  }
  return { words, ...found };
}

export interface Start { gpu?: boolean; backend?: string; args?: readonly string[]; headless?: boolean }
/** The switches with which Chromium draws without a graphics card. */
export function software(backend = 'webgpu', platform: string = process.platform): string[] {
  const flags = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  if (backend === 'webgpu') {
    flags.push('--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader');
    // On Linux the page and WebGPU have to share Vulkan, as in Arctic Leap's software checks.
    if (platform === 'linux') flags.push('--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader');
  }
  return flags;
}
/**
 * Real graphics card: installed Chrome (or CHANNEL=msedge), without a switch that turns WebGPU on, as players have it.
 * Software: Playwright's Chromium with SwiftShader (or CHANNEL=chrome, or the one at CHROME_PATH), for computers without a graphics card. It shows which backend really runs, and nothing about speed.
 */
export function launch<B>(chromium: { launch(o: object): Promise<B> }, { gpu = false, backend, args = [], headless = true }: Start = {}): Promise<B> {
  if (gpu) return chromium.launch({ channel: process.env.CHANNEL ?? 'chrome', headless, args: [...args] });
  const { CHROME_PATH } = process.env, which = CHROME_PATH ? { executablePath: CHROME_PATH } : { channel: process.env.CHANNEL ?? 'chromium' };
  return chromium.launch({ ...which, headless, args: [...software(backend), ...args] });
}

/** Runs the server of a game on a free port, as `node <words>`, and waits until it answers. */
export async function run(words: readonly string[], { env = {}, patience = 60_000 }: { env?: Record<string, string>; patience?: number } = {}) {
  const port = 8100 + Math.floor(Math.random() * 1600), url = `http://localhost:${port}`;
  const server = spawn(process.execPath, words, { env: { ...process.env, ...env, PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (const until = Date.now() + patience; ;) {
    if (server.exitCode !== null) throw new Error(`The server stopped: ${server.exitCode}`);
    try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return { url, port, stop: () => { server.kill(); } }; } catch { /* Not there yet. */ }
    if (Date.now() > until) { server.kill(); throw new Error('The server does not answer. Is there a build in dist/?'); }
    await new Promise((r) => setTimeout(r, 200));
  }
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
/** Serves the files of a build on a free port, with no game server behind it. */
export async function files(folder: string) {
  const root = resolve(folder); await stat(join(root, 'index.html')).catch(() => { throw new Error(`There is no build in ${folder}`); });
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url!, 'http://x').pathname), file = join(root, path.endsWith('/') ? `${path}index.html` : path), info = file.startsWith(root + sep) ? await stat(file).catch(() => null) : null;
    if (!info?.isFile()) return void response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': info.size }); createReadStream(file).pipe(response);
  });
  await new Promise<void>((done, fail) => { server.once('error', fail).listen(0, '127.0.0.1', done); });
  const { port } = server.address() as AddressInfo; return { url: `http://127.0.0.1:${port}`, port, stop: () => { server.close(); server.closeAllConnections(); } };
}

/** Runs in the page before the game, so it uses nothing outside itself. It does not ask the game: it notes what the game asks of the browser, for the canvas called `view`. */
function watch() {
  const seen: any = { context: null, adapter: null, presented: 0, errors: [], gl: null };
  (window as any).__graphics = seen;
  const get: any = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    const context = get.call(this, type, ...rest);
    if (context && this.id === 'view') { seen.context = type; if (type === 'webgl2') seen.gl = context; }
    return context;
  } as any;
  // A picture on a WebGL canvas: the drawing that goes to the canvas itself and not to a target of the game.
  const gl: any = WebGL2RenderingContext.prototype, bind = gl.bindFramebuffer; let target: unknown = null;
  gl.bindFramebuffer = function (where: number, buffer: unknown) { if (this === seen.gl && where !== this.READ_FRAMEBUFFER) target = buffer; return bind.call(this, where, buffer); };
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer']) { const draw = gl[name]; gl[name] = function (...a: unknown[]) { if (this === seen.gl && !target) seen.presented++; return draw.apply(this, a); }; }
  if (typeof GPUAdapter === 'undefined') return;
  const adapt: any = GPU.prototype.requestAdapter, open: any = GPUAdapter.prototype.requestDevice, texture = GPUCanvasContext.prototype.getCurrentTexture;
  GPU.prototype.requestAdapter = async function (...a) { const adapter = await adapt.apply(this, a); if (adapter) { const { vendor, architecture, description, isFallbackAdapter } = adapter.info; seen.adapter = { vendor, architecture, description, isFallbackAdapter }; } return adapter; };
  GPUAdapter.prototype.requestDevice = async function (...a) { const device = await open.apply(this, a); seen.lose = () => device.destroy(); device.addEventListener('uncapturederror', (e: GPUUncapturedErrorEvent) => seen.errors.push(e.error.message)); return device; };
  GPUCanvasContext.prototype.getCurrentTexture = function () { seen.presented++; return texture.call(this); };
}
export const witness = (page: Pick<Page, 'addInitScript'>) => page.addInitScript(watch);

export interface Seen { /** The kind of canvas the page opened. */ backend: string | null; /** The graphics card behind it. */ card: string; software: boolean; /** Pictures that went to the canvas. */ presented: number; /** What WebGPU complained about. */ errors: string[] }
/** What the page really uses. */
export const seen = (page: Pick<Page, 'evaluate'>): Promise<Seen> => page.evaluate(() => {
  const { context, adapter, presented, errors, gl } = (window as any).__graphics, e = gl?.getExtension('WEBGL_debug_renderer_info');
  return { backend: context, card: context === 'webgpu' ? Object.values(adapter ?? {}).filter((v) => typeof v === 'string' && v).join(' ') : gl ? String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '', software: context === 'webgpu' && adapter?.isFallbackAdapter === true, presented, errors };
});
/** Refuses a page that is drawn by something else than was asked for. */
export function demand(real: Pick<Seen, 'backend' | 'card' | 'software'>, { backend, gpu = false }: { backend: string; gpu?: boolean }) {
  if (real.backend !== backend) throw new Error(`Asked for ${backend}, got ${real.backend}`);
  if (!real.card || (SOFTWARE.test(real.card) || real.software) === gpu) throw new Error(`Not drawn ${gpu ? 'by the graphics card' : 'in software'}: ${real.card || 'unknown card'}`);
}

/** Errors of a page, and warnings about graphics. `allow` is for what a check brings about itself. */
export function listen(page: Pick<Page, 'on'>, tell: (problem: string) => void, allow?: RegExp) {
  page.on('pageerror', (e) => tell(`page error: ${e.message}`));
  page.on('console', (m) => {
    const text = m.text();
    // Advice about speed, such as from Chrome about reading back a picture, which only these checks do.
    if (/GPU stall due to ReadPixels|GL Driver Message \(OpenGL, Performance/.test(text) || allow?.test(text)) return;
    if (m.type() === 'error' || (m.type() === 'warning' && /shader|WebGL|WebGPU|GPU|WGSL|pipeline|TSL|THREE\.(?!BufferGeometry)/i.test(text))) tell(`${m.type()}: ${text.slice(0, 600)}`);
  });
}
