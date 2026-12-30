import { describe, expect, it, vi } from 'vitest';
import { startupDimensions, nativeTextureLimit } from '../src/rendering/startup-requirements';
import { startupMessage } from '../src/rendering/startup-message';
import { loadAssets } from '../src/assets/loader';
import { BackendStartupError } from '../src/rendering/backend-selection';
import { QUALITY } from '../src/rendering/quality';

describe('native startup dimension requirements', () => {
  it('uses the hidden host viewport and caps DPR by quality', () => {
    expect(startupDimensions({ clientWidth: 0, clientHeight: 0 }, { width: 3840, height: 2160, density: 3 }, QUALITY.high))
      .toEqual({ width: 3840, height: 2160, density: 3, textureDimension: 7680 });
    expect(startupDimensions({ clientWidth: 0, clientHeight: 0 }, { width: 3840, height: 2160, density: 3 }, QUALITY.low).textureDimension).toBe(3840);
  });
  it('uses a visible host instead of viewport and retains the shadow requirement', () => {
    expect(startupDimensions({ clientWidth: 640, clientHeight: 360 }, { width: 3840, height: 2160, density: 2 }, QUALITY.high).textureDimension).toBe(4096);
    expect(startupDimensions({ clientWidth: 2001, clientHeight: 1000 }, { width: 3840, height: 2160, density: 1.5 }, QUALITY.medium).textureDimension).toBe(3002);
  });
  it('negotiates the required dimension and rejects an insufficient or invalid limit', () => {
    const adapter = { limits: { maxTextureDimension2D: 16384 } };
    expect(nativeTextureLimit(adapter, 8193)).toEqual({ maxTextureDimension2D: 8193 });
    expect(nativeTextureLimit(adapter, 16385)).toBeUndefined();
    expect(nativeTextureLimit(adapter, NaN)).toBeUndefined();
    expect(nativeTextureLimit(adapter, 0)).toBeUndefined();
  });
});
describe('actionable startup messages', () => {
  it('does not imply removing a forced override disables automatic WebGPU', () => {
    const message = startupMessage(new BackendStartupError('first-frame-timed-out'), true);
    expect(message).toContain('first frame');
    expect(message).toContain('?debug&backend=webgl2');
    expect(message).not.toContain('Remove backend');
  });
  it('distinguishes secure context, adapter, profile and dimension failures', () => {
    for (const [reason, detail] of [['insecure-context', 'HTTPS'], ['adapter-unavailable', 'adapter'], ['profile-unsupported', 'lighting profile'], ['device-requirements', 'lower graphics quality']] as const) {
      expect(startupMessage(new BackendStartupError(reason), false)).toContain(detail);
    }
    expect(startupMessage(Error('unknown'), false)).toContain('WebGPU or WebGL 2');
  });
  it('blames the connection and not the browser when a model does not arrive', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    try {
      const failed = await loadAssets({ assetBaseUrl: 'http://localhost/models/', models: ['arctic-fish'], levels: true, onExit() {} }).catch((error: unknown) => error);
      for (const forced of [false, true]) {
        expect(startupMessage(failed, forced)).toContain('press Start again');
        expect(startupMessage(failed, forced)).not.toMatch(/WebG/);
      }
    } finally { vi.unstubAllGlobals(); }
  });
});
