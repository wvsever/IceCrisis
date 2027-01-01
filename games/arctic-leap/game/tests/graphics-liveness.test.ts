import { afterEach, expect, test, vi } from 'vitest';
import { WebGPUGraphics } from '../src/rendering/webgpu-graphics';

vi.mock('three/webgpu', () => ({
  WebGPURenderer: class {
    readonly backend: { isWebGPUBackend: boolean; device: GPUDevice };
    readonly domElement = { tabIndex: 0, setAttribute() {}, remove() {} };
    constructor({ device }: { device: GPUDevice }) { this.backend = { isWebGPUBackend: true, device }; }
    async init() {}
    dispose() {}
  },
}));

afterEach(() => vi.unstubAllGlobals());

async function openSession() {
  let lose!: (info: GPUDeviceLostInfo) => void;
  const featureReads = vi.fn(() => new Set(['timestamp-query', 'shader-f16']));
  const adapterReads = vi.fn(() => ({ vendor: 'test', architecture: '', device: '', description: '', isFallbackAdapter: false }));
  const device = {
    get features() { return featureReads(); },
    limits: { maxTextureDimension2D: 4096, maxBindGroups: 4 },
    lost: new Promise<GPUDeviceLostInfo>(resolve => { lose = resolve; }),
    destroy: vi.fn(),
  };
  const adapter = { get info() { return adapterReads(); }, features: new Set(['timestamp-query']),
    requestDevice: async () => device };
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => adapter } });
  const result = await WebGPUGraphics.open(new AbortController().signal);
  if (result.status !== 'ready') throw Error('Expected ready graphics: ' + result.status);
  return { session: result.session, device, lose, featureReads, adapterReads };
}

test('repeated lifecycle and backend reads do not collect hardware diagnostics', async () => {
  const { session, featureReads, adapterReads } = await openSession();
  try {
    featureReads.mockClear();
    adapterReads.mockClear();
    for (let frame = 0; frame < 1000; frame++) {
      expect(session.lifecyclePhase).toBe('ready');
      expect(session.activeBackend).toBe('webgpu');
    }
    expect(featureReads).not.toHaveBeenCalled();
    expect(adapterReads).not.toHaveBeenCalled();
    const report = session.diagnostics;
    expect(report).toMatchObject({ phase: 'ready', backend: 'webgpu',
      rendererIdentity: { adapter: { vendor: 'test' }, device: { features: ['shader-f16', 'timestamp-query'] } } });
    expect(featureReads).toHaveBeenCalledTimes(1);
    expect(adapterReads).toHaveBeenCalledTimes(1);
    report.rendererIdentity!.device!.features.length = 0;
    expect(session.diagnostics.rendererIdentity!.device!.features).toEqual(['shader-f16', 'timestamp-query']);
  } finally { session.dispose(); }
});

test('direct lifecycle reads observe device loss and intentional disposal', async () => {
  const { session, device, lose } = await openSession();
  const changed = vi.fn();
  session.onChange = changed;
  lose({ reason: 'unknown', message: 'lost' });
  await Promise.resolve();
  expect(session.lifecyclePhase).toBe('lost');
  expect(session.diagnostics.phase).toBe('lost');
  expect(changed).toHaveBeenCalledExactlyOnceWith('lost');
  session.dispose();
  expect(session.lifecyclePhase).toBe('disposed');
  expect(session.diagnostics.phase).toBe('disposed');
  expect(device.destroy).toHaveBeenCalledTimes(1);
});
