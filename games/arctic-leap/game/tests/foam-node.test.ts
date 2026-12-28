import { Vector2 } from 'three';
import { float } from 'three/tsl';
import { describe, expect, test } from 'vitest';
import { foamNodeMaterial, type FoamSurfaceNode } from '../src/rendering/effects/foam-node';
import { spriteTexture } from '../src/rendering/effects/texture';

describe('GPU-07 pooled foam node pass', () => {
  test('uses the supplied surface field, exposes node outputs and accepts shared time and origin changes', () => {
    const sprites = spriteTexture(16);
    const uniforms = { uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() }, uPixels: { value: 720 }, uSprites: { value: sprites } };
    let calls = 0;
    // Synthetic wave expression for graph construction, not ocean acceptance.
    const surface: FoamSurfaceNode = (point, time, origin) => {
      calls++;
      return point.sub(origin).x.add(time).sin().mul(0.04);
    };
    const pass = foamNodeMaterial(uniforms, surface);
    try {
      expect(calls).toBe(1);
      expect(pass.material.isNodeMaterial).toBe(true);
      expect(pass.material.vertexNode).toBeTruthy();
      expect(pass.material.opacityNode).toBeTruthy();
      expect(pass.material.colorNode).toBeTruthy();
      expect(pass.material.transparent).toBe(true);
      expect(pass.material.depthWrite).toBe(false);
      for (const t of [0, 1, 1, 3, 0]) {
        uniforms.uTime.value = t;
        uniforms.uWaterOrigin.value.set(t, -t);
        pass.sync();
      }
      // Caller still owns the texture and can construct another material.
      pass.material.dispose();
      const next = foamNodeMaterial(uniforms, () => float(0));
      next.material.dispose();
    } finally {
      sprites.dispose();
    }
  });
});
