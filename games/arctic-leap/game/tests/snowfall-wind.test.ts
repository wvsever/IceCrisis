import { ShaderMaterial, Vector2 } from 'three';
import { describe, expect, test } from 'vitest';
import { legacyEffectMaterials } from '../src/rendering/effects/material-factory';
import { snowfallGust, snowfallGustVelocity } from '../src/rendering/effects/snowfall-wind';
import { spriteTexture } from '../src/rendering/effects/texture';
import { DAYLIGHT } from '../src/rendering/light';

describe('VQ-09 coherent snowfall gusts', () => {
  test('bounded, continuous, repeatable world displacement independent of frame cadence', () => {
    const out = new Vector2(), previous = new Vector2();
    snowfallGust(0, out);
    expect(out.toArray()).toEqual([0, 0]);
    for (let i = 1; i <= 3600; i++) {
      snowfallGust(i / 60, out);
      expect(Math.abs(out.x)).toBeLessThanOrEqual(1.02);
      expect(Math.abs(out.y)).toBeLessThanOrEqual(0.78);
      expect(out.distanceTo(previous)).toBeLessThan(0.013);
      previous.copy(out);
    }
    snowfallGust(7, out);
    const checkpoint = out.clone();
    expect(checkpoint.length()).toBeGreaterThan(0.1);
    snowfallGust(100, out);
    snowfallGust(7, out);
    expect(out.equals(checkpoint)).toBe(true);
    snowfallGust(0, out);
    expect(out.toArray()).toEqual([0, 0]);
  });

  test('AR-10 gust velocity is the bounded derivative of the ambient displacement', () => {
    const before = new Vector2(), after = new Vector2(), velocity = new Vector2();
    const h = 0.0001;
    for (let t = 0; t <= 60; t += 0.125) {
      snowfallGust(t - h, before);
      snowfallGust(t + h, after);
      snowfallGustVelocity(t, velocity);
      const derivative = after.sub(before).multiplyScalar(1 / (2 * h));
      expect(velocity.distanceTo(derivative)).toBeLessThan(0.000001);
      expect(Math.abs(velocity.x)).toBeLessThanOrEqual(0.84 * 0.52 + 0.09 * 0.83);
      expect(Math.abs(velocity.y)).toBeLessThanOrEqual(0.34 * 0.52 + 0.22 * 0.83);
    }
    snowfallGustVelocity(7, velocity);
    const checkpoint = velocity.clone();
    snowfallGustVelocity(100, velocity);
    snowfallGustVelocity(7, velocity);
    expect(velocity.equals(checkpoint)).toBe(true);
  });

  test('legacy visible pass uses the same displacement and resets without replacing its uniform', () => {
    const sprites = spriteTexture(16);
    const uniforms = { uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() }, uPixels: { value: 720 }, uSprites: { value: sprites } };
    const pass = legacyEffectMaterials('snowfall', uniforms, [], DAYLIGHT);
    try {
      expect(pass.material).toBeInstanceOf(ShaderMaterial);
      if (!(pass.material instanceof ShaderMaterial)) throw new Error('Expected legacy shader material');
      const value = pass.material.uniforms.uSnowGust!.value;
      const expected = new Vector2();
      for (const time of [1, 5, 5, 12, 0]) {
        uniforms.uTime.value = time;
        pass.sync?.();
        snowfallGust(time, expected);
        expect(pass.material.uniforms.uSnowGust!.value).toBe(value);
        expect(value.toArray()).toEqual(expected.toArray());
      }
      expect(pass.material.vertexShader).toContain('sway + gust');
    } finally { pass.material.dispose(); sprites.dispose(); }
  });
});
