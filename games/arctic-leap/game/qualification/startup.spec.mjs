import { chromium, expect, test } from '@playwright/test';
import { count, VIEWPORT, watch } from './runs.mjs';

/** Broken before the page runs. `auto`: the reason with which the game goes on in WebGL 2, or the message where it may not. `forced`: the message. */
const faults = {
  noApi: { auto: 'api-unavailable', forced: 'does not expose WebGPU', install() { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); } },
  insecure: { auto: 'insecure-context', forced: 'HTTPS', install() { Object.defineProperty(window, 'isSecureContext', { get: () => false }); } },
  noAdapter: { auto: 'adapter-unavailable', forced: 'No usable WebGPU adapter', install() { GPU.prototype.requestAdapter = async () => null; } },
  smallLimit: { auto: 'device-requirements', forced: 'requested graphics limits', install() {
    const limits = GPUSupportedLimits.prototype, { get } = Object.getOwnPropertyDescriptor(limits, 'maxTextureDimension2D');
    Object.defineProperty(limits, 'maxTextureDimension2D', { get() { return Math.min(256, get.call(this)); } });
  } },
  adapterHangs: { auto: 'timed-out', forced: 'timed out', install() { GPU.prototype.requestAdapter = () => new Promise(() => {}); } },
  deviceHangs: { auto: 'timed-out', forced: 'timed out', install() { GPUAdapter.prototype.requestDevice = () => new Promise(() => {}); } },
  lostAtOnce: { auto: 'scene-device-lost', forced: 'lost while initializing the scene', install() {
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...rest) { const device = await request.apply(this, rest); device.destroy(); return device; };
  } },
  lostInScene: { auto: 'scene-device-lost', forced: 'lost while initializing the scene', install() {
    const push = GPUDevice.prototype.pushErrorScope;
    GPUDevice.prototype.pushErrorScope = function (...rest) { push.apply(this, rest); GPUDevice.prototype.pushErrorScope = push; this.destroy(); };
  } },
  sceneInvalid: { auto: 'scene-validation-failed', forced: 'did not pass validation', install() {
    const push = GPUDevice.prototype.pushErrorScope;
    GPUDevice.prototype.pushErrorScope = function (...rest) { push.apply(this, rest); GPUDevice.prototype.pushErrorScope = push; this.createBuffer({ size: 4, usage: 0xffff }); };
  } },
  // The game starts to listen for errors just before its first picture. Work of a lost first picture may still be under way, so there is no second backend.
  lostInFirstFrame: { message: 'lost while drawing the first frame', forced: 'lost while drawing the first frame', install() {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, ...rest) {
      add.call(this, type, ...rest);
      if (type !== 'uncapturederror') return;
      // With its first work, not after a fixed time: a graphics card can finish the whole picture sooner than that.
      const { queue } = this, { submit } = queue;
      queue.submit = (...work) => { delete queue.submit; submit.apply(queue, work); this.destroy(); };
    };
  } },
  firstFrameInvalid: { auto: 'first-frame-failed', forced: 'first WebGPU frame did not pass', install() {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, ...rest) { add.call(this, type, ...rest); if (type === 'uncapturederror') this.createBuffer({ size: 4, usage: 0xffff }); };
  } },
  noGraphics: { message: 'Use a current desktop browser', forced: 'No usable WebGPU adapter', install() {
    GPU.prototype.requestAdapter = async () => null;
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl|webgpu/.test(type) ? null : get.call(this, type, ...rest); };
  } },
};

async function open(info, run) {
  const { channel, launchOptions, baseURL } = info.project.use;
  const browser = await chromium.launch({ ...launchOptions, channel, args: [...launchOptions.args, '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, baseURL });
    await count(page);
    await run(page, watch(page, baseURL));
  } finally { await browser.close(); }
}
const settled = async (page) => {
  await page.waitForFunction(() => !document.querySelector('#problem').hidden || window.arcticLeap?.state().tick > 3, undefined, { timeout: 100_000 });
  return page.evaluate(async () => ({ message: document.querySelector('#problem').textContent, startup: window.arcticLeap?.graphics().startup ?? null, backend: window.arcticLeap?.graphics().backend ?? null,
    title: !document.querySelector('#title').hidden && !document.querySelector('#start').disabled, ...await window.leftBehind() }));
};

for (const [name, fault] of Object.entries(faults)) for (const forced of [false, true]) test('startup with ' + name + (forced ? ', WebGPU forced' : ''), async ({}, info) => {
  test.setTimeout(150_000);
  await open(info, async (page) => {
    await page.addInitScript({ content: '({ ' + fault.install + ' }).install();' });
    await page.goto('/?debug&shapes&quality=low&light=daylight&seed=2' + (forced ? '&backend=webgpu' : ''));
    await page.check('#drag');
    await page.click('#start');
    const seen = await settled(page), message = forced ? fault.forced : fault.message;
    expect(seen.devicesAlive).toBe(0);
    if (!message) expect(seen).toMatchObject({ message: '', backend: 'webgl2', startup: { requested: 'auto', selected: 'webgl2', reason: fault.auto }, canvases: 1, audioOpen: 1 });
    else {
      expect(seen).toMatchObject({ backend: null, title: true, canvases: 0, inGame: 0, audioOpen: 0 });
      expect(seen.message).toContain(message);
    }
  });
});

for (const backend of ['webgpu', 'webgl2']) test('a model that does not arrive ends in advice, and Start works afterwards: ' + backend, async ({}, info) => {
  test.setTimeout(240_000);
  await open(info, async (page) => {
    for (const answer of [(route) => route.fulfill({ status: 404, body: '' }), (route) => route.fulfill({ status: 200, body: 'no model' }), (route) => route.abort()]) {
      await page.goto('/?debug&quality=low&light=daylight&seed=2&backend=' + backend);
      await page.check('#drag');
      await page.route('**/models/arctic-fish.glb', answer);
      await page.click('#start');
      const seen = await settled(page);
      expect(seen).toMatchObject({ backend: null, title: true, canvases: 0, inGame: 0, devicesAlive: 0, audioOpen: 0 });
      expect(seen.message).toContain('Check your connection and press Start again');
      await page.unroute('**/models/arctic-fish.glb');
    }
    await page.click('#start');
    await page.waitForFunction(() => window.arcticLeap?.state().tick > 3, undefined, { timeout: 90_000 });
    expect((await settled(page)).backend).toBe(backend);
  });
});
