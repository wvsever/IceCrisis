import { buildCourseWitness } from '../src/world/course-witness';
import { createGame, stepGame } from '../src/simulation/simulation';

/** Small, because software draws every pixel; still large enough for the buttons of the pause panel. `VIEW=1920x1080` is for a graphics card. */
const [width, height] = (process.env.VIEW ?? '320x240').split('x').map(Number);
export const VIEWPORT = { width, height };
export const SEEDS = { catch: 20261227, recovery: 2 };

/** From the start into the water on purpose, and back on the ice. */
export function recoveryTape(course) {
  const witness = buildCourseWitness(course, true), state = createGame(course), tape = [];
  if (witness.problem) throw Error(witness.problem);
  let climbed = false;
  for (const control of witness.controls) {
    stepGame(course, state, control);
    tape.push(control);
    climbed ||= state.bear.mode === 'climb';
    if (climbed && state.bear.mode === 'ice') return tape;
  }
  throw Error('The bear did not get back on the ice');
}

/** What Three and the browser themselves report about a device that is gone. */
const LOSS = /mapAsync|Device was lost|Device Lost|Context Lost|CONTEXT_LOST/i;
export function watch(page, baseURL) {
  const errors = [], external = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !LOSS.test(m.text())) errors.push(m.text()); });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== new URL(baseURL).origin) external.push(request.url());
  });
  return { errors, external };
}

/** Counts, from before the page runs, everything that a session has to give back. Weak references only, so that counting keeps nothing alive. */
export async function count(page) {
  await page.addInitScript(() => {
    const seen = window.seen = { contexts: [], devices: [], configured: new WeakMap(), audio: [], listeners: 0 };
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const context = Reflect.apply(get, this, [type, ...rest]);
      if (context && ['webgpu', 'webgl2'].includes(type) && !seen.contexts.some((c) => c.ref.deref() === context)) seen.contexts.push({ type, ref: new WeakRef(context), canvas: new WeakRef(this) });
      return context;
    };
    const request = GPUAdapter.prototype.requestDevice, configure = GPUCanvasContext.prototype.configure;
    GPUAdapter.prototype.requestDevice = async function (...rest) {
      const device = await Reflect.apply(request, this, rest), entry = { ref: new WeakRef(device), lost: null };
      seen.devices.push(entry);
      device.lost.then((info) => { entry.lost = info.reason; });
      seen.onDevice?.(device);
      return device;
    };
    GPUCanvasContext.prototype.configure = function (options) {
      Reflect.apply(configure, this, [options]);
      seen.configured.set(this, new WeakRef(options.device));
    };
    const Audio = window.AudioContext;
    window.AudioContext = class extends Audio { constructor(...rest) { super(...rest); seen.audio.push(this); } };
    for (const target of [window, document]) {
      const add = target.addEventListener, remove = target.removeEventListener, live = new Map();
      const of = (type) => live.get(type) ?? live.set(type, new Set()).get(type);
      target.addEventListener = function (type, listener, options) {
        if (!of(type).has(listener) && !options?.once) {
          of(type).add(listener);
          seen.listeners++;
          options?.signal?.addEventListener('abort', () => { if (of(type).delete(listener)) seen.listeners--; });
        }
        return add.call(this, type, listener, options);
      };
      target.removeEventListener = function (type, listener, options) {
        if (of(type).delete(listener)) seen.listeners--;
        return remove.call(this, type, listener, options);
      };
    }
    window.gameDevice = () => {
      const canvas = document.querySelector('#game canvas');
      return seen.configured.get(seen.contexts.find((c) => c.canvas.deref() === canvas)?.ref.deref())?.deref();
    };
    window.leftBehind = async () => {
      // Needs --js-flags=--expose-gc.
      for (let i = 0; i < 4; i++) { await new Promise((resolve) => setTimeout(resolve, 60)); window.gc(); }
      return {
        canvases: document.querySelectorAll('canvas').length, inGame: document.querySelector('#game').children.length,
        contextsKept: seen.contexts.filter((c) => c.ref.deref()).length,
        contextsAlive: seen.contexts.filter((c) => c.type === 'webgl2' && c.ref.deref()?.isContextLost() === false).length,
        devicesAsked: seen.devices.length, devicesAlive: seen.devices.filter((d) => d.lost === null).length,
        audioOpen: seen.audio.filter((a) => a.state !== 'closed').length, listeners: seen.listeners, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6),
      };
    };
  });
}
