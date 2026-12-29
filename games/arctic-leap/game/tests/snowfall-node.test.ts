import { Vector2 } from 'three';
import { describe, expect, test } from 'vitest';
import { snowfallPool } from '../src/rendering/effects/snowfall';
import { snowfallNodeMaterial } from '../src/rendering/effects/snowfall-node';
import { spriteTexture } from '../src/rendering/effects/texture';

describe('GPU-07 snowfall pass', () => {
  test.each([250, 600])('shared seed buffer: %i deterministic flakes', count => {
    const a = snowfallPool(count), b = snowfallPool(count);
    try {
      expect(a.geometry.instanceCount).toBe(count);
      expect(a.geometry.getAttribute('go')).toBeUndefined();
      const seed = a.geometry.getAttribute('from');
      expect(a.geometry.getAttribute('effectOrigin')).toBe(seed);
      expect(seed.count).toBe(count);
      expect([...seed.array]).toEqual([...b.geometry.getAttribute('from').array]);
      for (let i = 0; i < count; i++) {
        expect(seed.getX(i)).toBeGreaterThanOrEqual(0);
        expect(seed.getX(i)).toBeLessThan(1);
        expect(seed.getW(i)).toBeGreaterThanOrEqual(0.01199);
        expect(seed.getW(i)).toBeLessThan(0.02801);
      }
    } finally {
      a.geometry.dispose();
      b.geometry.dispose();
    }
  });

  test('node pass constructs an instanced transparent material and accepts shared time including reset', () => {
    const sprites = spriteTexture(16);
    const uniforms = { uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() }, uPixels: { value: 720 }, uSprites: { value: sprites } };
    const pass = snowfallNodeMaterial(uniforms);
    try {
      expect(pass.material.isNodeMaterial).toBe(true);
      expect(pass.material.vertexNode).toBeTruthy();
      expect(pass.material.colorNode).toBeTruthy();
      expect(pass.material.opacityNode).toBeTruthy();
      expect(pass.material.transparent).toBe(true);
      expect(pass.material.depthWrite).toBe(false);
      for (const time of [1, 1, 12, 0]) {
        uniforms.uTime.value = time;
        pass.sync();
      }
    } finally {
      pass.material.dispose();
      sprites.dispose();
    }
  });
});
