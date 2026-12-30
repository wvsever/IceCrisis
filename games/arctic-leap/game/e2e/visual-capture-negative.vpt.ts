import { test, expect, type Browser, type BrowserContext, type Page, type Route, type APIResponse } from '@playwright/test';
import { mkdir, readFile, writeFile, join, environment, checkoutHead } from './visual-capture-io.mjs';
import { runVisualCapture } from './visual-capture';
import type { CaptureSettings } from './visual-capture-contract';
import { sha256 } from './runtime-evidence.mjs';

type Fault = 'wrong-checkout' | 'wrong-revision' | 'unauthorized-stage' | 'corrupt-glb' | 'missing-glb' | 'webgl-context-loss';
type Injection = { kind: string; [key: string]: unknown };

// Only the Playwright-side object is wrapped. No application or approved asset
// is patched; all requests still travel through the real capture orchestration.
function override<T extends object>(target: T, methods: Partial<T>): T {
  return new Proxy(target, {
    get(obj, key) {
      if (Object.hasOwn(methods, key)) return Reflect.get(methods, key);
      const value = Reflect.get(obj, key, obj);
      return typeof value === 'function' ? value.bind(obj) : value;
    },
  });
}

function injectedBrowser(browser: Browser, fault: Fault, injections: Injection[]): Browser {
  return override(browser, {
    newContext: async (...args: Parameters<Browser['newContext']>) => {
      const context = await browser.newContext(...args);
      const intercept = (route: Route): Route => {
        if (!['corrupt-glb', 'missing-glb'].includes(fault) ||
            new URL(route.request().url()).pathname !== '/models/polar-bear-cub.glb') return route;
        return override(route, {
          fetch: async (...fetchArgs: Parameters<Route['fetch']>) => {
            const response = await route.fetch(...fetchArgs);
            const original = await response.body();
            const modified = Uint8Array.from(original);
            if (fault === 'corrupt-glb') modified[0] = (modified[0] ?? 0) ^ 255;
            injections.push({ kind: fault, originalSha256: sha256(original),
              injectedSha256: fault === 'corrupt-glb' ? sha256(modified) : sha256(new Uint8Array()),
              originalStatus: response.status(), injectedStatus: fault === 'missing-glb' ? 404 : response.status() });
            return override<APIResponse>(response, {
              status: () => fault === 'missing-glb' ? 404 : response.status(),
              body: async () => fault === 'missing-glb' ? original.subarray(0, 0) :
                (original.set(modified), original),
            });
          },
        });
      };
      // Wrap the capture engine's actual HTTP response boundary. It must reject
      // modified bytes BEFORE delivery to Chromium, not just during a later audit.
      const methods: Partial<BrowserContext> = {
        route: async (url, handler, options) => context.route(url, route => handler(intercept(route), route.request()), options),
        newPage: async () => {
          const page = await context.newPage();
          if (fault !== 'webgl-context-loss') return page;
          return override<Page>(page, {
            screenshot: async (...shotArgs: Parameters<Page['screenshot']>) => {
              const observed = await page.evaluate(async () => {
                const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
                const gl = canvas?.getContext('webgl2');
                const ext = gl?.getExtension('WEBGL_lose_context');
                if (!canvas || !gl || !ext) throw Error('VPT-01J injection unavailable: WEBGL_lose_context');
                const lost = new Promise<boolean>((resolve, reject) => {
                  const timeout = window.setTimeout(() => reject(Error('VPT-01J injection event deadline')), 5000);
                  canvas.addEventListener('webglcontextlost', () => {
                    window.clearTimeout(timeout);
                    resolve(gl.isContextLost());
                  }, { once: true });
                });
                ext.loseContext();
                return lost;
              });
              injections.push({ kind: fault, nativeContextLost: observed });
              return page.screenshot(...shotArgs);
            },
          });
        },
      };
      return override(context, methods);
    },
  });
}

function settings(): CaptureSettings {
  const backend = environment.GPU_CI_BACKEND;
  if (backend !== 'webgpu' && backend !== 'webgl2') throw Error('Explicit backend required');
  return {
    seed: 20261227, backend, quality: 'low', light: 'daylight', camera: 'steady',
    viewport: { width: 640, height: 360 }, dpr: 1,
    model: { stage: 'legacy-approved', revision: '9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad',
      sha256: 'd86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a' },
  };
}

