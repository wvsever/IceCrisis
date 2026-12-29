import { expect, test } from '@playwright/test';

test('GPU-01 built game probe verifies a real Three frame without switching gameplay', async ({ page }, info) => {
  const requested = process.env.GPU_CI_BACKEND;
  await page.goto('/?debug&backend=webgl2&gpuProbe&shapes&quality=low&seed=123');
  await page.check('#drag');
  const results = [];
  for (let i = 0; i < 2; i++) {
    await page.click('#start');
    await page.waitForFunction(() => window.arcticLeap?.state().tick > 0 && document.querySelector('#game canvas'), undefined, { timeout: 60000 });
    const report = await page.evaluate(() => window.arcticLeap.graphics());
    results.push(report);
    expect(report.backend).toBe('webgl2');
    expect(report.startup.requested).toBe('webgl2');
    expect(report.phase).toBe('ready');
    if (requested === 'webgpu') {
      expect(report.probe.status, JSON.stringify(report.probe)).toBe('webgpu-frame-verified');
      expect(report.probe.pixel[0]).toBeGreaterThanOrEqual(240);
      expect(report.probe.capabilities.limits.maxTextureDimension2D).toBeGreaterThan(0);
    } else {
      expect(['api-unavailable', 'fallback', 'initialization-failed']).toContain(report.probe.status);
    }
    await expect(page.locator('#game canvas')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Exit' }).click();
    await expect(page.locator('#game canvas')).toHaveCount(0);
    // Reset the old debug view before the next start, rather than observing stale session state.
    await page.evaluate(() => { delete window.arcticLeap; });
  }
  await info.attach('gpu01-frame-probe', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested, results }, null, 2), contentType: 'application/json' });
});

test('GPU-01 recovers a lost WebGPU session and verifies a fresh frame', async ({ page }, info) => {
  const requested = process.env.GPU_CI_BACKEND;
  await page.goto('/?debug&backend=webgl2&gpuProbe=recovery&shapes&quality=low&seed=123');
  await page.check('#drag');
  await page.click('#start');
  await page.waitForFunction(() => window.arcticLeap?.state().tick > 0 && document.querySelector('#game canvas'), undefined, { timeout: 60000 });
  const report = await page.evaluate(() => window.arcticLeap.graphics());
  await info.attach('gpu01-device-recovery', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested, report }, null, 2), contentType: 'application/json' });
  expect(report.backend).toBe('webgl2');
  expect(report.startup.requested).toBe('webgl2');
  expect(report.phase).toBe('ready');
  if (requested === 'webgpu') {
    expect(report.probe.status, JSON.stringify(report.probe)).toBe('webgpu-recovery-verified');
    expect(report.probe.loss).toBe('destroyed');
    for (const pixel of [report.probe.initial, report.probe.replacement]) {
      expect(pixel).toHaveLength(4);
      expect(pixel[0]).toBeGreaterThanOrEqual(240);
      expect(pixel[1]).toBeLessThanOrEqual(15);
      expect(pixel[2]).toBeLessThanOrEqual(15);
      expect(pixel[3]).toBeGreaterThanOrEqual(240);
    }
  } else {
    expect(['api-unavailable', 'fallback', 'initialization-failed']).toContain(report.probe.status);
  }
  await expect(page.locator('#game canvas')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(page.locator('#game canvas')).toHaveCount(0);
});
