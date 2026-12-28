import { describe, expect, it } from 'vitest';
import { observedBackend, shaderCapabilities, supportsShader } from '../src/rendering/shaders/capabilities';

describe('shader capability contracts', () => {
  it('does not infer WebGPU from requests or ambiguous backend markers', () => {
    expect(observedBackend(undefined)).toBe('unknown');
    expect(observedBackend({ forceWebGL: false })).toBe('unknown');
    expect(observedBackend({ isWebGPUBackend: true, isWebGLBackend: true })).toBe('unknown');
    expect(supportsShader(shaderCapabilities({}), {})).toBe(false);
  });

  it('keeps fallback distinct and does not advertise compute or device features', () => {
    const caps = shaderCapabilities({ isWebGLBackend: true }, ['shader-f16']);
    expect(caps.backend).toBe('webgl2');
    expect(supportsShader(caps, {})).toBe(true);
    expect(supportsShader(caps, { compute: true })).toBe(false);
    expect(supportsShader(caps, { features: ['shader-f16'] })).toBe(false);
  });

  it('uses only enabled device features', () => {
    const caps = shaderCapabilities({ isWebGPUBackend: true }, ['shader-f16']);
    expect(supportsShader(caps, { compute: true, features: ['shader-f16'] })).toBe(true);
    expect(supportsShader(caps, { features: ['timestamp-query'] })).toBe(false);
  });
});
