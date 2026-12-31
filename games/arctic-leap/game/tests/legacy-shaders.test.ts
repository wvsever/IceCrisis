import { expect, test } from 'vitest';

const sources = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
/** As in the boundary test of the engine: see the WebGPU-first policy in the AGENTS.md of the repository. */
const LEGACY = /\bWebGLRenderer\b|\b(?:Raw)?ShaderMaterial\b|\bonBeforeCompile\b|\bShader(?:Chunk|Lib)\b|\bEffectComposer\b|\bgl_[A-Z]\w+|#include\s*<|\bvoid\s+main\s*\(|\bglslFn\b/;
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
/** Checks that nobody has put a hook of WebGLRenderer on a registered material, and sets none. */
const OBSERVER = '../src/assets/bear-provenance.ts';

test('the game draws with node materials only: no shader for WebGLRenderer comes back', () => {
  const all = Object.entries(sources);
  expect(all.length).toBeGreaterThan(100);
  expect(all.filter(([path, text]) => path !== OBSERVER && LEGACY.test(code(text))).map(([path]) => path)).toEqual([]);
  expect(sources[OBSERVER]).not.toMatch(/\.(?:onBeforeCompile|customProgramCacheKey)\s*=(?!=)/);
});
