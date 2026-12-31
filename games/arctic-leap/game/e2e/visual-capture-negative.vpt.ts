import { test, expect, type Browser, type BrowserContext, type Page, type Route, type APIResponse } from '@playwright/test';
import { mkdir, readFile, writeFile, join, environment, checkoutHead } from './visual-capture-io.mjs';
import { runVisualCapture } from './visual-capture';
import type { CaptureSettings } from './visual-capture-contract';
import { sha256 } from './runtime-evidence.mjs';
import type { DebugView } from '../src/game';
import { verifyCaptureProvenance } from './visual-provenance.mjs';
import { generateCourse } from '../src/world/generate';
import { decorate } from '../src/world/decoration';
import { modelsFor } from '../src/assets/ids';

type Fault = 'wrong-checkout' | 'wrong-revision' | 'unauthorized-stage' | 'corrupt-glb' | 'missing-glb' | 'webgl-context-loss' | 'webgpu-device-loss' | 'webgpu-shader-error' | 'webgpu-adapter-unavailable' | 'unexpected-webgl-fallback' | 'screenshot-timeout' | 'decoded-glb-substitution' | 'decoded-levels-substitution' | 'invalid-decoded-levels' | 'missing-decoded-geometry' | 'placeholder-substitution' | 'unauthorized-diagnostics' | 'missing-decoded-textures' | 'renderer-shader-compilation';
type Injection = { kind: string; [key: string]: unknown };
type FaultWindow = Window & { arcticLeap: DebugView; vptNativeDevice: () => GPUDevice | undefined; vptRejectAdapter: () => Promise<void>; gpu10Context?: () => string; vptRecordMutation: (data: Record<string, unknown>) => Promise<void> };
const decodedFaults: Fault[] = ['decoded-glb-substitution', 'decoded-levels-substitution', 'invalid-decoded-levels', 'missing-decoded-geometry', 'missing-decoded-textures'];
const gpuFaults: Fault[] = ['webgpu-device-loss', 'webgpu-shader-error', 'webgpu-adapter-unavailable', 'unexpected-webgl-fallback', 'renderer-shader-compilation'];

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
      let trackedPage: Page | undefined;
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
        close: async (...closeArgs: Parameters<BrowserContext['close']>) => {
          try {
            // Observe the actual fallback before teardown, even if the VPT
            // startup gate fails or times out before a screenshot can be taken.
            if ((fault === 'unexpected-webgl-fallback' || fault === 'placeholder-substitution') && trackedPage) {
              const witness = await trackedPage.evaluate(() => {
                const h = window as unknown as FaultWindow;
                return { graphics: h.arcticLeap?.graphics(), actualContext: h.gpu10Context?.(),
                  canvasCount: document.querySelectorAll('#game canvas').length,
                  modelResources: performance.getEntriesByType('resource').filter(entry => /\.(glb|levels)$/.test(new URL(entry.name).pathname)).length };
              });
              injections.push({ kind: fault, ...witness });
            }
          } catch (error) {
            injections.push({ kind: fault, witnessError: String(error) });
          } finally { await context.close(...closeArgs); }
        },
        route: async (url, handler, options) => context.route(url, route => handler(intercept(route), route.request()), options),
        newPage: async () => {
          const page = await context.newPage();
          trackedPage = page;
          if (decodedFaults.includes(fault)) {
            await page.exposeFunction('vptRecordMutation', (data: Record<string, unknown>) => {
              injections.push({ kind: fault, ...data });
            });
            await page.addInitScript(mode => {
              const nativeArrayBuffer = Response.prototype.arrayBuffer;
              const h = window as unknown as FaultWindow;
              const digest = async (bytes: ArrayBuffer) => Array.from(
                new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
                n => n.toString(16).padStart(2, '0')).join('');
              Response.prototype.arrayBuffer = async function(this: Response) {
                const original = await Reflect.apply(nativeArrayBuffer, this, []) as ArrayBuffer;
                if (!this.url) return original;
                const target = new URL(this.url).pathname;
                const isLevels = mode === 'decoded-levels-substitution' || mode === 'invalid-decoded-levels';
                if (target !== '/models/polar-bear-cub.' + (isLevels ? 'levels' : 'glb')) return original;
                const header = new DataView(original);
                let changed: ArrayBuffer;
                let removedMeshes = 0, removedTextures = 0;
                if (mode === 'invalid-decoded-levels') {
                  changed = original.slice(0);
                  new DataView(changed).setUint32(0, 0, true);
                } else if (isLevels) {
                  // Valid derivative container: append four whitespace bytes
                  // to its JSON header without changing any geometry indices.
                  const length = header.getUint32(0, true);
                  if (!length || length % 4 || length > original.byteLength - 4)
                    throw Error('VPT-01J invalid original derivative');
                  const out = new Uint8Array(original.byteLength + 4);
                  new DataView(out.buffer).setUint32(0, length + 4, true);
                  out.set(new Uint8Array(original, 4, length), 4);
                  out.fill(32, 4 + length, 8 + length);
                  out.set(new Uint8Array(original, 4 + length), 8 + length);
                  changed = out.buffer;
                } else {
                  // Repack the actual GLB's JSON chunk and preserve every
                  // following binary chunk. No fake response or source edit.
                  if (header.getUint32(0, true) !== 0x46546c67 ||
                      header.getUint32(4, true) !== 2 ||
                      header.getUint32(8, true) !== original.byteLength ||
                      header.getUint32(16, true) !== 0x4e4f534a)
                    throw Error('VPT-01J invalid original GLB');
                  const length = header.getUint32(12, true);
                  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(original, 20, length))) as {
                    asset: Record<string, unknown>; nodes?: Record<string, unknown>[]; materials?: Record<string, unknown>[];
                  };
                  if (mode === 'missing-decoded-geometry') {
                    for (const node of json.nodes ?? []) if (Object.hasOwn(node, 'mesh')) {
                      delete node.mesh;
                      removedMeshes++;
                    }
                    if (!removedMeshes) throw Error('VPT-01J no source mesh nodes to remove');
                  } else if (mode === 'missing-decoded-textures') {
                    const strip = (record: Record<string, unknown>) => {
                      for (const [key, value] of Object.entries(record)) {
                        if (key.endsWith('Texture') && value && typeof value === 'object' && Object.hasOwn(value, 'index')) {
                          delete record[key]; removedTextures++;
                        } else if (value && typeof value === 'object' && !Array.isArray(value)) strip(value as Record<string, unknown>);
                      }
                    };
                    for (const material of json.materials ?? []) strip(material);
                    if (!removedTextures) throw Error('VPT-01J no source material texture references to remove');
                  } else {
                    json.asset.extras = { vptNegativeOnly: true };
                  }
                  const encoded = new TextEncoder().encode(JSON.stringify(json));
                  const padded = Math.ceil(encoded.length / 4) * 4;
                  const tail = new Uint8Array(original, 20 + length);
                  const out = new Uint8Array(20 + padded + tail.length);
                  out.set(new Uint8Array(original, 0, 20));
                  const view = new DataView(out.buffer);
                  view.setUint32(8, out.length, true);
                  view.setUint32(12, padded, true);
                  out.fill(32, 20, 20 + padded);
                  out.set(encoded, 20);
                  out.set(tail, 20 + padded);
                  changed = out.buffer;
                }
                await h.vptRecordMutation({ path: target, originalSha256: await digest(original),
                  injectedSha256: await digest(changed), originalBytes: original.byteLength,
                  injectedBytes: changed.byteLength, removedMeshes, removedTextures,
                  boundary: 'browser-response-arraybuffer-after-http-verification' });
                return changed;
              };
            }, fault);
            return page;
          }
          if (fault === 'renderer-shader-compilation') {
            await page.exposeFunction('vptRecordMutation', (data: Record<string, unknown>) => {
              injections.push({ kind: fault, ...data });
            });
            await page.addInitScript(() => {
              const h = window as unknown as FaultWindow;
              const create = GPUDevice.prototype.createShaderModule;
              let injected = false;
              GPUDevice.prototype.createShaderModule = function(descriptor: GPUShaderModuleDescriptor) {
                if (injected || !/@(?:vertex|fragment)\b/.test(descriptor.code))
                  return Reflect.apply(create, this, [descriptor]);
                injected = true;
                // Corrupt an actual renderer-supplied render shader before
                // native compilation. Do not compile a separate test module.
                const code = descriptor.code + '\nfn vptNegativeFault() { vptUndefinedFunction(); }';
                const module = Reflect.apply(create, this, [{ ...descriptor, code }]) as GPUShaderModule;
                const digest = async (value: string) => Array.from(
                  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
                  n => n.toString(16).padStart(2, '0')).join('');
                void module.getCompilationInfo().then(async info => {
                  await h.vptRecordMutation({ boundary: 'renderer-supplied-wgsl-before-native-compilation',
                    shaderLabel: descriptor.label ?? null, originalSourceSha256: await digest(descriptor.code),
                    injectedSourceSha256: await digest(code),
                    compilationErrors: info.messages.filter(m => m.type === 'error').map(m => m.message) });
                }).catch(async error => { await h.vptRecordMutation({ witnessError: String(error) }); });
                return module;
              };
            });
            return page;
          }
          if (fault === 'placeholder-substitution') return override<Page>(page, {
            goto: async (url, options) => {
              const target = new URL(url, 'http://localhost:4173');
              target.searchParams.set('shapes', '');
              const response = await page.goto(target.pathname + target.search, options);
              const banner = await page.locator('#models').textContent();
              injections.push({ kind: fault, shapesRequested: true, banner });
              return response;
            },
          });
          if (fault === 'webgpu-adapter-unavailable' || fault === 'unexpected-webgl-fallback') {
            await page.exposeFunction('vptRejectAdapter', () => { injections.push({ kind: fault, nativeAdapterUnavailable: true }); });
            await page.addInitScript(() => {
              const h = window as unknown as FaultWindow;
              GPU.prototype.requestAdapter = async function() {
                await h.vptRejectAdapter();
                return null;
              };
            });
            if (fault === 'unexpected-webgl-fallback') return override<Page>(page, {
              goto: async (url, options) => {
                const target = new URL(url, 'http://localhost:4173');
                if (target.searchParams.get('backend') !== 'webgpu')
                  throw Error('VPT-01J expected explicit WebGPU navigation');
                target.searchParams.delete('backend');
                injections.push({ kind: fault, requestedNavigation: 'webgpu', injectedNavigation: 'auto' });
                // Actual application auto selection with a denied adapter;
                // the capture settings still request WebGPU.
                return page.goto(target.pathname + target.search, options);
              },
            });
            return page;
          }
          if (fault === 'webgpu-device-loss' || fault === 'webgpu-shader-error') {
            // Same browser-native context/device tracking used by WG-09.
            // Retain the actual canvas binding, not a separately created device.
            await page.addInitScript(() => {
              const contexts = new WeakMap<HTMLCanvasElement, GPUCanvasContext>();
              const devices = new WeakMap<GPUCanvasContext, GPUDevice>();
              const get = HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, ...args: [string, ...unknown[]]) {
                const result = Reflect.apply(get, this, args);
                if (result && args[0] === 'webgpu') contexts.set(this, result as GPUCanvasContext);
                return result;
              } as typeof get;
              const configure = GPUCanvasContext.prototype.configure;
              GPUCanvasContext.prototype.configure = function(config) {
                Reflect.apply(configure, this, [config]);
                devices.set(this, config.device);
              };
              (window as unknown as FaultWindow).vptNativeDevice = () => {
                const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
                const ctx = canvas && contexts.get(canvas);
                return ctx ? devices.get(ctx) : undefined;
              };
            });
            return override<Page>(page, {
              screenshot: async (...shotArgs: Parameters<Page['screenshot']>) => {
                // Capture real pixels first, then inject before the existing
                // post-capture frame validation. A valid stale PNG is not success.
                const bytes = await page.screenshot(...shotArgs);
                if (fault === 'webgpu-device-loss') {
                  const native = await page.evaluate(async () => {
                    const h = window as unknown as FaultWindow;
                    const device = h.vptNativeDevice();
                    if (!device || h.arcticLeap.graphics().backend !== 'webgpu')
                      throw Error('VPT-01J actual gameplay device not available');
                    const before = h.arcticLeap.graphics();
                    if (before.phase !== 'ready' || before.gpuFailure || !before.gpuFramesCompleted)
                      throw Error('VPT-01J device loss precondition failed');
                    const lost = device.lost;
                    device.destroy();
                    const info = await lost;
                    return { nativeLossReason: info.reason, nativeLossMessage: info.message, before };
                  });
                  injections.push({ kind: fault, ...native });
                  await page.waitForFunction(() => {
                    const g = (window as unknown as FaultWindow).arcticLeap.graphics();
                    return !!g.lastDeviceLoss;
                  }, undefined, { timeout: 10000, polling: 50 });
                } else {
                  // Compile invalid WGSL on the actual live gameplay device.
                  // This is a genuine native shader error, not a replacement
                  // of a gameplay material/pipeline shader.
                  const native = await page.evaluate(async () => {
                    const h = window as unknown as FaultWindow;
                    const device = h.vptNativeDevice();
                    if (!device || h.arcticLeap.graphics().backend !== 'webgpu')
                      throw Error('VPT-01J actual gameplay device not available');
                    const before = h.arcticLeap.graphics();
                    if (before.phase !== 'ready' || before.gpuFailure || !before.gpuFramesCompleted)
                      throw Error('VPT-01J shader fault precondition failed');
                    const nativeError = new Promise<string>((resolve, reject) => {
                      const timeout = window.setTimeout(() => reject(Error('VPT-01J native shader event deadline')), 5000);
                      device.addEventListener('uncapturederror', event => {
                        window.clearTimeout(timeout);
                        resolve(event.error.message);
                      }, { once: true });
                    });
                    const shader = device.createShaderModule({ label: 'VPT-01J invalid WGSL',
                      code: '@compute @workgroup_size(1) fn main() { vptUndefinedFunction(); }' });
                    const compilation = await shader.getCompilationInfo();
                    return { before, nativeError: await nativeError,
                      compilationErrors: compilation.messages.filter(m => m.type === 'error').map(m => m.message) };
                  });
                  injections.push({ kind: fault, ...native });
                  await page.waitForFunction(() => !!(window as unknown as FaultWindow).arcticLeap.graphics().gpuFailure,
                    undefined, { timeout: 10000, polling: 50 });
                }
                const after = await page.evaluate(() => (window as unknown as FaultWindow).arcticLeap.graphics());
                injections.push({ kind: fault, after });
                return bytes;
              },
            });
          }
          if (fault === 'screenshot-timeout') return override<Page>(page, {
            screenshot: async (...shotArgs: Parameters<Page['screenshot']>) => {
              // Native Playwright screenshot deadline, not a fabricated exception.
              injections.push({ kind: fault, nativeTimeoutMs: 1 });
              return page.screenshot({ ...shotArgs[0], timeout: 1 });
            },
          });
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

  // Reuse the actual captured frame and exact build, not a synthetic witness.
  // Recompute the policy from the independently planned course; do not
  // derive expected identities from the receipt that will be mutated.
  const source = JSON.parse(await readFile(new URL('file://' + join(parent, 'capture', 'capture-run.json')), 'utf8')) as
    typeof result & { build: unknown; runtimeAssets: unknown };
  const course = generateCourse(source.settings.seed);
  const policy = { expectedHead: checkoutHead(), expectedBackend: source.settings.backend, requireSoftware: !!environment.CI,
    expectedPaths: modelsFor(course).flatMap(id => ['models/' + id + '.glb', 'models/' + id + '.levels']),
    expectedSceneIds: ['polar-bear-cub', ...course.floes.map(floe => floe.model),
      ...course.fish.map(() => 'arctic-fish'), ...decorate(course, 0).nearBergs.map(() => 'iceberg')] };
  const baseline = verifyCaptureProvenance(source, source.build, source.runtimeAssets, policy);
  expect(baseline.schemaVersion).toBe(7);
  const witness = (evidence: typeof source) => {
    const value = evidence.captures[0]?.frame.bearProvenance;
    if (!value) throw Error('VPT-01J positive control missing decoded witness');
    return value;
  };
  const mutations: { id: string; expected: string; edit: (e: typeof source) => void }[] = [
    { id: 'J-P01', expected: 'missing or invalid decoded mesh/LOD bindings', edit: e => {
      const mesh = witness(e).instance.meshes[0]!;
      mesh.lod = mesh.lodCount;
    } },
    { id: 'J-P02', expected: 'missing or invalid decoded mesh/LOD bindings', edit: e => {
      witness(e).instance.meshes[0]!.positions = 0;
    } },
    { id: 'J-P03', expected: 'missing or invalid decoded mesh/LOD bindings', edit: e => {
      const textures = witness(e).instance.meshes.flatMap(m => m.materials.flatMap(material => material.textures));
      if (!textures.length) throw Error('VPT-01J positive control missing texture slots');
      textures[0]!.sha256 = 'invalid';
    } },
    { id: 'J-P04', expected: 'missing or wrong decoded bear instance', edit: e => {
      witness(e).instance.source.levelsSha256 = '0'.repeat(64);
    } },
    { id: 'J-P05', expected: 'scene asset roster differs from independently planned course', edit: e => {
      witness(e).sceneAssets.pop();
    } },
  ];
  const outcomes = mutations.map(({ id, expected, edit }) => {
    const altered = structuredClone(source);
    // Mutator/setup errors must never be accepted as consumer rejections.
    try { edit(altered); } catch (error) {
      return { id, expected, observed: String(error), outcome: 'injection-failed' };
    }
    try {
      verifyCaptureProvenance(altered, altered.build, altered.runtimeAssets, policy);
      return { id, expected, observed: 'consumer returned successfully', outcome: 'unexpected-acceptance' };
    } catch (error) {
      const observed = String(error);
      return { id, expected, observed, outcome: observed === 'Error: VPT provenance: ' + expected
        ? 'rejected-as-expected' : 'wrong-failure' };
    }
  });
  const reportPath = join(parent, 'negative-provenance-results.json');
  await writeFile(reportPath, JSON.stringify({ catalogueVersion: 3, qualification: 'NEGATIVE_TEST_ONLY',
    source: 'actual positive browser capture; copied witness mutations, not live object mutation',
    checkout: checkoutHead(), backend: source.settings.backend, sourcePngSha256: source.captures[0]!.sha256,
    results: outcomes }, null, 2));
  await info.attach('negative-provenance-results', { path: reportPath, contentType: 'application/json' });
  for (const outcome of outcomes) expect(outcome, outcome.id).toMatchObject({ outcome: 'rejected-as-expected' });
});

