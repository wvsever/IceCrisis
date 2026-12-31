import { chromium, expect, test } from '@playwright/test';

// Chromium's WebGL-only lane may expose navigator.gpu without an adapter,
// or omit the API entirely. Both must fail closed with actionable advice.
async function expectExplicitWebGPURejected(page) {
  const problem = page.locator('#problem');
  await expect(problem).toBeVisible({ timeout: 60000 });
  await expect(problem).toHaveText(/^(?:No usable WebGPU adapter was found\. Check hardware acceleration and graphics drivers\.|This browser does not expose WebGPU\. Update your desktop browser and enable hardware acceleration\.) To try WebGL 2 explicitly, use \?debug&backend=webgl2\.$/);
  await expect(page.locator('#game canvas')).toHaveCount(0);
}

test('GPU-01 explicit playable WebGPU uses the real shared game loop', async ({}, info) => {
  // The preceding capability probe intentionally destroys native devices. A
  // new browser process isolates the real game from its software GPU instance,
  // as in the owned ice and ocean fixtures. Keep the matrix launch flags.
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  // A raw native canvas must render through the compositor before we can
  // attribute any playable failure to the game. Use a separate process so
  // its teardown cannot destroy the game's native instance.
  const compositor = process.env.GPU_CI_BACKEND === 'webgpu'
    ? await qualifyCompositor({ ...launchOptions, channel }, baseURL, info) : null;
  const browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const context = await browser.newContext({ viewport, baseURL });
    // Playwright Test owns tracing for all contexts, including manually
    // created ones. The configured retain-on-failure policy captures this
    // isolated browser too; never start or stop its tracing a second time.
    try {
      const page = await context.newPage();
      await qualify(page, info, compositor);
    } finally { await context.close(); }
  } finally { await browser.close(); }
});

async function qualifyCompositor(options, baseURL, info) {
  const browser = await chromium.launch(options);
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 640, height: 360 } });
    await page.goto('/');
    const initial = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) throw Error('Native WebGPU adapter unavailable');
      const device = await adapter.requestDevice();
      const canvas = document.createElement('canvas');
      canvas.id = 'gpu01-compositor-canary';
      canvas.width = canvas.height = 64;
      Object.assign(canvas.style, { position: 'fixed', inset: '0 auto auto 0', width: '64px', height: '64px', zIndex: '2147483647' });
      document.body.append(canvas);
      const context = canvas.getContext('webgpu');
      if (!context) throw Error('Native canvas context unavailable');
      const witness = { loss: null };
      device.lost.then(info => { witness.loss = info.reason + ': ' + info.message; });
      window.__gpu01Canary = { device, adapter, context, witness };
      device.pushErrorScope('validation');
      context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' });
      const encoder = device.createCommandEncoder();
      encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(),
        clearValue: { r: 1, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] }).end();
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      const validation = await device.popErrorScope();
      return { actual: 'webgpu', vendor: adapter.info.vendor, architecture: adapter.info.architecture,
        fallback: adapter.info.isFallbackAdapter, validation: validation?.message ?? null, loss: witness.loss };
    });
    const png = await page.locator('#gpu01-compositor-canary').screenshot({ path: info.outputPath('compositor-canary.png') });
    const pixels = await page.evaluate(async encoded => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      image.close();
      const bytes = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let red = 0;
      for (let i = 0; i < bytes.length; i += 4) if (bytes[i] >= 240 && bytes[i+1] <= 15 && bytes[i+2] <= 15 && bytes[i+3] >= 240) red++;
      return { red, total: bytes.length / 4, loss: window.__gpu01Canary.witness.loss };
    }, png.toString('base64'));
    const result = { ...initial, ...pixels };
    await info.attach('gpu01-compositor', { body: JSON.stringify(result), contentType: 'application/json' });
    expect(result.validation, JSON.stringify(result)).toBeNull();
    expect(result.loss, JSON.stringify(result)).toBeNull();
    expect(result.total).toBeGreaterThan(0);
    expect(result.red / result.total, 'Native WebGPU canvas compositor must present red pixels').toBeGreaterThanOrEqual(0.99);
    return result;
  } finally { await browser.close(); }
}

