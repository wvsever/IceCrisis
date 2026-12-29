import { expect } from '@playwright/test';

// Preserve native adapter discovery but force device creation to reject before
// any native renderer can own a device. Only future navigations are affected.
export async function verifyStartupRejection(page) {
  await page.addInitScript(() => {
    const original = GPUAdapter.prototype.requestDevice;
    const calls = [];
    GPUAdapter.prototype.requestDevice = function(...args) {
      calls.push({ adapter: this instanceof GPUAdapter, method: 'requestDevice' });
      return Promise.reject(new DOMException('WG-09 synthetic device request rejection', 'OperationError'));
    };
    window.__wg09StartupFault = { calls, installed: GPUAdapter.prototype.requestDevice !== original };
  });
  const url = '/?debug&quality=low&light=daylight&seed=123&shapes';
  await page.goto(url);
  await page.check('#drag');
  await page.click('#start');
  const canvas = page.locator('#game canvas');
  await expect(canvas).toHaveCount(1, { timeout: 60000 });
  await page.waitForFunction(() => window.arcticLeap?.graphics().phase === 'ready' &&
    window.arcticLeap.state().tick > 1, undefined, { timeout: 60000 });
  const automatic = await page.evaluate(() => {
    const canvas = document.querySelector('#game canvas');
    const view = window.arcticLeap;
    return { fault: window.__wg09StartupFault, actual: window.__gpuCiObserved(canvas),
      graphics: view.graphics(), seed: view.course.seed, tick: view.state().tick,
      passes: view.drawn().passes, canvasCount: document.querySelectorAll('#game canvas').length,
      titleHidden: document.querySelector('#title').hidden,
      problemHidden: document.querySelector('#problem').hidden };
  });
  expect(automatic.fault.installed).toBe(true);
  expect(automatic.fault.calls.length).toBeGreaterThan(0);
  expect(automatic.fault.calls.every(c => c.adapter && c.method === 'requestDevice')).toBe(true);
  expect(automatic.actual).toBe('webgl2');
  expect(automatic.graphics.backend).toBe('webgl2');
  expect(automatic.graphics.startup).toEqual({ requested:'auto', selected:'webgl2', reason:'initialization-failed' });
  expect(automatic.passes.main.calls).toBeGreaterThan(0);
  expect(automatic.passes.main.triangles).toBeGreaterThan(0);
  expect(automatic.titleHidden).toBe(true);
  expect(automatic.problemHidden).toBe(true);
  const old = await page.evaluateHandle(() => ({ canvas:document.querySelector('#game canvas'), view:window.arcticLeap }));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name:'Exit' }).click();
  await expect(canvas).toHaveCount(0);
  const disposed = await old.evaluate(({canvas,view})=>({phase:view.graphics().phase,detached:!canvas.isConnected}));
  await old.dispose();
  expect(disposed).toEqual({phase:'disposed',detached:true});
  // A full navigation avoids stale debug views and makes forced admission
  // independently observable. This is not a change to the user's settings.
  await page.goto(url + '&backend=webgpu');
  await page.check('#drag');
  await page.click('#start');
  await expect(page.locator('#problem')).toBeVisible({timeout:60000});
  await expect(page.locator('#start')).toBeEnabled();
  await expect(canvas).toHaveCount(0);
  const forced = await page.evaluate(() => ({
    fault:window.__wg09StartupFault,
    problem:document.querySelector('#problem').textContent,
    titleHidden:document.querySelector('#title').hidden,
    gameHidden:document.querySelector('#game').hidden,
    canvasCount:document.querySelectorAll('#game canvas').length,
    hasDebugView:!!window.arcticLeap,
    startEnabled:!document.querySelector('#start').disabled
  }));
  expect(forced.fault.installed).toBe(true);
  expect(forced.fault.calls.length).toBeGreaterThan(0);
  expect(forced.fault.calls.every(c=>c.adapter && c.method==='requestDevice')).toBe(true);
  expect(forced.problem).toMatch(/Experimental WebGPU startup failed: initialization-failed|WebGPU initialization failed\./);
  expect(forced.titleHidden).toBe(false);
  expect(forced.gameHidden).toBe(true);
  expect(forced.hasDebugView).toBe(false);
  expect(forced.startEnabled).toBe(true);
  return { kind:'request-device-rejection', fixture:'diagnostic-shapes', automatic, disposed, forced };
}
