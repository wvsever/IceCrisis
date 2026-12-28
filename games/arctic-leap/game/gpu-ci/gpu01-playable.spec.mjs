import { chromium, expect, test } from '@playwright/test';

test('GPU-01 explicit playable WebGPU uses the real shared game loop', async ({}, info) => {
  // The preceding capability probe intentionally destroys native devices. A
  // new browser process isolates the real game from its software GPU instance,
  // as in the owned ice and ocean fixtures. Keep the matrix launch flags.
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  const browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const context = await browser.newContext({ viewport, baseURL });
    try {
      await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
      const page = await context.newPage();
      await qualify(page, info);
      await context.tracing.stop();
    } catch (error) {
      await context.tracing.stop({ path: info.outputPath('playable-trace.zip') }).catch(() => {});
      throw error;
    } finally { await context.close(); }
  } finally { await browser.close(); }
});

async function qualify(page, info) {
  const requested = process.env.GPU_CI_BACKEND;
  const errors = [];
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const observed = new WeakMap();
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      const result = Reflect.apply(original, this, [type, ...args]);
      if (result && ['webgpu', 'webgl2'].includes(type)) observed.set(this, type);
      return result;
    };
    window.__gpu01Actual = canvas => observed.get(canvas);
  });
  page.on('pageerror', e => errors.push(e.message));
  // Explicit WebGPU is fail-closed in the WebGL-only environment.
  await page.goto('/?debug&backend=webgpu&quality=low&light=daylight&seed=123');
  await page.check('#drag');
  await page.click('#start');
  if (requested === 'webgl2') {
    await expect(page.locator('#problem')).toContainText('Experimental WebGPU startup failed', { timeout: 60000 });
    await expect(page.locator('#game canvas')).toHaveCount(0);
    await info.attach('gpu01-playable', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested,
      status: 'explicit-webgpu-rejected', actual: null }), contentType: 'application/json' });
    return;
  }
  const canvas = page.locator('#game canvas');
  await expect(canvas).toHaveCount(1, { timeout: 60000 });
  await page.waitForFunction(() => {
    const view = window.arcticLeap;
    if (!view) return false;
    if (view.graphics().phase === 'lost') throw Error('Playable WebGPU device lost before first qualified frame');
    return view.state().tick > 5 && view.drawn().passes.main.calls > 0;
  }, undefined, { timeout: 60000 });
  const actual = await canvas.evaluate(el => window.__gpu01Actual(el));
  expect(actual).toBe('webgpu');
  const before = await page.evaluate(() => window.arcticLeap.graphics());
  expect(before.backend).toBe('webgpu');
  expect(before.phase).toBe('ready');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.arcticLeap.state().bear.charge > 0.15, undefined, { timeout: 30000 });
  const aimed = await page.evaluate(() => ({ state: window.arcticLeap.state(), preview: window.arcticLeap.preview() }));
  expect(aimed.preview).not.toBeNull();
  await page.keyboard.up('Space');
  await page.waitForFunction(() => window.arcticLeap.state().bear.mode === 'air', undefined, { timeout: 30000 });
  const airborne = await page.evaluate(() => window.arcticLeap.state());
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const frozen = await page.evaluate(() => window.arcticLeap.state().tick);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.arcticLeap.state().tick)).toBe(frozen);
  const report = await page.evaluate(() => window.arcticLeap.drawn());
  expect(report.passes.main.calls).toBeGreaterThan(0);
  expect(report.passes.main.triangles).toBeGreaterThan(0);
  await canvas.screenshot({ path: info.outputPath('playable-webgpu.png') });
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(canvas).toHaveCount(0);
  expect(errors).toEqual([]);
  await info.attach('gpu01-playable', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null,
    requested, status: 'playable-vertical-slice', actual, before, aimedTick: aimed.state.tick,
    airborneTick: airborne.tick, frozen, report, errors }), contentType: 'application/json' });
}