async function qualify(page, info, compositor) {
  const requested = process.env.GPU_CI_BACKEND;
  const errors = [], diagnostics = [];
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) diagnostics.push(message.text()); });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const observed = new WeakMap();
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      const result = Reflect.apply(original, this, [type, ...args]);
      if (result && ['webgpu', 'webgl2'].includes(type)) observed.set(this, type);
      return result;
    };
    window.__gpu01Actual = canvas => observed.get(canvas);
    // Distinguish application destruction from an externally lost device.
    const destroy = globalThis.GPUDevice?.prototype.destroy;
    window.__gpu01DeviceDestroys = [];
    if (destroy) GPUDevice.prototype.destroy = function(...args) {
      window.__gpu01DeviceDestroys.push(new Error('GPUDevice.destroy').stack);
      return Reflect.apply(destroy, this, args);
    };
  });
  page.on('pageerror', e => errors.push(e.message));
  // Explicit WebGPU is fail-closed in the WebGL-only environment.
  await page.goto('/?debug&backend=webgpu&quality=low&light=daylight&seed=123');
  await page.check('#drag');
  await page.click('#start');
  if (requested === 'webgl2') {
    await expectExplicitWebGPURejected(page);
    await info.attach('gpu01-playable', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested,
      status: 'explicit-webgpu-rejected', actual: null }), contentType: 'application/json' });
    return;
  }
  const canvas = page.locator('#game canvas');
  try { await page.waitForFunction(() => {
    const problem = document.querySelector('#problem');
    if (problem && !problem.hidden) throw Error('Playable WebGPU startup rejected: ' + problem.textContent);
    const view = window.arcticLeap;
    if (!view) return false;
    const graphics = view.graphics();
    if (graphics.phase === 'lost' || graphics.gpuFailure) {
      throw Error('Playable WebGPU failed before first qualified frame: ' + JSON.stringify({ graphics, destroys: window.__gpu01DeviceDestroys }));
    }
    return graphics.gpuFramesCompleted > 0 && view.state().tick > 5 && view.drawn().passes.main.calls > 0;
  }, undefined, { timeout: 60000 }); } catch (error) {
    await info.attach('gpu01-startup-console', { body: JSON.stringify(diagnostics), contentType: 'application/json' });
    throw Error(`${error}\nBrowser diagnostics: ${JSON.stringify(diagnostics.slice(-20))}`);
  }
  await expect(canvas).toHaveCount(1);
  const actual = await canvas.evaluate(el => window.__gpu01Actual(el));
  expect(actual).toBe('webgpu');
  const before = await page.evaluate(() => window.arcticLeap.graphics());
  expect(before.backend).toBe('webgpu');
  expect(before.phase).toBe('ready');
  expect(before.gpuFailure).toBeNull();
  expect(before.gpuFramesCompleted).toBeGreaterThan(0);
  // A new frame may already be in progress when this sample arrives.
  expect(before.nodePresentedFrames).toBeGreaterThanOrEqual(before.gpuFramesCompleted);
  expect(await page.evaluate(() => window.__gpu01DeviceDestroys)).toEqual([]);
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
  const finalGraphics = await page.evaluate(() => window.arcticLeap.graphics());
  expect(finalGraphics.phase).toBe('ready');
  expect(finalGraphics.gpuFailure).toBeNull();
  expect(finalGraphics.gpuFramesCompleted).toBeGreaterThanOrEqual(before.gpuFramesCompleted);
  expect(finalGraphics.nodePresentedFrames).toBeGreaterThanOrEqual(finalGraphics.gpuFramesCompleted);
  const report = await page.evaluate(() => window.arcticLeap.drawn());
  expect(report.passes.main.calls).toBeGreaterThan(0);
  expect(report.passes.main.triangles).toBeGreaterThan(0);
  // The actual canonical gameplay bear must use the complete composed coat,
  // not merely a fixture or the old base-skin-only material.
  expect(report.nodeCoat, JSON.stringify(report)).not.toBeNull();
  expect(report.nodeCoat.locks).toBeGreaterThan(0);
  expect(report.nodeCoat.shellLayers).toBeGreaterThan(0);
  expect(report.nodeCoat.shellLayers).toBeLessThanOrEqual(report.nodeCoat.shellBudget);
  expect(report.nodeReflection).toBeNull(); // Low quality allocates no mirror target.
  await canvas.screenshot({ path: info.outputPath('playable-webgpu.png') });
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(canvas).toHaveCount(0);
  expect(errors).toEqual([]);
  await info.attach('gpu01-playable', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null,
    requested, status: 'playable-vertical-slice', actual, compositor, before, finalGraphics, aimedTick: aimed.state.tick,
    airborneTick: airborne.tick, frozen, report, errors }), contentType: 'application/json' });
}

