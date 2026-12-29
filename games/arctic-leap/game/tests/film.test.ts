import { CustomToneMapping, ShaderChunk, type WebGLRenderer } from 'three';
import { expect, test } from 'vitest';
import { airAt, FILM, useFilm } from '../src/rendering/film';

test('the film and the air reach the shaders of Three, once', () => {
  const renderer = {} as WebGLRenderer;
  useFilm(renderer);
  useFilm(renderer);
  expect(renderer.toneMapping).toBe(CustomToneMapping);
  expect(ShaderChunk.tonemapping_pars_fragment.split('vec3 CustomToneMapping(')).toHaveLength(2);
  expect(ShaderChunk.tonemapping_pars_fragment).toContain(FILM);
  expect(ShaderChunk.fog_fragment).toContain(airAt('max(vFogDepth, 0.0)'));
  // Both halves of the shader have to agree, and patching twice must not say it twice.
  for (const chunk of [ShaderChunk.shadowmap_pars_vertex, ShaderChunk.shadowmap_pars_fragment]) expect(chunk.match(/(centroid )*varying vec4 vDirectionalShadowCoord/g)).toEqual(['centroid varying vec4 vDirectionalShadowCoord']);
});
