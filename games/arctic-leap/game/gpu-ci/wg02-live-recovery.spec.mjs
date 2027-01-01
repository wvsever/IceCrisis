import { chromium, expect, test } from '@playwright/test';

test('WG-02 live gameplay device loss preserves the paused game and replaces the canvas', async ({}, info) => {
  test.setTimeout(240000);
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  const requested = process.env.GPU_CI_BACKEND;
  const browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const page = await browser.newPage({ viewport, baseURL });
    const errors = [], external = [], models = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname.includes('/models/')) models.push(url.pathname);
      if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== new URL(baseURL).origin) external.push(request.url());
    });
    await page.addInitScript(() => {
      const contexts = new WeakMap(), configured = new WeakMap(), ids = new WeakMap(), requestedDevices = new Set();
      let nextId = 0;
      const identify = object => {
        if (!object) return null;
        if (!ids.has(object)) ids.set(object, ++nextId);
        return ids.get(object);
      };
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        const context = Reflect.apply(get, this, [type, ...args]);
        if (context && ['webgpu', 'webgl2'].includes(type)) contexts.set(this, { type, context });
        return context;
      };
      const configure = globalThis.GPUCanvasContext?.prototype.configure;
      if (configure) GPUCanvasContext.prototype.configure = function(config) {
        const result = Reflect.apply(configure, this, [config]);
        configured.set(this, config.device);
        return result;
      };
      const prototype = globalThis.GPUAdapter?.prototype;
      if (prototype) {
        const request = prototype.requestDevice;
        prototype.requestDevice = async function (...args) {
          const device = await Reflect.apply(request, this, args);
          requestedDevices.add(device);
          return device;
        };
      }
      window.__wg02Capture = () => {
        const canvas = document.querySelector('#game canvas'), observed = contexts.get(canvas);
        const device = observed && configured.get(observed.context), view = window.arcticLeap;
        return { canvas, device, identity: { actual: observed?.type ?? null, canvas: identify(canvas), device: identify(device),
          view: identify(view), requestedDevice: device ? requestedDevices.has(device) : false,
          requestedDeviceCount: requestedDevices.size } };
      };
    });
    const snapshot = () => page.evaluate(() => ({
      identity: window.__wg02Capture().identity,
      state: structuredClone(window.arcticLeap.state()), aim: window.arcticLeap.aim(),
      camera: window.arcticLeap.desiredCamera(), graphics: window.arcticLeap.graphics(),
      drawn: window.arcticLeap.drawn(), seed: window.arcticLeap.course.seed,
      paused: !!document.querySelector('[role="dialog"][aria-label="Paused"]'),
      canvasCount: document.querySelectorAll('#game canvas').length,
    }));
    const canvas = page.locator('#game canvas');
    await page.goto('/?debug&backend=' + requested + '&quality=low&light=daylight&seed=123');
    await page.check('#drag');
    await page.click('#start');
    await page.waitForFunction(() => window.arcticLeap?.state().tick > 5 &&
      window.arcticLeap.graphics().phase === 'ready', undefined, { timeout: 60000 });
    await expect(canvas).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    const before = await snapshot();
    expect(before.identity.actual).toBe(requested);
    expect(before.graphics.backend).toBe(requested);
    expect(before.drawn.passes.main.calls).toBeGreaterThan(0);
    const old = await page.evaluateHandle(() => window.__wg02Capture());
    const exit = async handle => {
      await page.getByRole('button', { name: 'Exit' }).click();
      await expect(canvas).toHaveCount(0);
      const result = await handle.evaluate(async ({canvas,device}) => ({
        phase:window.arcticLeap.graphics().phase, detached:!canvas.isConnected,
        deviceLoss:device ? (await device.lost).reason : null,
        canvasCount:document.querySelectorAll('#game canvas').length
      }));
      await handle.dispose();
      expect(result.phase).toBe('disposed');
      expect(result.detached).toBe(true);
      return result;
    };
    if (requested === 'webgl2') {
      expect(before.identity.requestedDeviceCount).toBe(0);
      expect(before.identity.device).toBeNull();
      // The same scene as with WebGPU, which can recover; here it never had to.
      expect(before.graphics.recovery).toEqual({ attempts: 0, failure: null, generation: 0, phase: 'idle' });
      const disposed = await exit(old);
      expect(errors).toEqual([]);
      expect(external).toEqual([]);
      await info.attach('wg02-live-recovery', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested,
        status: 'webgl2-control-no-native-recovery', before, disposed, errors, external }), contentType: 'application/json' });
      return;
    }
    expect(before.identity.requestedDevice).toBe(true);
    expect(before.identity.device).not.toBeNull();
    const loss = await old.evaluate(async ({device}) => {
      if (!device) throw Error('actual configured game device not observed');
      const lost = device.lost;
      device.destroy();
      return (await lost).reason;
    });
    expect(loss).toBe('destroyed');
    await page.waitForFunction(() => {
      const report = window.arcticLeap.graphics();
      if (['failed', 'timed-out'].includes(report.recovery?.phase)) throw Error(JSON.stringify(report));
      return report.recovery?.phase === 'recovered' && report.phase === 'ready';
    }, undefined, { timeout: 70000 });
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    await expect(canvas).toHaveCount(1);
    const oldDetached = await old.evaluate(({canvas}) => !canvas.isConnected);
    expect(oldDetached).toBe(true);
    await old.dispose();
    const after = await snapshot();
    expect(after.identity.actual).toBe('webgpu');
    expect(after.identity.requestedDevice).toBe(true);
    expect(after.identity.device).not.toBe(before.identity.device);
    expect(after.identity.canvas).not.toBe(before.identity.canvas);
    expect(after.identity.view).toBe(before.identity.view);
    expect(after.state).toEqual(before.state);
    expect(after.aim).toEqual(before.aim);
    expect(after.camera).toEqual(before.camera);
    expect(after.graphics.backend).toBe('webgpu');
    expect(after.graphics.gpuFailure).toBeNull();
    expect(after.graphics.lastDeviceLoss.reason).toBe('destroyed');
    expect(after.graphics.recovery.generation).toBe(1);
    expect(after.graphics.recoveryCleanupFailure).toBeNull();
    // The replacement borrows the library of the session: nothing is loaded twice.
    expect(models.length).toBeGreaterThan(0);
    expect(new Set(models).size).toBe(models.length);
    expect(after.graphics.nodePresentedFrames).toBeGreaterThan(0);
    const replacement = await page.evaluateHandle(() => window.__wg02Capture());
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction(({tick,frames}) => window.arcticLeap.state().tick > tick + 5 &&
      window.arcticLeap.graphics().gpuFramesCompleted > frames,
      {tick:before.state.tick,frames:after.graphics.gpuFramesCompleted}, { timeout: 30000 });
    const resumed = await snapshot();
    expect(resumed.graphics.phase).toBe('ready');
    expect(resumed.graphics.gpuFailure).toBeNull();
    expect(resumed.paused).toBe(false);
    expect(resumed.identity).toEqual(after.identity);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    const disposed = await exit(replacement);
    expect(disposed.deviceLoss).toBe('destroyed');
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    await info.attach('wg02-live-recovery', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested,
      status: 'native-game-device-destroyed-and-replaced', before, after, loss, oldDetached, resumed, disposed, errors, external }), contentType: 'application/json' });
  } finally { await browser.close(); }
});
