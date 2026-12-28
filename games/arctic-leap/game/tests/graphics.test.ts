import { describe, expect, it, vi } from 'vitest';
import { renderPasses } from '../src/rendering/graphics';
import { boundedProbe, classifyBackend, isRedWitness } from '../src/rendering/webgpu-probe';

describe('graphics foundation', () => {
  it('distinguishes actual WebGPU initialization from fallback', () => {
    expect(classifyBackend({ isWebGPUBackend: true })).toEqual({ status: 'webgpu-initialized' });
    expect(classifyBackend({ isWebGLBackend: true })).toEqual({ status: 'fallback' });
    expect(classifyBackend(null)).toEqual({ status: 'fallback' });
    expect(classifyBackend({ isWebGPUBackend: false })).toEqual({ status: 'fallback' });
  });
  it('preserves mirror and main ordering', () => {
    const order: string[] = [];
    renderPasses(() => order.push('mirror'), () => order.push('main'));
    expect(order).toEqual(['mirror', 'main']);
  });
  it('does not render a main pass after a failed mirror', () => {
    let main = false;
    expect(() => renderPasses(() => { throw new Error('mirror'); }, () => { main = true; })).toThrow('mirror');
    expect(main).toBe(false);
  });
});

describe('WebGPU frame witness and bounded startup', () => {
  it('requires an opaque red drawn pixel, not the black clear colour', () => {
    expect(isRedWitness(new Uint8Array([255, 0, 0, 255]))).toBe(true);
    expect(isRedWitness([249, 4, 2, 250])).toBe(true);
    for (const pixel of [[0, 0, 0, 255], [255, 0, 0, 0], [255, 255, 255, 255], [255, 0, 0], [NaN, 0, 0, 255]]) {
      expect(isRedWitness(pixel)).toBe(false);
    }
  });
  it('returns a completed result without waiting for the deadline', async () => {
    expect(await boundedProbe(async () => ({ status: 'fallback' }), 1000)).toEqual({ status: 'fallback' });
  });
  it('signals cancellation and ignores a late completion', async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      let complete: ((value: { status: 'webgpu-initialized' }) => void) | undefined;
      const result = boundedProbe(s => {
        signal = s;
        return new Promise(resolve => { complete = resolve; });
      }, 100);
      await vi.advanceTimersByTimeAsync(100);
      expect(await result).toEqual({ status: 'timed-out' });
      expect(signal?.aborted).toBe(true);
      complete?.({ status: 'webgpu-initialized' });
      await Promise.resolve();
      expect(await result).toEqual({ status: 'timed-out' });
    } finally { vi.useRealTimers(); }
  });
  it('converts an initialization rejection to a diagnostic result', async () => {
    expect(await boundedProbe(async () => { throw Error('failed'); }, 1000)).toEqual({ status: 'initialization-failed' });
  });
});