// Use diagnostic geometry to bound software-runner cost; the canonical low
// test above remains mandatory and verifies the authored coat.
test('GPU-01 playable medium WebGPU draws the scene mirrored on the water', async ({}, info) => {
  const requested = process.env.GPU_CI_BACKEND;
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  const browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const page = await browser.newPage({ viewport, baseURL });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/?debug&backend=webgpu&quality=medium&light=daylight&seed=123&shapes');
    await page.check('#drag');
    await page.click('#start');
    if (requested === 'webgl2') {
      await expectExplicitWebGPURejected(page);
      await info.attach('gpu01-reflection', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested,
        status: 'explicit-webgpu-rejected' }), contentType: 'application/json' });
      return;
    }
    await page.waitForFunction(() => {
      const problem = document.querySelector('#problem');
      if (problem && !problem.hidden) throw Error(problem.textContent);
      const view = window.arcticLeap;
      if (!view) return false;
      const graphics = view.graphics();
      if (graphics.phase === 'lost' || graphics.gpuFailure) throw Error(JSON.stringify(graphics));
      return graphics.gpuFramesCompleted >= 2 && view.drawn().nodeReflection?.passes >= 2 && view.drawn().nodeReflection?.valid === true;
    }, undefined, { timeout: 90000 });
    const report = await page.evaluate(() => ({ graphics: window.arcticLeap.graphics(), drawn: window.arcticLeap.drawn() }));
    expect(report.graphics.backend).toBe('webgpu');
    expect(report.graphics.phase).toBe('ready');
    expect(report.graphics.gpuFailure).toBeNull();
    // Inspect the actual context, not only the backend label, for the medium reflection path.
    const actualWebGPU = await page.locator('#game canvas').evaluate(canvas => canvas.getContext('webgpu') !== null);
    expect(actualWebGPU).toBe(true);
    const mirror = report.drawn.nodeReflection;
    // The mirror shows the scene itself, at half the size of the picture that Sharpness allows, and reaches past its sides by 14 percent (MIRROR_WIDER).
    expect(mirror.source).toBe('scene');
    expect(mirror.valid).toBe(true);
    expect(mirror.skipped).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(mirror.offscreen)).toBe(true);
    expect(mirror.offscreen).toBeGreaterThanOrEqual(0);
    expect(mirror.offscreen).toBeLessThanOrEqual(mirror.skipped);
    const { width, height, share } = report.drawn;
    expect(share).toBeGreaterThanOrEqual(0.6);
    expect(share).toBeLessThanOrEqual(1);
    expect(mirror.dimensions).toEqual([width, height].map((side, i) => Math.max(1, Math.round(Math.round(Math.max(1, Math.round(side * share)) * 0.5) * (i ? 1 : 1.14)))));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    await page.locator('#game canvas').screenshot({ path: info.outputPath('playable-medium-reflection.png') });
    await page.getByRole('button', { name: 'Exit' }).click();
    await expect(page.locator('#game canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    await info.attach('gpu01-reflection', { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested,
      status: 'playable-scene-reflection', actualWebGPU, ...report, errors }), contentType: 'application/json' });
  } finally { await browser.close(); }
});
