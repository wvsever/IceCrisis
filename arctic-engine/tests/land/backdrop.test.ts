import { expect, it } from 'vitest';
import type { WebGPURenderer } from 'three/webgpu';
import { paintable } from '../../land/backdrop.ts';

const on = (adapterInfo?: object | null) => paintable({ backend: adapterInfo === null ? {} : { device: { adapterInfo } } } as unknown as WebGPURenderer);
it('paints far land small where drawing happens in software, so that a game does not stand still while it starts', () => {
  expect(on({ isFallbackAdapter: true })).toBeLessThanOrEqual(256); expect(on({ isFallbackAdapter: false, architecture: 'swiftshader' })).toBeLessThanOrEqual(256);
  expect(on({ isFallbackAdapter: false, architecture: 'gen-12lp' })).toBe(2048); expect(on()).toBe(2048); expect(on(null)).toBe(1024);
});