const faults: { id: string; fault: Fault; expected: RegExp; stage?: string }[] = [
  { id: 'J-B01', fault: 'wrong-checkout', expected: /Runtime evidence checkout does not match HEAD_SHA/ },
  { id: 'J-B02', fault: 'wrong-revision', expected: /Requested legacy model identity does not match owner register/, stage: 'static-assets' },
  { id: 'J-B03', fault: 'unauthorized-stage', expected: /Explicit immutable staged selection commit required/ },
  { id: 'J-B04', fault: 'corrupt-glb', expected: /VPT served build: wrong or missing response bytes: models\/polar-bear-cub\.glb/, stage: 'game-startup' },
  { id: 'J-B05', fault: 'missing-glb', expected: /VPT served build: wrong or missing response bytes: models\/polar-bear-cub\.glb/, stage: 'game-startup' },
  { id: 'J-B06', fault: 'webgl-context-loss', expected: /WebGL context lost|WebGL context unavailable|visual capture: WebGL context lost/i, stage: 'capture:engine-spawn' },
  { id: 'J-B07', fault: 'webgpu-device-loss', expected: /GPU frame not completed or device lost|Gameplay backend mismatch: expected webgpu, reported webgpu, canvas (?:webgpu|no-canvas|unknown), phase lost/i, stage: 'capture:engine-spawn' },
  { id: 'J-B08', fault: 'webgpu-shader-error', expected: /GPU frame not completed or device lost/i, stage: 'capture:engine-spawn' },
  { id: 'J-B09', fault: 'webgpu-adapter-unavailable', expected: /Explicit WebGPU startup failed: (adapter-unavailable|initialization-failed)/i, stage: 'game-startup' },
  { id: 'J-B10', fault: 'screenshot-timeout', expected: /page\.screenshot: Timeout 1ms exceeded|screenshot.*Timeout 1ms exceeded/i, stage: 'capture:engine-spawn' },
  { id: 'J-B11', fault: 'unexpected-webgl-fallback', expected: /Gameplay backend mismatch: expected webgpu, reported webgl2, canvas webgl2, phase ready/i, stage: 'game-startup' },
  { id: 'J-B12', fault: 'decoded-glb-substitution', expected: /Missing or wrong decoded bear instance/i, stage: 'capture:engine-spawn' },
  { id: 'J-B13', fault: 'decoded-levels-substitution', expected: /missing or wrong decoded bear instance|missing or wrong decoded scene asset identity/i, stage: 'evidence' },
  { id: 'J-B14', fault: 'invalid-decoded-levels', expected: /Invalid geometry derivative/i, stage: 'game-startup' },
  { id: 'J-B15', fault: 'missing-decoded-geometry', expected: /The simpler versions belong to another model|Decoded bear has no meshes or clips/i, stage: 'game-startup' },
  { id: 'J-B16', fault: 'placeholder-substitution', expected: /Missing runtime asset receipt/i, stage: 'loaded-asset-verification' },
  { id: 'J-B17', fault: 'unauthorized-diagnostics', expected: /Diagnostic camera requires explicit non-release loopback debug build/i, stage: 'game-startup' },
  { id: 'J-B18', fault: 'missing-decoded-textures', expected: /Missing or wrong decoded bear instance/i, stage: 'capture:engine-spawn' },
  { id: 'J-B19', fault: 'renderer-shader-compilation', expected: /Explicit WebGPU startup failed: (scene-validation-failed|scene-construction-failed|first-frame-failed)|WebGPU startup frame failed|shader error|validation error/i, stage: 'game-startup' },
];

