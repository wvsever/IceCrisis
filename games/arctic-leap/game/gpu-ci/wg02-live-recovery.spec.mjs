import { chromium, expect, test } from '@playwright/test';

test('WG-02 live gameplay device loss preserves the paused game and replaces the canvas', async ({}, info) => {
  test.setTimeout(180000);
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  const requested = process.env.GPU_CI_BACKEND;
  const browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const page = await browser.newPage({ viewport, baseURL });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.__wg02Devices = [];
      const prototype = globalThis.GPUAdapter?.prototype;
      if (!prototype) return;
      const request = prototype.requestDevice;
      prototype.requestDevice = async function (...args) {
        const device = await Reflect.apply(request, this, args);
        window.__wg02Devices.push(device);
        return device;
      };
    });
    await page.goto('/?debug&backend=' + requested + '&quality=low&seed=123');
    await page.check('#drag');
    await page.click('#start');
    await page.waitForFunction(() => window.arcticLeap?.state().tick > 5 &&
      window.arcticLeap.graphics().phase === 'ready', undefined, { timeout: 60000 });
    const canvas = page.locator('#game canvas');
    await expect(canvas).toHaveCount(1);
    const oldCanvas = await canvas.elementHandle();
    const actual = await canvas.evaluate((el, backend) => !!el.getContext(backend), requested);
    expect(actual).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    const before = await page.evaluate(() => ({
      state: window.arcticLeap.state(), aim: window.arcticLeap.aim(),
      camera: window.arcticLeap.desiredCamera(), graphics: window.arcticLeap.graphics(),
    }));
    expect(before.graphics.backend).toBe(requested);
    if (requested === 'webgl2') {
      expect(await page.evaluate(() => window.__wg02Devices.length)).toBe(0);
      expect(before.graphics.recovery).toBeUndefined();
      await page.getByRole('button', { name: 'Exit' }).click();
      await expect(canvas).toHaveCount(0);
      expect(errors).toEqual([]);
      await info.attach('wg02-live-recovery', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested,
        status: 'webgl2-control-no-native-recovery' }), contentType: 'application/json' });
      return;
    }
    const loss = await page.evaluate(async () => {
      const device = window.__wg02Devices.at(-1);
      if (!device) throw Error('actual game device not observed');
      window.__wg02Lost = device;
      device.destroy();
      return (await device.lost).reason;
    });
    expect(loss).toBe('destroyed');
    await page.waitForFunction(() => {
      const report = window.arcticLeap.graphics();
      if (['failed', 'timed-out'].includes(report.recovery?.phase)) throw Error(JSON.stringify(report));
      return report.recovery?.phase === 'recovered' && report.phase === 'ready';
    }, undefined, { timeout: 70000 });
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    await expect(canvas).toHaveCount(1);
    expect(await oldCanvas.evaluate(el => el.isConnected)).toBe(false);
    expect(await canvas.evaluate(el => !!el.getContext('webgpu'))).toBe(true);
    expect(await page.evaluate(() => window.__wg02Devices.at(-1) !== window.__wg02Lost)).toBe(true);
    const after = await page.evaluate(() => ({
      state: window.arcticLeap.state(), aim: window.arcticLeap.aim(),
      camera: window.arcticLeap.desiredCamera(), graphics: window.arcticLeap.graphics(),
    }));
    expect(after.state).toEqual(before.state);
    expect(after.aim).toEqual(before.aim);
    expect(after.camera).toEqual(before.camera);
    expect(after.graphics.backend).toBe('webgpu');
    expect(after.graphics.gpuFailure).toBeNull();
    expect(after.graphics.lastDeviceLoss.reason).toBe('destroyed');
    expect(after.graphics.recovery.generation).toBe(1);
    expect(after.graphics.recoveryCleanupFailure).toBeNull();
    expect(after.graphics.nodePresentedFrames).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction(tick => window.arcticLeap.state().tick > tick + 5, before.state.tick, { timeout: 30000 });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Exit' }).click();
    await expect(canvas).toHaveCount(0);
    expect(await page.evaluate(() => window.arcticLeap.graphics().phase)).toBe('disposed');
    expect(errors).toEqual([]);
    await info.attach('wg02-live-recovery', { body: JSON.stringify({ head: process.env.HEAD_SHA, requested,
      status: 'native-game-device-destroyed-and-replaced', before, after, loss, errors }), contentType: 'application/json' });
  } finally { await browser.close(); }
});