const cases = [{ id: 'engine-spawn', tick: 0, hud: true }];
test('J-B00 positive control uses the real browser and capture engine', async ({ browser, baseURL }, info) => {
  expect(environment.HEAD_SHA).toBe(checkoutHead());
  const parent = info.outputPath('positive');
  await mkdir(parent, { recursive: true });
  const result = await runVisualCapture(browser, { settings: settings(), baseURL: baseURL!,
    outputDir: join(parent, 'capture'), cases, tape: () => [] });
  expect(result.status).toBe('captured');
  expect(result.captures).toHaveLength(1);
});

const faults: { id: string; fault: Fault; expected: RegExp; stage?: string }[] = [
  { id: 'J-B01', fault: 'wrong-checkout', expected: /Runtime evidence checkout does not match HEAD_SHA/ },
  { id: 'J-B02', fault: 'wrong-revision', expected: /Requested legacy model identity does not match owner register/, stage: 'static-assets' },
  { id: 'J-B03', fault: 'unauthorized-stage', expected: /Explicit immutable staged selection commit required/ },
  { id: 'J-B04', fault: 'corrupt-glb', expected: /VPT served build: wrong or missing response bytes: models\/polar-bear-cub\.glb/, stage: 'browser-startup' },
  { id: 'J-B05', fault: 'missing-glb', expected: /VPT served build: wrong or missing response bytes: models\/polar-bear-cub\.glb/, stage: 'browser-startup' },
  { id: 'J-B06', fault: 'webgl-context-loss', expected: /WebGL context lost|WebGL context unavailable|visual capture: WebGL context lost/i, stage: 'capture:engine-spawn' },
];

for (const { id, fault, expected, stage } of faults) {
  test(id + ' ' + fault, async ({ browser, baseURL }, info) => {
    test.skip(fault === 'webgl-context-loss' && environment.GPU_CI_BACKEND !== 'webgl2',
      'Native WebGL loss applies to WebGL 2 only; WebGPU device loss is separately pending');
    const config = settings(), injections: Injection[] = [];
    const parent = info.outputPath('negative');
    await mkdir(parent, { recursive: true });
    const outputDir = join(parent, 'capture');
    // Test worker-local process.env mutation; restore even on rejection.
    const mutableEnvironment = environment as Record<string, string | undefined>;
    const originalHead = mutableEnvironment.HEAD_SHA;
    if (fault === 'wrong-revision') config.model.revision = '0'.repeat(64);
    if (fault === 'unauthorized-stage') config.model.stage = 'DEV';
    let failure = '', receipt: { status?: string; stage?: string; error?: string; errors?: string[] } | null = null;
    try {
      if (fault === 'wrong-checkout') mutableEnvironment.HEAD_SHA = '0'.repeat(40);
      await runVisualCapture(injectedBrowser(browser, fault, injections), {
        settings: config, baseURL: baseURL!, outputDir, cases, tape: () => [],
      });
    } catch (error) {
      failure = String(error);
    } finally {
      if (originalHead === undefined) delete mutableEnvironment.HEAD_SHA;
      else mutableEnvironment.HEAD_SHA = originalHead;
    }
    try { receipt = JSON.parse(await readFile(new URL('file://' + join(outputDir, 'capture-failure.json')), 'utf8')); }
    catch { /* preflight failures precede output creation; require receipt below when expected */ }
    const observed = [failure, receipt?.error, ...(receipt?.errors ?? [])].join('\n');
    const report = { catalogueVersion: 1, qualification: 'NEGATIVE_TEST_ONLY',
      id, fault, expected: expected.source, checkout: checkoutHead(), backend: config.backend,
      failure, receipt, injections, outcome: failure && expected.test(observed) ? 'rejected-as-expected' :
        failure ? 'wrong-failure' : 'unexpected-acceptance' };
    const path = join(parent, 'negative-result.json');
    await writeFile(path, JSON.stringify(report, null, 2));
    await info.attach('negative-result', { path, contentType: 'application/json' });
    expect(failure, 'fault must not produce a successful capture').toBeTruthy();
    expect(observed, 'failure must identify the injected fault').toMatch(expected);
    if (stage) expect(receipt).toMatchObject({ status: 'failed', stage });
    if (fault === 'corrupt-glb' || fault === 'missing-glb') {
      expect(injections.length).toBeGreaterThan(0);
      for (const injection of injections) expect(injection.originalSha256).not.toBe(injection.injectedSha256);
    }
    if (fault === 'webgl-context-loss') expect(injections).toContainEqual({ kind: fault, nativeContextLost: true });
  });
}
