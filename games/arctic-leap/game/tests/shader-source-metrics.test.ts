import { describe, expect, it } from 'vitest';
import { measureShaderSource } from '../src/rendering/shaders/source-metrics';

describe('generated shader lexical metrics', () => {
  it('counts WGSL bindings, sampling, derivatives and loops without counting comments', () => {
    const code = [
      '@group(0) @binding(0) var t: texture_2d<f32>;',
      '@group(0) @binding(1) var s: sampler;',
      '// @binding(2) textureSample(t,s,p)',
      '/* dpdx(p); loop { } */',
      'let a = textureSample(t,s,p);',
      'let b = dpdx(p);',
      'for (var i = 0; i < 3; i++) {}',
    ].join('\n');
    expect(measureShaderSource('wgsl', code)).toEqual({
      characters: code.length, lines: 7, bindingDeclarations: 2, samplerDeclarations: 1,
      textureDeclarations: 1, textureCallSites: 1, derivativeCallSites: 1, loopSites: 1,
    });
  });

  it('counts GLSL combined samplers and static call sites, not array elements', () => {
    const code = 'uniform highp sampler2D maps[4];\nuniform vec3 tint;\nvec4 c = texture(maps[0], uv);\nfloat d = fwidth(uv.x);\nwhile (false) {}';
    expect(measureShaderSource('glsl', code)).toEqual({
      characters: code.length, lines: 5, bindingDeclarations: 2, samplerDeclarations: 1,
      textureDeclarations: 1, textureCallSites: 1, derivativeCallSites: 1, loopSites: 1,
    });
  });
});
