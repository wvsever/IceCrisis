import { PerspectiveCamera, Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { FlatMirror } from '../water/flat-mirror.ts';

describe('flat mirror capture', () => {
  it('rejects invalid target dimensions and plane heights', () => {
    for (const shrink of [0, -1, NaN, Infinity]) {
      expect(() => new FlatMirror({ shrink })).toThrow('Invalid flat mirror options');
    }
    expect(() => new FlatMirror({ height: NaN })).toThrow('Invalid flat mirror options');
  });

  it('skips an invalid capture from below the water without touching the renderer', () => {
    const mirror = new FlatMirror();
    const eye = new PerspectiveCamera(60, 1, 0.1, 100);
    eye.position.set(0, -2, 5);
    eye.lookAt(0, 0, 0);
    eye.updateMatrixWorld(true);
    const getDrawingBufferSize = vi.fn();
    const renderer = { getDrawingBufferSize } as unknown as WebGPURenderer;
    try {
      mirror.render(renderer, new Scene(), eye, { hidden: [], lamps: [] });
      expect(getDrawingBufferSize).not.toHaveBeenCalled();
    } finally { mirror.dispose(); }
  });

  it('can create and dispose independent mirrors repeatedly', () => {
    for (let i = 0; i < 2; i++) {
      const mirror = new FlatMirror({ shrink: 2, height: 1 });
      expect(() => mirror.dispose()).not.toThrow();
    }
  });
});
