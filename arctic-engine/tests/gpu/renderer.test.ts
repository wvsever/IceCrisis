import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebGPURenderer } from 'three/webgpu';

/** Stands in for the renderer of three.js: it takes the device or the context that it is given. */
const made = vi.hoisted(() => ({ all: [] as { options: Record<string, unknown>; disposed: number }[], init: null as (() => Promise<void>) | null }));
vi.mock('three/webgpu', () => ({ ShadowNode: class { getShadowFilterFn() {} }, WebGPURenderer: class {
  backend: object; shadowMap = {}; _bindings = { _update() {} }; options: Record<string, unknown>; disposed = 0;
  constructor(options: Record<string, unknown>) { this.options = options; this.backend = options.forceWebGL ? { isWebGLBackend: true } : { isWebGPUBackend: true, _draw() {} }; made.all.push(this); }
  async init() { await made.init?.(); } getContext() {} setOpaqueSort() {} _renderObjectDirect() {} onDeviceLost() {} onError() {} async dispose() { this.disposed++; }
} }));
const { describe: summary, openGraphics } = await import('../../gpu/renderer.ts');

/** A graphics card with memory that is counted. */
function card({ fallback = false, features = ['shader-f16', 'something-else'], refuses = false } = {}) {
  const devices: { destroyed: boolean; destroy(): void }[] = [], asked: (GPUDeviceDescriptor | undefined)[] = [], limits = { maxBufferSize: 1000, maxTextureDimension2D: 16384 };
  const adapter = { info: { vendor: 'acme', architecture: '', device: '', description: 'card', isFallbackAdapter: fallback }, features: new Set(features), limits, async requestDevice(d?: GPUDeviceDescriptor) {
    asked.push(d); if (refuses || (d && asked.length === 1 && features.includes('lies'))) throw new Error('No device');
    let gone: (i: object) => void; const device = { destroyed: false, lost: new Promise((done) => { gone = done; }), features: new Set(d?.requiredFeatures ?? []), limits, destroy() { this.destroyed = true; gone({ reason: 'destroyed', message: 'gone' }); } }; devices.push(device); return device;
  } };
  return { devices, asked, gpu: { requestAdapter: async () => adapter as unknown } };
}
function page(gpu: unknown, webgl = true) {
  const make = () => ({ dataset: {} as Record<string, string>, cloneNode: make, replaceWith() {}, getContext: () => (webgl ? { getExtension: () => null, getSupportedExtensions: () => ['EXT_b', 'EXT_a'], getParameter: () => 'old card', RENDERER: 1 } : null) });
  vi.stubGlobal('navigator', { gpu }); vi.stubGlobal('isSecureContext', true); vi.stubGlobal('window', globalThis); return make() as unknown as HTMLCanvasElement;
}
beforeEach(() => { made.all.length = 0; made.init = null; vi.spyOn(console, 'info').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const settled = () => new Promise((done) => setTimeout(done, 5));

describe('opening the graphics', () => {
  it('takes WebGPU with what the card has and three.js can use, and writes down what it got', async () => {
    const c = card(), g = await openGraphics(page(c.gpu), 'auto');
    expect(summary(g)).toEqual({ backend: 'webgpu', requested: 'auto', reason: 'native-webgpu', gpu: 'acme card', features: ['shader-f16'], limits: expect.objectContaining({ maxBufferSize: 1000, maxTextureDimension2D: 16384 }) });
    expect(g.canvas.dataset).toMatchObject({ backend: 'webgpu', backendRequested: 'auto', backendReason: 'native-webgpu', gpu: 'acme card' });
    const report = JSON.parse(g.canvas.dataset.gpuStartup!);
    expect(report).toMatchObject({ schemaVersion: 1, requested: 'auto', backend: 'webgpu', reason: 'native-webgpu',
      attempts: [{ backend: 'webgpu', status: 'opened', phases: [
        { phase: 'adapterRequest', status: 'completed' }, { phase: 'deviceRequest', status: 'completed' },
        { phase: 'rendererConstruction', status: 'completed' }, { phase: 'rendererInit', status: 'completed' },
        { phase: 'contextAndSetup', status: 'completed' },
      ] }] });
    expect(report.elapsedMs).toBeGreaterThanOrEqual(report.attempts[0].elapsedMs);
    for (const phase of report.attempts[0].phases) {
      expect(Number.isFinite(phase.elapsedMs)).toBe(true);
      expect(phase.elapsedMs).toBeGreaterThanOrEqual(0);
    }
  });
  it('records a failed device request and its retry separately', async () => {
    const c = card({ features: ['shader-f16', 'lies'] });
    const g = await openGraphics(page(c.gpu), 'webgpu');
    const report = JSON.parse(g.canvas.dataset.gpuStartup!);
    expect(report.attempts[0].phases.slice(0, 4)).toMatchObject([
      { phase: 'adapterRequest', status: 'completed' },
      { phase: 'deviceRequest', status: 'failed' },
      { phase: 'retryAdapterRequest', status: 'completed' },
      { phase: 'retryDeviceRequest', status: 'completed' },
    ]);
    expect(report.attempts).toHaveLength(1);
    expect(report.backend).toBe('webgpu');
    g.close();
  });
  it('retains the interrupted WebGPU attempt separately from the fallback', async () => {
    const c = card();
    let release!: () => void;
    made.init = () => new Promise<void>(resolve => { made.init = null; release = resolve; });
    const g = await openGraphics(page(c.gpu), 'auto', '', { patience: 10 });
    const raw = g.canvas.dataset.gpuStartup!;
    const report = JSON.parse(raw);
    expect(report).toMatchObject({ requested: 'auto', backend: 'webgl2', reason: 'timed-out',
      attempts: [{ backend: 'webgpu', status: 'failed', reason: 'timed-out' },
        { backend: 'webgl2', status: 'opened' }] });
    expect(report.attempts[0].phases.at(-1)).toMatchObject({ phase: 'rendererInit', status: 'interrupted' });
    expect(report.attempts[1].phases.map((p: { phase: string }) => p.phase)).toEqual([
      'contextRequest', 'rendererConstruction', 'rendererInit', 'contextAndSetup']);
    release(); await settled();
    expect(g.canvas.dataset.gpuStartup).toBe(raw);
    g.close();
  });
  it('reports explicit WebGPU refusal without a fallback attempt', async () => {
    const canvas = page({ requestAdapter: async () => null });
    await expect(openGraphics(canvas, 'webgpu')).rejects.toThrow('adapter-unavailable');
    const report = JSON.parse(canvas.dataset.gpuStartup!);
    expect(report).toMatchObject({ requested: 'webgpu', backend: null, reason: 'adapter-unavailable',
      attempts: [{ backend: 'webgpu', status: 'failed', reason: 'adapter-unavailable' }] });
  });
  it('asks for less when the card gives less than it promised', async () => { const c = card({ features: ['shader-f16', 'lies'] }), g = await openGraphics(page(c.gpu), 'auto'); expect(g.backend).toBe('webgpu'); expect(g.features).toEqual([]); expect(c.asked[1]).toBeUndefined(); });
  const without: [string, () => unknown, object?][] = [
    ['api-unavailable', () => undefined], ['adapter-unavailable', () => ({ requestAdapter: async () => null })], ['software-adapter', () => card({ fallback: true }).gpu, { software: false }], ['device-unavailable', () => card({ refuses: true }).gpu],
    ['timed-out', () => ({ requestAdapter: () => new Promise(() => {}) }), { patience: 10 }],
  ];
  it.each(without)('goes on with WebGL 2, or fails when WebGPU was asked for: %s', async (reason, gpu, settings) => {
    const g = await openGraphics(page(gpu()), 'auto', '', settings); expect(summary(g)).toEqual({ backend: 'webgl2', requested: 'auto', reason, gpu: 'old card', features: ['EXT_a', 'EXT_b'], limits: {} });
    const canvas = page(gpu()); await expect(openGraphics(canvas, 'webgpu', '', settings)).rejects.toThrow(reason); expect(canvas.dataset).toMatchObject({ backend: '', backendReason: reason });
  });
  it('draws WebGPU in software only for who asks for it', async () => { expect((await openGraphics(page(card({ fallback: true }).gpu), 'webgpu')).backend).toBe('webgpu'); expect((await openGraphics(page(card({ fallback: true }).gpu), 'auto')).reason).toBe('software-adapter'); });
  it('goes on with WebGL 2 when the card is lost while it starts, or when the game cannot set up', async () => {
    const c = card(); made.init = async () => { made.init = null; c.devices[0]!.destroy(); await new Promise(() => {}); }; expect((await openGraphics(page(c.gpu), 'auto')).reason).toBe('device-lost');
    const d = card(), g = await openGraphics(page(d.gpu), 'auto', '', { opened: () => { throw new Error('No pass'); } }); await settled(); expect(g.reason).toBe('initialization-failed'); expect(d.devices[0]!.destroyed).toBe(true);
  });
  it('leaves nothing behind when the card answers too late', async () => {
    const c = card(), opened = vi.fn(); let go = () => {}; made.init = () => new Promise((done) => { made.init = null; go = done; });
    const g = await openGraphics(page(c.gpu), 'auto', '', { patience: 10, opened }); go(); await settled(); expect(g.reason).toBe('timed-out'); expect(opened).not.toHaveBeenCalled(); expect(c.devices.every((x) => x.destroyed)).toBe(true);
  });
  it('passes over WebGPU for a reason, but not when it was asked for', async () => { expect((await openGraphics(page(card().gpu), 'auto', 'repeated-loss')).reason).toBe('repeated-loss'); expect((await openGraphics(page(card().gpu), 'webgpu', 'repeated-loss')).backend).toBe('webgpu'); });
  it('says so when there is nothing to draw with', async () => { await expect(openGraphics(page(undefined, false), 'auto')).rejects.toThrow('webgl2-unavailable'); });
  it('gives the canvas samples and depth only when it needs them', async () => {
    const of = async (requested: 'webgpu' | 'webgl2', settings: object) => { const { antialias, depth } = ((await openGraphics(page(card().gpu), requested, '', settings)).renderer as unknown as (typeof made.all)[0]).options; return [antialias, depth]; };
    expect(await of('webgpu', {})).toEqual([true, true]); expect(await of('webgpu', { smooth: false })).toEqual([false, true]); expect(await of('webgl2', { smooth: false })).toEqual([true, true]);
    expect(await of('webgpu', { bare: true })).toEqual([false, false]); expect(await of('webgl2', { bare: true })).toEqual([false, false]);
  });
});

describe('open graphics', () => {
  it('says when the card is lost during play, but not when the game closes it', async () => {
    const c = card(), g = await openGraphics(page(c.gpu), 'auto'); c.devices[0]!.destroy(); expect(await g.lost).toBe('WebGPU: destroyed: gone');
    const h = await openGraphics(page(c.gpu), 'auto'), heard = vi.fn(); void h.lost.then(heard); h.close(); h.close(); await settled(); expect(heard).not.toHaveBeenCalled(); expect(c.devices[1]!.destroyed).toBe(true); expect((h.renderer as unknown as (typeof made.all)[0]).disposed).toBe(1);
  });
  it('gives back every device when it is opened and closed twice', async () => { const c = card(); for (let n = 0; n < 2; n++) { (await openGraphics(page(c.gpu), 'auto')).close(); await settled(); expect(c.devices.filter((d) => !d.destroyed)).toHaveLength(0); } });
  it('tells each fault, also those from before anyone listened', async () => {
    const fail = (r: WebGPURenderer, message: string) => (r.onError as unknown as (i: object) => void)({ api: 'WebGPU', type: 'Error', message });
    const g = await openGraphics(page(card().gpu), 'auto', '', { opened: (r) => fail(r, 'early') }), told: string[] = []; g.faults((w) => told.push(w)); fail(g.renderer, 'late'); g.close(); fail(g.renderer, 'closed');
    expect(told).toEqual(['WebGPU Error: early', 'WebGPU Error: late']);
  });
});
