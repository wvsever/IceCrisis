import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fallsAt } from '../src/sim/calving.ts';
import { MOST } from '../src/view/swell.ts';

/** What may not come back in src/: see the WebGPU-first policy in the AGENTS.md of the repository. */
const RULES: Record<string, RegExp> = {
  WebGLRenderer: /\bWebGLRenderer\b/,
  ShaderMaterial: /\bShaderMaterial\b/,
  RawShaderMaterial: /\bRawShaderMaterial\b/,
  onBeforeCompile: /\bonBeforeCompile\b/,
  ShaderChunk: /\bShader(?:Chunk|Lib)\b/,
  EffectComposer: /\bEffectComposer\b|\/postprocessing\//,
  GLSL: /\bgl_[A-Z]\w+|#include\s*<|#version\s+\d|\b(?:uniform|varying|attribute|in|out)\s+(?:(?:high|medium|low)p\s+)?(?:float|int|[iu]?vec[234]|mat[234]|sampler\w+)\s+\w|\b(?:float|[iu]?vec[234]|mat[234])\s+\w+\s*[=;(,]|\bprecision\s+(?:high|medium|low)p\b|\btexture2D\s*\(|\bvoid\s+main\s*\(|\bglslFn\b|\.(?:glsl|vert|frag)\b['"?]/,
  WGSL: /@(?:vertex|fragment|compute|builtin|location|binding|group)\b|\bvar<\w+|\bwgslFn\b|\.wgsl\b['"?]/,
};
/** Comments that stand on lines of their own may name the old things. Everything else counts. */
const code = (text: string) => text.replace(/^[ \t]*(?:\/\*[\s\S]*?\*\/|\/\/.*)/gm, '');
const legacy = (text: string) => { const c = code(text); return Object.keys(RULES).filter((r) => RULES[r]!.test(c)); };

const src = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'));

describe('rendering', () => {
  it('has no legacy rendering in src/', () => {
    const read = files.filter((f) => /\.(?:[cm]?[jt]sx?|html)$/.test(f));
    expect(read).toContain('main.ts');
    expect(read.flatMap((f) => legacy(readFileSync(src + f, 'utf8')).map((r) => `${f}: ${r}`))).toEqual([]);
    expect(files.filter((f) => /\.(?:glsl|vert|frag|wgsl)$/.test(f))).toEqual([]);
  });

  const samples: [string, string][] = [
    ['WebGLRenderer', "import { Scene, WebGLRenderer } from 'three';"],
    ['WebGLRenderer', 'const r = new THREE.WebGLRenderer({ canvas });'],
    ['ShaderMaterial', 'const m = new ShaderMaterial({ uniforms: {} });'],
    ['RawShaderMaterial', 'const m = new RawShaderMaterial({ uniforms: {} });'],
    ['onBeforeCompile', 'm.onBeforeCompile = (shader) => { shader.uniforms.t = time; };'],
    ['ShaderChunk', "import { ShaderChunk } from 'three';"],
    ['ShaderChunk', 'const s = ShaderLib.standard;'],
    ['EffectComposer', "import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';"],
    ['EffectComposer', "import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';"],
    ['GLSL', 'const s = `void main() { }`;'],
    ['GLSL', "const s = 'gl_FragColor.a = 1.0;';"],
    ['GLSL', "s.replace('#include <fog_fragment>', '');"],
    ['GLSL', "const s = 'uniform sampler2D map;';"],
    ['GLSL', "const s = 'varying highp vec3 vAt;';"],
    ['GLSL', 'const s = `\n  float wave(vec2 p) { return p.x; }`;'],
    ['GLSL', "const f = glslFn('...');"],
    ['GLSL', "import wave from './wave.glsl?raw';"],
    ['WGSL', "const s = '@fragment fn main() {}';"],
    ['WGSL', "const f = wgslFn('...');"],
  ];
  it.each(samples)('finds %s in: %s', (rule, text) => { expect(legacy(text)).toEqual([rule]); });
  it('has a proof for every rule', () => { expect(new Set(samples.map(([r]) => r))).toEqual(new Set(Object.keys(RULES))); });
  it('finds legacy code after a comment, and leaves TSL and comments alone', () => {
    expect(legacy('/** Fine. */ const m = new ShaderMaterial();\n// WebGLRenderer\n')).toEqual(['ShaderMaterial']);
    expect(legacy(`/** Was a ShaderMaterial
 * with gl_PointSize. */
import { WebGPURenderer, MeshStandardNodeMaterial } from 'three/webgpu';
import { float, Fn, uniform, varying, vec2, vec3 } from 'three/tsl';
const time = uniform(0), at = varying(vec3(0)), f = Fn(([p]: [ReturnType<typeof vec2>]) => float(1).mul(p.x).toVar());`)).toEqual([]);
  });

  it('has room on the graphics card for all waves at once', () => {
    let most = 0;
    for (const seed of [1, 7, 4242]) for (let tick = 0; tick < 14_000; tick += 15) most = Math.max(most, fallsAt(seed, tick, [4000, 8000]).filter((f) => f.t > 0).length);
    expect(most).toBeGreaterThan(2); expect(most).toBeLessThanOrEqual(MOST);
  });
});