for (const { id, fault, expected: defaultExpected, stage: defaultStage } of faults) {
  test(id + ' ' + fault, async ({ browser, baseURL }, info) => {
    test.skip(fault === 'webgl-context-loss' && environment.GPU_CI_BACKEND !== 'webgl2',
      'Native WebGL loss applies to WebGL 2 only');
    test.skip(gpuFaults.includes(fault) && environment.GPU_CI_BACKEND !== 'webgpu', 'Native WebGPU-only fault');
    const config = settings(), injections: Injection[] = [];
    // On the legacy WebGL 2 path, removing the source texture references
    // invalidates vMapUv before decoded-instance provenance is reached.
    // Require that specific native rejection and its observed capture stage.
    const textureShaderFailure = fault === 'missing-decoded-textures' && config.backend === 'webgl2';
    const expected = textureShaderFailure
      ? /THREE\.WebGLProgram: Shader Error[\s\S]*'vMapUv'\s*:\s*undeclared identifier/i : defaultExpected;
    const stage = textureShaderFailure ? 'loaded-asset-verification' : defaultStage;
    const parent = info.outputPath('negative');
    await mkdir(parent, { recursive: true });
    const outputDir = join(parent, 'capture');
    // Test worker-local process.env mutation; restore even on rejection.
    const mutableEnvironment = environment as Record<string, string | undefined>;
    const originalHead = mutableEnvironment.HEAD_SHA;
    if (fault === 'wrong-revision') config.model.revision = '0'.repeat(64);
    if (fault === 'unauthorized-stage') config.model.stage = 'DEV';
    if (fault === 'unauthorized-diagnostics') config.diagnosticView = 'front';
    const requestedCases = fault === 'unauthorized-diagnostics' ? cases.map(c => ({ ...c, hud: false })) : cases;
    let failure = '', receipt: { status?: string; stage?: string; error?: string; errors?: string[] } | null = null;
    try {
      if (fault === 'wrong-checkout') mutableEnvironment.HEAD_SHA = '0'.repeat(40);
      await runVisualCapture(injectedBrowser(browser, fault, injections), {
        settings: config, baseURL: baseURL!, outputDir, cases: requestedCases, tape: () => [],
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
    let successReceipt = false;
    try {
      await readFile(new URL('file://' + join(outputDir, 'capture-run.json')), 'utf8');
      successReceipt = true;
    } catch { /* No success receipt is expected. */ }
    let assertionFailure: unknown;
    try {
      expect(successReceipt, 'negative case must not publish a success receipt').toBe(false);
      expect(failure, 'fault must not produce a successful capture').toBeTruthy();
      expect(observed, 'failure must identify the injected fault').toMatch(expected);
      if (stage) expect(receipt).toMatchObject({ status: 'failed', stage });
      if (fault === 'corrupt-glb' || fault === 'missing-glb') {
        expect(injections.length).toBeGreaterThan(0);
        for (const injection of injections) expect(injection.originalSha256).not.toBe(injection.injectedSha256);
      }
      if (fault === 'webgl-context-loss') expect(injections).toContainEqual({ kind: fault, nativeContextLost: true });
      if (fault === 'webgpu-device-loss') {
        expect(injections).toEqual(expect.arrayContaining([expect.objectContaining({ kind: fault, nativeLossReason: 'destroyed' })]));
        expect(injections).toEqual(expect.arrayContaining([expect.objectContaining({ kind: fault,
          after: expect.objectContaining({ lastDeviceLoss: expect.any(Object) }) })]));
      }
      if (fault === 'webgpu-shader-error') {
        expect(injections).toEqual(expect.arrayContaining([expect.objectContaining({ kind: fault,
          nativeError: expect.stringMatching(/shader|vptUndefinedFunction/i),
          compilationErrors: expect.arrayContaining([expect.any(String)]) })]));
        expect(injections).toEqual(expect.arrayContaining([expect.objectContaining({ kind: fault,
          after: expect.objectContaining({ gpuFailure: expect.stringMatching(/WebGPU:/) }) })]));
      }
      if (fault === 'webgpu-adapter-unavailable' || fault === 'unexpected-webgl-fallback')
        expect(injections).toContainEqual({ kind: fault, nativeAdapterUnavailable: true });
      if (fault === 'unexpected-webgl-fallback') {
        expect(injections).toContainEqual({ kind: fault, requestedNavigation: 'webgpu', injectedNavigation: 'auto' });
        expect(injections).toEqual(expect.arrayContaining([expect.objectContaining({ kind: fault, actualContext: 'webgl2',
          graphics: expect.objectContaining({ backend: 'webgl2', phase: 'ready',
            startup: expect.objectContaining({ requested: 'auto', selected: 'webgl2' }) }) })]));
      }
      if (fault === 'screenshot-timeout') expect(injections).toContainEqual({ kind: fault, nativeTimeoutMs: 1 });
      if (decodedFaults.includes(fault)) {
        expect(injections).toHaveLength(1);
        expect(injections[0]).toMatchObject({ kind: fault,
          boundary: 'browser-response-arraybuffer-after-http-verification',
          originalSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
          injectedSha256: expect.stringMatching(/^[a-f0-9]{64}$/) });
        expect(injections[0]?.originalSha256).not.toBe(injections[0]?.injectedSha256);
        if (fault === 'missing-decoded-geometry') expect(Number(injections[0]?.removedMeshes)).toBeGreaterThan(0);
        if (fault === 'missing-decoded-textures') expect(Number(injections[0]?.removedTextures)).toBeGreaterThan(0);
      }
      if (fault === 'renderer-shader-compilation') {
        expect(injections).toHaveLength(1);
        expect(injections[0]).toMatchObject({ kind: fault, boundary: 'renderer-supplied-wgsl-before-native-compilation',
          originalSourceSha256: expect.stringMatching(/^[a-f0-9]{64}$/), injectedSourceSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
          compilationErrors: expect.arrayContaining([expect.stringMatching(/vptUndefinedFunction/i)]) });
        expect(injections[0]?.originalSourceSha256).not.toBe(injections[0]?.injectedSourceSha256);
      }
      if (fault === 'placeholder-substitution') {
        expect(injections).toEqual(expect.arrayContaining([
          expect.objectContaining({ kind: fault, shapesRequested: true, banner: expect.stringMatching(/temporary shapes/i) }),
          expect.objectContaining({ kind: fault, canvasCount: 1, modelResources: 0,
            actualContext: config.backend, graphics: expect.objectContaining({ backend: config.backend, phase: 'ready' }) }),
        ]));
      }
    } catch (error) { assertionFailure = error; }
    const report = { catalogueVersion: 3, qualification: 'NEGATIVE_TEST_ONLY',
      id, fault, expected: expected.source, checkout: checkoutHead(), backend: config.backend,
      failure, receipt, injections, successReceipt,
      assertionFailure: assertionFailure ? String(assertionFailure) : null,
      outcome: !failure || successReceipt ? 'unexpected-acceptance' :
        assertionFailure ? 'wrong-failure' : 'rejected-as-expected' };
    const path = join(parent, 'negative-result.json');
    await writeFile(path, JSON.stringify(report, null, 2));
    await info.attach('negative-result', { path, contentType: 'application/json' });
    if (assertionFailure) throw assertionFailure;
  });
}
