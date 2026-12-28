import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

async function evidence(info, name, data) {
  const path = info.outputPath(name + '.json');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested: process.env.GPU_CI_BACKEND, ...data }, null, 2) + '\n');
  await info.attach(name, { path, contentType: 'application/json' });
}

test('backend rejects invalid shader input and remains usable', async ({ page }, info) => {
  await page.goto('/');
  const report = await page.evaluate(async backend => {
    if (backend === 'webgpu') {
      const adapter = await navigator.gpu.requestAdapter({ forceFallbackAdapter: true });
      if (!adapter) throw new Error('No software WebGPU adapter');
      let rejected = false;
      try {
        const unexpected = await adapter.requestDevice({
          requiredLimits: { maxTextureDimension2D: adapter.limits.maxTextureDimension2D + 1 },
        });
        unexpected.destroy();
      } catch { rejected = true; }
      if (!rejected) throw new Error('Impossible device limit accepted');
      const fresh = await navigator.gpu.requestAdapter({ forceFallbackAdapter: true });
      if (!fresh) throw new Error('No replacement adapter');
      const device = await fresh.requestDevice();
      try {
        device.pushErrorScope('validation');
        const invalid = device.createShaderModule({ code: '@compute @workgroup_size(1) fn invalid() { missing(); }' });
        const messages = (await invalid.getCompilationInfo()).messages.map(m => ({ type: m.type, message: m.message }));
        const validation = await device.popErrorScope();
        device.pushErrorScope('validation');
        const valid = device.createShaderModule({ code: '@compute @workgroup_size(1) fn main() {}' });
        const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: valid, entryPoint: 'main' } });
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline); pass.dispatchWorkgroups(1); pass.end();
        device.queue.submit([encoder.finish()]);
        await device.queue.onSubmittedWorkDone();
        const subsequentError = await device.popErrorScope();
        return { actual: 'webgpu', rejected, invalidShaderRejected: messages.some(m => m.type === 'error'),
          messages, validation: validation?.message ?? null, subsequentError: subsequentError?.message ?? null, recovered: !subsequentError };
      } finally { device.destroy(); }
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL 2 unavailable');
    const shaders = [];
    let program, vao;
    try {
      const compile = (type, source) => {
        const shader = gl.createShader(type);
        if (!shader) throw new Error('Shader allocation failed');
        shaders.push(shader);
        gl.shaderSource(shader, source); gl.compileShader(shader);
        return shader;
      };
      const invalid = compile(gl.FRAGMENT_SHADER, '#version 300 es\nthis is not GLSL');
      const invalidShaderRejected = !gl.getShaderParameter(invalid, gl.COMPILE_STATUS);
      const log = gl.getShaderInfoLog(invalid);
      const vertex = compile(gl.VERTEX_SHADER, `#version 300 es
        void main() {
          vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
          gl_Position = vec4(p, 0.0, 1.0);
        }`);
      const fragment = compile(gl.FRAGMENT_SHADER, `#version 300 es
        precision highp float;
        out vec4 color;
        void main() { color = vec4(0.0, 1.0, 0.0, 1.0); }`);
      for (const shader of [vertex, fragment]) if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      program = gl.createProgram();
      gl.attachShader(program, vertex); gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.useProgram(program);
      gl.viewport(0, 0, 2, 2);
      gl.clearColor(1, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const pixel = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const error = gl.getError();
      return { actual: 'webgl2', invalidShaderRejected, log, pixel: Array.from(pixel), error, recovered: error === gl.NO_ERROR && pixel.join(',') === '0,255,0,255' };
    } finally {
      if (vao) gl.deleteVertexArray(vao);
      if (program) gl.deleteProgram(program);
      for (const shader of shaders) gl.deleteShader(shader);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }, process.env.GPU_CI_BACKEND);
  await evidence(info, 'negative-shader-paths', report);
  expect(report.actual).toBe(process.env.GPU_CI_BACKEND);
  expect(report.invalidShaderRejected).toBe(true);
  expect(report.recovered).toBe(true);
  if (report.actual === 'webgpu') {
    expect(report.rejected).toBe(true);
    expect(report.validation).not.toBeNull();
    expect(report.subsequentError).toBeNull();
  } else {
    expect(report.log).toBeTruthy();
    expect(report.pixel).toEqual([0, 255, 0, 255]);
  }
});

test('built CSP blocks external connections and scripts, permits local fetch', async ({ page, baseURL }, info) => {
  const forbidden = 'https://gpu-ci.invalid';
  const attempts = [];
  // No real external traffic even if the policy regresses.
  await page.route(forbidden + '/**', route => {
    attempts.push(route.request().url());
    return route.fulfill({ contentType: 'application/javascript', body: 'window.__externalExecuted = true;', headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto('/');
  const report = await page.evaluate(async external => {
    const violations = [];
    document.addEventListener('securitypolicyviolation', event => {
      violations.push({ directive: event.effectiveDirective, blocked: event.blockedURI, disposition: event.disposition });
    });
    const local = await fetch(location.href);
    let fetchBlocked = false;
    try { await fetch(external + '/connect'); } catch { fetchBlocked = true; }
    const script = document.createElement('script');
    const scriptBlocked = await new Promise(resolve => {
      script.onload = () => resolve(false); script.onerror = () => resolve(true);
      script.src = external + '/script.js'; document.head.append(script);
    });
    // CSP violation dispatch may occur after the fetch/script rejection.
    for (let i = 0; i < 50 && violations.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 20));
    return { localOK: local.ok, fetchBlocked, scriptBlocked, externalExecuted: window.__externalExecuted === true, violations };
  }, forbidden);
  await evidence(info, 'csp-negative-paths', { ...report, attempts, origin: new URL(baseURL).origin });
  expect(report.localOK).toBe(true);
  expect(report.fetchBlocked).toBe(true);
  expect(report.scriptBlocked).toBe(true);
  expect(report.externalExecuted).toBe(false);
  expect(report.violations.some(v => v.directive === 'connect-src' && v.disposition === 'enforce')).toBe(true);
  expect(report.violations.some(v => ['script-src', 'script-src-elem'].includes(v.directive) && v.disposition === 'enforce')).toBe(true);
  expect(attempts).toEqual([]);
});

test('non-trustworthy HTTP origin does not expose WebGPU', async ({ page }, info) => {
  // Synthetic intercepted origin: never contact an external service.
  await page.route('http://gpu-ci.invalid/**', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Insecure origin probe</title>',
  }));
  await page.goto('http://gpu-ci.invalid/');
  const report = await page.evaluate(() => ({ secure: isSecureContext, gpuExposed: 'gpu' in navigator, protocol: location.protocol }));
  await evidence(info, 'insecure-context', report);
  expect(report.protocol).toBe('http:');
  expect(report.secure).toBe(false);
  expect(report.gpuExposed).toBe(false);
});
