/**
 * Takes over the frames of a page from outside, so that any build of the game can be measured or stepped, also an older one.
 * The game asks for a frame as always; `window.__frames` decides when it comes and which time it is told.
 */
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

/** Runs in the page before the game. `held`: no frame comes by itself. `still`: frames come, but no time passes in them. */
function take({ still, timers, split }) {
  const real = requestAnimationFrame.bind(window);
  let waiting = new Map(), next = 1, running = null;
  const f = window.__frames = { held: false, still, log: null, device: null, gl: null, first: 0, away: 0, stamp: 0, step, counted, finished };
  window.requestAnimationFrame = (call) => { waiting.set(next, call); return next++; };
  window.cancelAnimationFrame = (id) => { waiting.delete(id); running?.delete(id); };
  for (const [on, what] of [[document, 'visibilitychange'], [window, 'blur']]) on.addEventListener(what, () => { f.away++; });

  // ---- How long the graphics card works ----
  const PASSES = split ? 1000 : 48, spare = []; let current = null;
  /** Notes the beginning and end of every pass on the graphics card. Only for a device that can do so. */
  function begin() {
    if (!timers) return null;
    if (f.device?.features.has('timestamp-query')) {
      const d = f.device, size = PASSES * 16;
      return current = spare.pop() ?? { d, size, set: d.createQuerySet({ type: 'timestamp', count: PASSES * 2 }), out: d.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), read: d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), names: [], used: 0, missed: 0 };
    }
    const gl = f.gl, e = gl && (f.timer ??= gl.getExtension('EXT_disjoint_timer_query_webgl2'));
    if (!e) return null;
    const query = gl.createQuery(); gl.beginQuery(e.TIME_ELAPSED_EXT, query); return { gl, e, query };
  }
  /** Gives the milliseconds of all passes added up (`work`), and from the start of the first to the end of the last (`span`), which has the waiting in between in it as well. */
  async function end(t) {
    current = null;
    if (!t) return null;
    if (t.gl) {
      const { gl, e, query } = t; gl.endQuery(e.TIME_ELAPSED_EXT);
      while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) await new Promise((r) => setTimeout(r, 4));
      const ns = gl.getQueryParameter(query, gl.QUERY_RESULT); gl.deleteQuery(query);
      return gl.getParameter(e.GPU_DISJOINT_EXT) ? null : { work: ns / 1e6, span: null };
    }
    const { d, set, out, read, size, used, missed, names } = t, all = d.createCommandEncoder();
    t.used = t.missed = 0; t.names = [];
    if (!used || missed) { spare.push(t); return null; }
    all.resolveQuerySet(set, 0, used * 2, out, 0); all.copyBufferToBuffer(out, 0, read, 0, size); d.queue.submit([all.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const v = new BigUint64Array(read.getMappedRange().slice(0, used * 16)); read.unmap(); spare.push(t);
    let from = null, to = null, work = 0n; const parts = {}, gaps = {}; let before = null;
    // In the order in which the card did them: a pass can be written down while another is still being put together.
    const row = Array.from({ length: v.length / 2 }, (_, n) => n * 2).sort((a, b) => (v[a] < v[b] ? -1 : v[a] > v[b] ? 1 : a - b));
    for (const n of row) { if (!v[n] || v[n + 1] < v[n]) continue; work += v[n + 1] - v[n]; const part = names[n / 2]; parts[part] = (parts[part] ?? 0) + Number(v[n + 1] - v[n]) / 1e6; if (before && v[n] > before.to) { const gap = `${before.part} > ${part}`; gaps[gap] = (gaps[gap] ?? 0) + Number(v[n] - before.to) / 1e6; } before = { part, to: v[n + 1] }; if (from === null || v[n] < from) from = v[n]; if (to === null || v[n + 1] > to) to = v[n + 1]; }
    return from === null ? null : { work: Number(work) / 1e6, span: Number(to - from) / 1e6, parts, gaps };
  }
  if (typeof GPUAdapter !== 'undefined') {
    const open = GPUAdapter.prototype.requestDevice, configure = GPUCanvasContext.prototype.configure;
    GPUAdapter.prototype.requestDevice = function (wish = {}) {
      if (timers && this.features.has('timestamp-query')) wish = { ...wish, requiredFeatures: [...new Set([...(wish.requiredFeatures ?? []), 'timestamp-query'])] };
      return open.call(this, wish);
    };
    GPUCanvasContext.prototype.configure = function (c) { if (this.canvas.id === 'view') f.device = c.device; return configure.call(this, c); };
    // What a pass is called: the picture that it draws into, or the program that it runs.
    const made = new WeakMap(), view = GPUTexture.prototype.createView; GPUTexture.prototype.createView = function (...a) { const v = view.apply(this, a); made.set(v, `${this.label || this.format} ${this.width}x${this.height}`); return v; };
    // Pictures that only live within one pass cannot be taken up again by the next.
    if (split) { const make = GPUDevice.prototype.createTexture; GPUDevice.prototype.createTexture = function (d) { return make.call(this, { ...d, usage: d.usage & ~(GPUTextureUsage.TRANSIENT_ATTACHMENT ?? 0) }); }; }
    const timed = (wish, name) => {
      if (!current || wish?.timestampWrites) return wish;
      if (current.used >= PASSES) { current.missed++; return wish; }
      const n = 2 * current.used++; current.names.push(name); return { ...wish, timestampWrites: { querySet: current.set, beginningOfPassWriteIndex: n, endOfPassWriteIndex: n + 1 } };
    };
    const plain = (label) => label.replace(/^(render|compute)Pipeline_/, ''), { beginRenderPass: draw, beginComputePass: work } = GPUCommandEncoder.prototype;
    GPUCommandEncoder.prototype.beginComputePass = function (wish) {
      const t = current, n = t?.used, pass = work.call(this, timed(wish, wish?.label ?? 'compute'));
      if (t && t.used > n) { const set = pass.setPipeline; pass.setPipeline = function (p) { t.names[n] = plain(p.label || t.names[n]); delete pass.setPipeline; return set.call(this, p); }; }
      return pass;
    };
    GPUCommandEncoder.prototype.beginRenderPass = function (wish) {
      const to = [...(wish.colorAttachments ?? [])].find(Boolean), name = made.get(to?.resolveTarget ?? to?.view) ?? `depth ${made.get(wish.depthStencilAttachment?.view) ?? ''}`;
      return split && current && name.startsWith(split) ? inPieces(this, wish, name) : draw.call(this, timed(wish, name));
    };
    /** One pass as a row of passes, a new one at each other material, so that each has a time. All begin where the one before stopped. This costs something itself: only the shares count. */
    function inPieces(encoder, wish, name) {
      const kept = (load, last) => { const depth = wish.depthStencilAttachment; return { ...wish,
        colorAttachments: [...wish.colorAttachments].map((c) => c && { ...c, ...(load && { loadOp: 'load' }), ...(last ? {} : { storeOp: 'store', resolveTarget: undefined }) }),
        ...(depth && { depthStencilAttachment: { ...depth, ...(depth.depthLoadOp && { depthLoadOp: load ? 'load' : depth.depthLoadOp, depthStoreOp: 'store' }), ...(depth.stencilLoadOp && { stencilLoadOp: load ? 'load' : depth.stencilLoadOp, stencilStoreOp: 'store' }) } }) }; };
      const state = new Map(); let pass = draw.call(encoder, timed(kept(false), `${name}: begin`)), now = null;
      return new Proxy({}, { get: (_, what) => {
        const value = pass[what]; if (typeof value !== 'function') return value;
        return (...a) => {
          if (what === 'end') { pass.end(); pass = draw.call(encoder, timed(kept(true, true), `${name}: smooth edges`)); return pass.end(); }
          if (what === 'setPipeline' && a[0].label !== now) { now = a[0].label; pass.end(); pass = draw.call(encoder, timed(kept(true), `${name}: ${plain(now)}`)); for (const [k, v] of state) if (!k.startsWith('setPipeline')) pass[k.split(' ')[0]](...v); }
          if (what.startsWith('set')) state.set(/BindGroup|VertexBuffer/.test(what) ? `${what} ${a[0]}` : what, a);
          return pass[what](...a);
        };
      } });
    }
  }
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) { const c = context.call(this, type, ...rest); if (this.id === 'view' && type === 'webgl2') f.gl = c; return c; };
  /** Resolves when the graphics card has done everything it was given so far. */
  function finished() {
    if (f.device) return f.device.queue.onSubmittedWorkDone();
    const gl = f.gl; if (!gl) return Promise.resolve();
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    return new Promise((done) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => { if (gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED || gl.isContextLost()) { gl.deleteSync(fence); port1.close(); done(); } else port2.postMessage(0); };
      port2.postMessage(0);
    });
  }

  // ---- Frames ----
  /** One frame of the game, as the browser would do it. `cpu` is the time its own code takes, `whole` the time until the picture is finished. */
  function step(stamp, wait = true) {
    const timer = begin(), from = performance.now(), calls = running = waiting; waiting = new Map(); f.stamp = stamp;
    for (const call of calls.values()) try { call(stamp); } catch (e) { reportError(e); }
    const cpu = performance.now() - from, gpu = end(timer), whole = wait ? finished().then(() => performance.now() - from) : null;
    if (!f.first && window.iceRace?.graphics.frames > 0) { f.first = -1; void finished().then(() => { f.first = performance.now(); }); }
    return { cpu, gpu, whole };
  }
  /** What a frame draws. The renderer counts from nothing again before the frame is over, so this looks right after the drawing. */
  function counted(renderer, frame) {
    let draws = 0, triangles = 0; const { render } = renderer;
    renderer.render = function (...a) { render.apply(this, a); draws = this.info.render.drawCalls; triangles = this.info.render.triangles; };
    renderer.info.reset(); try { frame(); } finally { delete renderer.render; }
    return { draws, triangles };
  }
  let last = 0;
  const pump = (stamp) => {
    real(pump);
    if (f.held) return;
    const log = f.log, { cpu, gpu } = step(f.still ? 0 : stamp, false);
    if (log) { const row = { interval: last ? stamp - last : null, cpu, gpu: null, span: null, parts: null, gaps: null, ratio: window.iceRace?.ratio ?? null }; log.push(row); void gpu.then((ms) => { row.gpu = ms?.work ?? null; row.span = ms?.span ?? null; row.parts = ms?.parts ?? null; row.gaps = ms?.gaps ?? null; }); }
    last = log ? stamp : 0;
  };
  real(pump);
}
export const takeFrames = (page, { still = false, timers = false, split = '' } = {}) => page.addInitScript(take, { still, timers, split });

/** The rules and the simple driver of the game as one script for a page, under `window.__sim`. */
export async function sim() {
  const entry = fileURLToPath(new URL('./sim.ts', import.meta.url));
  const [out] = [await build({ configFile: false, publicDir: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry, formats: ['iife'], name: '__sim', fileName: 'sim' } } })].flat();
  return out.output[0].code;
}

/** Makes the draws of lots on the server come out the same every time: words for Node, before the server's own file. */
export const SAME_LOTS = ['--import', `data:text/javascript,${encodeURIComponent("import c from 'node:crypto'; import { syncBuiltinESMExports } from 'node:module'; let s = 7; c.randomInt = (a, b) => { if (b === undefined) [a, b] = [0, a]; s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return a + Math.floor((s / 2 ** 32) * (b - a)); }; syncBuiltinESMExports();")}`];
