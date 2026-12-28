import { Vector2, Vector4 } from 'three';
import { describe, expect, test } from 'vitest';
import { printNodeMaterial } from '../src/rendering/effects/print-node';
import { spriteTexture } from '../src/rendering/effects/texture';

describe('GPU-07 footprint node pass', () => {
  test('constructs the footprint graph with fixed floe transforms and caller-owned texture', () => {
    const sprites = spriteTexture(16);
    const uniforms = { uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() }, uPixels: { value: 720 }, uSprites: { value: sprites } };
    const floes = [new Vector4(0, 0, 1, 0), new Vector4(5, 2, 0, 1)];
    const original = floes.map(floe => floe.toArray());
    const pass = printNodeMaterial(uniforms, floes);
    try {
      expect(pass.material.isNodeMaterial).toBe(true);
      expect(pass.material.vertexNode).toBeTruthy();
      expect(pass.material.colorNode).toBeTruthy();
      expect(pass.material.opacityNode).toBeTruthy();
      expect(pass.material.transparent).toBe(true);
      expect(pass.material.depthWrite).toBe(false);
      for (const t of [0, 1, 1, 5, 0]) {
        uniforms.uTime.value = t;
        floes[1]!.set(5 + t, 2, Math.cos(t), Math.sin(t));
        pass.sync();
      }
      expect(floes[0]!.toArray()).toEqual(original[0]);
      expect(floes[1]!.toArray()).toEqual([5, 2, 1, 0]);
      const next = printNodeMaterial(uniforms, floes);
      next.material.dispose();
    } finally {
      pass.material.dispose();
      sprites.dispose();
    }
  });

  test('rejects an empty floe table before creating a material', () => {
    const sprites = spriteTexture(16);
    try {
      expect(() => printNodeMaterial({ uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() },
        uPixels: { value: 720 }, uSprites: { value: sprites } }, [])).toThrow(RangeError);
    } finally {
      sprites.dispose();
    }
  });
});
