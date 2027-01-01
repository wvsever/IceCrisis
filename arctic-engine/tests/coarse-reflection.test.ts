import { PerspectiveCamera, Scene, Vector2 } from 'three';
import { vec3 } from 'three/tsl';
import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { aside } from '../gpu/three-internals.ts';
import { CoarsePicture } from '../water/coarse-mirror.ts';

vi.mock('../gpu/three-internals.ts', () => ({ aside: vi.fn() }));

function setup(width = 0, height = 0) {
  const restore = vi.fn();
  vi.mocked(aside).mockReturnValue(restore);
  const api = {
    getDrawingBufferSize: vi.fn((size: Vector2) => size.set(width, height)),
    setClearColor: vi.fn(), setRenderTarget: vi.fn(), render: vi.fn(), clear: vi.fn(),
  };
  return { api, restore, renderer: api as unknown as WebGPURenderer };
}

describe('coarse reflection capture', () => {
  it('uses a nonzero target and only clears once until the next draw', () => {
    const { api, renderer } = setup();
    const mirror = new CoarsePicture(() => vec3(1), 0);
    try {
      mirror.draw(renderer, new Scene(), new PerspectiveCamera());
      expect([mirror.target.width, mirror.target.height]).toEqual([1, 1]);
      mirror.wipe(renderer);
      mirror.wipe(renderer);
      expect(api.clear).toHaveBeenCalledTimes(1);
      mirror.draw(renderer, new Scene(), new PerspectiveCamera());
      mirror.wipe(renderer);
      expect(api.clear).toHaveBeenCalledTimes(2);
    } finally { mirror.dispose(); }
  });

  it('restores renderer state when target binding fails', () => {
    const { api, restore, renderer } = setup(1920, 1080);
    const mirror = new CoarsePicture(() => vec3(1), 0);
    try {
      api.setRenderTarget.mockImplementationOnce(() => { throw new Error('target lost'); });
      expect(() => mirror.draw(renderer, new Scene(), new PerspectiveCamera())).toThrow('target lost');
      expect(restore).toHaveBeenCalledTimes(1);
      expect(api.render).not.toHaveBeenCalled();
      mirror.draw(renderer, new Scene(), new PerspectiveCamera());
      expect(api.render).toHaveBeenCalledTimes(1);
      expect([mirror.target.width, mirror.target.height]).toEqual([640, 360]);
    } finally { mirror.dispose(); }
  });

  it('retries an interrupted wipe instead of treating stale pixels as cleared', () => {
    const { api, restore, renderer } = setup();
    const mirror = new CoarsePicture(() => vec3(1), 0);
    try {
      api.clear.mockImplementationOnce(() => { throw new Error('clear failed'); });
      expect(() => mirror.wipe(renderer)).toThrow('clear failed');
      mirror.wipe(renderer);
      mirror.wipe(renderer);
      expect(api.clear).toHaveBeenCalledTimes(2);
      expect(restore).toHaveBeenCalledTimes(2);
    } finally { mirror.dispose(); }
  });
});
