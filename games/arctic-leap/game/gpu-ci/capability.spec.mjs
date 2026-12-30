import { expect, test } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { verifyStartupRejection } from './startup-rejection.mjs';

const requested = process.env.GPU_CI_BACKEND;
async function evidence(info, browser, name, result) {
  const path = info.outputPath(name + '.json');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify({
    schema: 1, head: process.env.HEAD_SHA ?? null, browser: browser.version(),
    requested, environment: 'CPU-runner software graphics; no hardware performance claim',
    ...result,
  }, null, 2) + '\n');
  await info.attach(name, { path, contentType: 'application/json' });
}

test('actual software graphics API, shader compilation, pipeline and readback', async ({ page, browser }, info) => {
  await page.goto('/');
  const result = await page.evaluate(async (backend) => {
    const report = { secureContext: isSecureContext, actual: null, status: 'unsupported', checks: {}, error: null };
    let device, readback, storage, texture, pixelBuffer;
    try {
      if (!isSecureContext) throw new Error('Preview is not a secure context');
      if (backend === 'webgl2') {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
        if (!gl) throw new Error('WebGL 2 context unavailable');
        report.actual = 'webgl2';
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        report.renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
        if (!/swiftshader|llvmpipe|software/i.test(report.renderer ?? '')) {
          throw new Error('Software WebGL renderer not established');
        }
        try {
          gl.clearColor(1, 0, 0, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          const pixel = new Uint8Array(4);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          report.checks.pixel = Array.from(pixel);
          if (pixel.join(',') !== '255,0,0,255' || gl.getError() !== gl.NO_ERROR) throw new Error('WebGL pixel readback failed');
          report.status = 'verified';
        } finally {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
        return report;
      }
      if (!navigator.gpu) throw new Error('navigator.gpu unavailable');
      const adapter = await navigator.gpu.requestAdapter({ forceFallbackAdapter: true });
      if (!adapter) throw new Error('No WebGPU fallback adapter available');
      const a = adapter.info;
      report.adapter = { vendor: a?.vendor, architecture: a?.architecture, description: a?.description, isFallbackAdapter: a?.isFallbackAdapter };
      report.features = Array.from(adapter.features).sort();
      report.limits = { maxBufferSize: adapter.limits.maxBufferSize, maxTextureDimension2D: adapter.limits.maxTextureDimension2D, maxComputeWorkgroupsPerDimension: adapter.limits.maxComputeWorkgroupsPerDimension };
      if (a?.isFallbackAdapter !== true && !/swiftshader|llvmpipe|software|cpu/i.test([a?.vendor, a?.architecture, a?.description].join(' '))) {
        throw new Error('Software WebGPU adapter not established');
      }
      device = await adapter.requestDevice();
      report.actual = 'webgpu';
      report.status = 'failed';
      const uncaptured = [];
      device.addEventListener('uncapturederror', event => uncaptured.push(event.error.message));
      device.pushErrorScope('validation');
      const module = device.createShaderModule({ code: `
        @group(0) @binding(0) var<storage, read_write> output: array<u32>;
        @compute @workgroup_size(1) fn main() { output[0] = 42u; }
        @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
          var p = array<vec2f, 3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
          return vec4f(p[i], 0, 1);
        }
        @fragment fn fs() -> @location(0) vec4f { return vec4f(1,0,0,1); }
      ` });
      report.checks.compilation = (await module.getCompilationInfo()).messages.map(m => ({ type: m.type, message: m.message }));
      if (report.checks.compilation.some(m => m.type === 'error')) throw new Error('WGSL compilation failed');
      const compute = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
      const render = await device.createRenderPipelineAsync({
        layout: 'auto', vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
      });
      storage = device.createBuffer({ size: 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      readback = device.createBuffer({ size: 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      texture = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      pixelBuffer = device.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const encoder = device.createCommandEncoder();
      const c = encoder.beginComputePass();
      c.setPipeline(compute);
      c.setBindGroup(0, device.createBindGroup({ layout: compute.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: storage } }] }));
      c.dispatchWorkgroups(1);
      c.end();
      encoder.copyBufferToBuffer(storage, 0, readback, 0, 4);
      const r = encoder.beginRenderPass({ colorAttachments: [{ view: texture.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      r.setPipeline(render);
      r.draw(3);
      r.end();
      encoder.copyTextureToBuffer({ texture }, { buffer: pixelBuffer, bytesPerRow: 256 }, [1, 1, 1]);
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      report.checks.compute = new Uint32Array(readback.getMappedRange())[0];
      readback.unmap();
      await pixelBuffer.mapAsync(GPUMapMode.READ);
      report.checks.pixel = Array.from(new Uint8Array(pixelBuffer.getMappedRange()).slice(0, 4));
      pixelBuffer.unmap();
      const validation = await device.popErrorScope();
      report.checks.validation = validation?.message ?? null;
      report.checks.uncaptured = uncaptured;
      if (report.checks.compute !== 42 || report.checks.pixel.join(',') !== '255,0,0,255' || validation || uncaptured.length) throw new Error('GPU readback or validation failed');
      readback.destroy(); storage.destroy(); pixelBuffer.destroy(); texture.destroy();
      const lost = device.lost;
      device.destroy();
      report.checks.deviceLoss = (await lost).reason;
      if (report.checks.deviceLoss !== 'destroyed') throw new Error('Expected deliberate device destruction');
      const replacement = await navigator.gpu.requestAdapter({ forceFallbackAdapter: true });
      if (!replacement) throw new Error('No replacement adapter');
      const next = await replacement.requestDevice();
      try {
        await next.queue.onSubmittedWorkDone();
        report.checks.reinitialize = true;
      } finally { next.destroy(); }
      report.status = 'verified';
    } catch (error) {
      report.error = String(error);
    } finally {
      readback?.destroy(); storage?.destroy(); pixelBuffer?.destroy(); texture?.destroy(); device?.destroy();
    }
    return report;
  }, requested);
  await evidence(info, browser, 'capability', result);
  expect(result.status, result.error ?? 'Capability must be verified, not skipped').toBe('verified');
  expect(result.actual).toBe(requested);
});

test('built game reports observed canvas backend and retains local-only startup', async ({ page, browser, baseURL }, info) => {
  const external = [], errors = [];
  const origin = new URL(baseURL).origin;
  page.on('request', request => {
    const url = new URL(request.url());
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(request.url());
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const observed = new WeakMap();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      const result = Reflect.apply(original, this, [type, ...args]);
      if (result && ['webgpu', 'webgl2', 'webgl', 'experimental-webgl'].includes(type)) observed.set(this, type);
      return result;
    };
    window.__gpuCiObserved = canvas => observed.get(canvas) ?? null;
  });
  const result = { actual: null, sessions: [], startupSelections: [], secureContext: null, status: 'not-qualified', external, errors };
  try {
    await page.goto('/?debug&quality=low&seed=123');
    result.secureContext = await page.evaluate(() => isSecureContext);
    expect(result.secureContext).toBe(true);
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
    await page.check('#drag');
    for (let i = 0; i < 2; i++) {
      await page.click('#start');
      const canvas = page.locator('#game canvas');
      await expect(canvas).toHaveCount(1, { timeout: 60_000 });
      await expect(page.locator('.hud .hint')).not.toBeEmpty({ timeout: 60_000 });
      await page.waitForFunction(() => window.arcticLeap?.state().tick > 0);
      const actual = await canvas.evaluate(el => window.__gpuCiObserved(el));
      result.sessions.push(actual);
      result.actual = actual;
      expect(['webgpu', 'webgl2']).toContain(actual);
      expect(actual, 'Automatic development selection must exercise the lane actual backend').toBe(requested);
      const startup = await canvas.evaluate(el => ({ requested: el.dataset.backendRequested, reason: el.dataset.backendReason }));
      result.startupSelections.push(startup);
      expect(startup.requested).toBe('auto');
      if (requested === 'webgpu') expect(startup.reason).toBe('native-webgpu');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Exit' }).click();
      await expect(page.locator('#game > *')).toHaveCount(0);
    }
    expect(new Set(result.sessions).size).toBe(1);
    if (requested === 'webgpu') {
      test.setTimeout(240_000);
      result.injectedFailure = await verifyStartupRejection(page);
    }
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
    result.status = result.actual === requested ? 'backend-observed-startup-only' : 'fallback-observed-not-qualified';
    if (requested === 'webgpu' && result.actual !== 'webgpu') {
      test.info().annotations.push({ type: 'coverage-gap', description: 'Game used WebGL 2; only independent WebGPU capability probe may qualify.' });
      console.log('WEBGPU GAME COVERAGE GAP: actual backend = ' + result.actual);
    }
  } finally {
    await evidence(info, browser, 'game-startup', result);
  }
});
