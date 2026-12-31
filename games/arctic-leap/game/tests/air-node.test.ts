import { Mesh, Vector2 } from 'three';
import { float } from 'three/tsl';
import { describe, expect, test } from 'vitest';
import { airNodeMaterial } from '../src/rendering/effects/air-node';
import type { FoamSurfaceNode } from '../src/rendering/effects/foam-node';
import { spriteTexture } from '../src/rendering/effects/texture';
import { EFFECTS } from '../src/rendering/effects';
import { effectsOf } from './drawn';
import { defaultCourse } from './helpers';

describe('GPU-07 airborne node pass', () => {
  test('constructs the shared surface expression and accepts pause, time reset and viewport updates', () => {
    const sprites = spriteTexture(16);
    const uniforms = { uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() }, uPixels: { value: 720 }, uSprites: { value: sprites } };
    let calls = 0;
    const surface: FoamSurfaceNode = (point, time, origin) => {
      calls++;
      return point.sub(origin).x.add(time).sin().mul(0.04);
    };
    const pass = airNodeMaterial(uniforms, surface);
    try {
      expect(calls).toBe(1);
      expect(pass.material.isNodeMaterial).toBe(true);
      expect(pass.material.vertexNode).toBeTruthy();
      expect(pass.material.colorNode).toBeTruthy();
      expect(pass.material.opacityNode).toBeTruthy();
      expect(pass.material.transparent).toBe(true);
      expect(pass.material.depthWrite).toBe(false);
      for (const t of [0, 1, 1, 4, 0]) {
        uniforms.uTime.value = t;
        uniforms.uWaterOrigin.value.set(t, -t);
        uniforms.uPixels.value = t ? 1080 : 0;
        pass.sync();
      }
      const next = airNodeMaterial(uniforms, () => float(0));
      next.material.dispose();
    } finally {
      pass.material.dispose();
      sprites.dispose();
    }
  });

  test('repeated authoritative fish events reuse the bounded air buffer and reset deterministically', () => {
    const effects = effectsOf(defaultCourse(), 'high');
    const play = () => {
      for (let i = 0; i < 80; i++) {
        effects.handle({ type: 'fish-out', position: { x: 2, y: 0, z: 3 }, fish: i % 3 }, i / 60);
        effects.handle({ type: 'fish-in', position: { x: 3, y: 0, z: 4 }, fish: i % 3 }, i / 60);
      }
      return ['from', 'go', 'look', 'more'].map(name => [...effects.air.geometry.getAttribute(name).array]);
    };
    try {
      const first = play();
      expect(effects.air.geometry.instanceCount).toBe(EFFECTS.high.air);
      expect(effects.air.alive(1.5)).toBeLessThanOrEqual(EFFECTS.high.air);
      expect(first.every(row => row.every(Number.isFinite))).toBe(true);
      effects.reset();
      expect(effects.air.alive(1.5)).toBe(0);
      expect(play()).toEqual(first);
    } finally {
      effects.group.traverse(o => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          for (const material of Array.isArray(o.material) ? o.material : [o.material]) material.dispose();
        }
      });
      effects.dispose();
    }
  });
});
