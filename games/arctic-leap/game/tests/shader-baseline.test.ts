import { describe, expect, it } from 'vitest';
import { summarizeShaders, compareShaderBaselines, type CapturedShader } from '../src/rendering/shaders/shader-baseline';
import { measureShaderSource } from '../src/rendering/shaders/source-metrics';

const module = (source: string, digest = 'a', stage = 'fragment'): CapturedShader => ({
  language: 'wgsl', stage, sha256: digest.repeat(64), metrics: measureShaderSource('wgsl', source),
});
const baseline = (records: CapturedShader[], context = 'three-r188:fixture-v1') =>
  summarizeShaders('ocean-low', 'webgpu', context, records);

describe('shader baseline comparisons', () => {
  it('deduplicates repeated modules but preserves stage variants', () => {
    const a = module('let x = 1;');
    const result = baseline([a, a, module('let x = 2;', 'b'), module('let x = 1;', 'a', 'vertex')]);
    expect(result.stages.fragment?.uniqueModules).toBe(2);
    expect(result.stages.fragment?.totalCharacters).toBe(20);
    expect(result.stages.vertex?.uniqueModules).toBe(1);
  });

  it('reports actual growth with explicit tolerances and does not report reductions', () => {
    const old = baseline([module('let x = 1;')]);
    const next = baseline([module('let x = textureSample(t,s,p);', 'b')]);
    const result = compareShaderBaselines(old, next, { fraction: 0, absolute: 0 });
    expect(result.status).toBe('comparable');
    if (result.status === 'comparable') {
      expect(result.growth).toContainEqual({ stage: 'fragment', metric: 'textureCallSites', previous: 0, current: 1, allowed: 0 });
      expect(result.growth.some(x => x.metric === 'totalCharacters')).toBe(true);
    }
    expect(compareShaderBaselines(next, old, { fraction: 0, absolute: 0 })).toEqual({ status: 'comparable', growth: [] });
    expect(compareShaderBaselines(old, next, { fraction: 0, absolute: 100 })).toEqual({ status: 'comparable', growth: [] });
  });

  it('rejects incomparable and missing evidence instead of passing a regression check', () => {
    const old = baseline([module('let x = 1;')]);
    expect(compareShaderBaselines(old, baseline([module('let x = 1;')], 'different'), { fraction: 0, absolute: 0 }).status).toBe('incomparable');
    expect(compareShaderBaselines(old, baseline([module('let x = 1;', 'a', 'vertex')]), { fraction: 0, absolute: 0 }).status).toBe('incomparable');
    expect(() => baseline([])).toThrow();
    expect(() => baseline([{ ...module('let x = 1;'), language: 'glsl' }])).toThrow();
    expect(() => compareShaderBaselines(old, old, { fraction: NaN, absolute: 0 })).toThrow();
  });
});
