import { describe, expect, it, vi } from 'vitest';
import { admitBackend, AUTOMATIC_WEBGPU_ENABLED, backendRequest, meetsDeviceRequirements } from '../src/rendering/backend-selection';

const device = { features: new Set<GPUFeatureName>(), limits: { maxTextureDimension2D: 4096, maxBindGroups: 4 } };
const session = () => ({ device, dispose: vi.fn() });
describe('startup backend admission', () => {
  it('enables the development default and accepts only diagnostic overrides', async () => {
    expect(AUTOMATIC_WEBGPU_ENABLED).toBe(true);
    expect(backendRequest(false, 'webgpu')).toBe('auto');
    expect(backendRequest(true, 'webgl2')).toBe('webgl2');
    expect(backendRequest(true, 'webgpu')).toBe('webgpu');
    expect(backendRequest(true, 'unknown')).toBe('auto');
    const open = vi.fn(async () => ({ status: 'ready' as const, session: session() }));
    expect((await admitBackend('auto', false, true, 4096, open)).selection.reason).toBe('qualification-gate-closed');
    expect((await admitBackend('webgl2', true, true, 4096, open)).selection.reason).toBe('explicit-webgl2');
    expect(open).not.toHaveBeenCalled();
  });
  it('selects native WebGPU only when admitted', async () => {
    const native = session();
    const result = await admitBackend('auto', AUTOMATIC_WEBGPU_ENABLED, true, 4096, async () => ({ status: 'ready', session: native }));
    expect(result.selection).toEqual({ requested: 'auto', selected: 'webgpu', reason: 'native-webgpu' });
    expect(result.session).toBe(native);
    expect(native.dispose).not.toHaveBeenCalled();
  });
  it.each(['insecure-context', 'api-unavailable', 'fallback', 'initialization-failed', 'timed-out', 'device-lost', 'adapter-unavailable', 'device-requirements'] as const)(
    'reports %s and only falls back in automatic mode', async status => {
      const open = async () => ({ status });
      expect((await admitBackend('auto', true, true, 1024, open)).selection).toEqual({ requested: 'auto', selected: 'webgl2', reason: status });
      await expect(admitBackend('webgpu', false, true, 1024, open)).rejects.toMatchObject({ reason: status });
    });
  it('preserves unsupported light profiles rather than substituting another one', async () => {
    const open = vi.fn(async () => ({ status: 'ready' as const, session: session() }));
    expect((await admitBackend('auto', true, false, 1024, open)).selection.reason).toBe('profile-unsupported');
    await expect(admitBackend('webgpu', false, false, 1024, open)).rejects.toMatchObject({ reason: 'profile-unsupported' });
    expect(open).not.toHaveBeenCalled();
  });
  it('rejects inadequate device limits, disposes rejected sessions, and does not require timestamps', async () => {
    expect(meetsDeviceRequirements(device, 4096)).toBe(true);
    expect(meetsDeviceRequirements(device, 4096, ['timestamp-query'])).toBe(false);
    expect(meetsDeviceRequirements({ ...device, limits: { ...device.limits, maxBindGroups: 3 } }, 1024)).toBe(false);
    const native = session();
    const result = await admitBackend('auto', true, true, 8192, async () => ({ status: 'ready', session: native }));
    expect(result.selection.reason).toBe('device-requirements');
    expect(result.session).toBeUndefined();
    expect(native.dispose).toHaveBeenCalledOnce();
  });
  it('classifies a rejected open promise', async () => {
    const open = async () => { throw Error('driver failure'); };
    expect((await admitBackend('auto', true, true, 1024, open)).selection.reason).toBe('initialization-failed');
  });
});
