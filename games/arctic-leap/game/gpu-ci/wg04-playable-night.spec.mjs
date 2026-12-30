import { chromium, expect, test } from '@playwright/test';

test('WG-04 actual playable polar night on the requested backend', async ({}, info) => {
  const requested = process.env.GPU_CI_BACKEND;
  const head = process.env.HEAD_SHA;
  expect(['webgpu', 'webgl2']).toContain(requested);
  expect(head).toMatch(/^[a-f0-9]{40}$/);
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  // Isolate from synthetic fixture device teardown, as in GPU-01.
  const browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const page = await browser.newPage({ viewport, baseURL });
    const errors = [], external = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const origin = new URL(baseURL).origin;
    page.on('request', request => {
      const url = new URL(request.url());
      if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(request.url());
    });
    // The real canonical low-quality game, not a synthetic sky or shape fixture.
    await page.goto('/?debug&backend=' + requested + '&quality=low&light=aurora&seed=123');
    await expect(page.locator('#light')).toHaveValue('aurora');
    await page.check('#drag');
    await page.click('#start');
    const canvas = page.locator('#game canvas');
    await page.waitForFunction(() => {
      const problem = document.querySelector('#problem');
      if (problem && !problem.hidden) throw Error(problem.textContent);
      const view = window.arcticLeap;
      if (!view) return false;
      const graphics = view.graphics();
      if (graphics.phase === 'lost' || graphics.gpuFailure) throw Error(JSON.stringify(graphics));
      return view.state().tick > 5 && view.drawn().passes.main.calls > 0 &&
        (graphics.backend !== 'webgpu' || graphics.gpuFramesCompleted > 0);
    }, undefined, { timeout: 90000 });
    await expect(canvas).toHaveCount(1);
    const actual = await canvas.evaluate((el, api) => el.getContext(api) !== null ? api : null, requested);
    expect(actual).toBe(requested);
    const before = await page.evaluate(() => window.arcticLeap.graphics());
    expect(before.backend).toBe(requested);
    expect(before.startup.requested).toBe(requested);
    expect(before.phase).toBe('ready');
    await page.keyboard.down('Space');
    try { await page.waitForFunction(() => window.arcticLeap.state().bear.charge > 0.15, undefined, { timeout: 30000 }); }
    finally { await page.keyboard.up('Space'); }
    await page.waitForFunction(() => window.arcticLeap.state().bear.mode === 'air', undefined, { timeout: 30000 });
    const airborneTick = await page.evaluate(() => window.arcticLeap.state().tick);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    const frozenTick = await page.evaluate(() => window.arcticLeap.state().tick);
    await page.waitForTimeout(300);
    const pausedTick = await page.evaluate(() => window.arcticLeap.state().tick);
    expect(pausedTick).toBe(frozenTick);
    const { after, drawn } = await page.evaluate(() => ({
      after: window.arcticLeap.graphics(), drawn: window.arcticLeap.drawn(),
    }));
    expect(after.backend).toBe(requested);
    expect(after.phase).toBe('ready');
    if (requested === 'webgpu') {
      expect(after.gpuFailure).toBeNull();
      expect(after.gpuFramesCompleted).toBeGreaterThanOrEqual(before.gpuFramesCompleted);
    }
    const { calls: draws, triangles } = drawn.passes.main;
    expect(draws).toBeGreaterThan(0);
    expect(triangles).toBeGreaterThan(0);
    await canvas.screenshot({ path: info.outputPath('playable-polar-night.png') });
    await page.getByRole('button', { name: 'Exit' }).click();
    await expect(canvas).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    await info.attach('wg04-playable-night', { body: JSON.stringify({ head, requested, actual,
      status: 'playable-night', light: 'aurora', quality: 'low', seed: 123, before, after, draws, triangles,
      airborneTick, frozenTick, pausedTick, canvasRemoved: true, errors, external,
      environment: 'software CI; low-quality canonical gameplay, not hardware or artistic acceptance' }),
      contentType: 'application/json' });
  } finally { await browser.close(); }
});
