import { join } from 'node:path';
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROOT, sources } from './boundaries.ts';
import { oldRendering, RULES } from './old-rendering.ts';

describe('old rendering', () => {
  // PRG-14: explicit storage ABI and stackless, data-dependent BVH traversal
  // use the shared NativeCompute service; only this compute shader is exempt.
  const referenceCompute = 'arctic-engine/picture/reference/trace-wgsl.ts';
  const isReferenceCompute = (text: string) => /@compute\s+@workgroup_size\b/.test(text)
    && !/@(?:vertex|fragment)\b/.test(text);
  it('limits the native reference exception to compute-only WGSL', () => {
    const shader = sources(ROOT, 'arctic-engine').find(f => f.path === referenceCompute);
    expect(shader).toBeDefined();
    expect(isReferenceCompute(shader!.text)).toBe(true);
    expect(oldRendering(shader!.text)).toEqual(['WGSL']);
    expect(isReferenceCompute('@fragment fn main() {}')).toBe(false);
    expect(isReferenceCompute('@compute @workgroup_size(1) fn main() {} @vertex fn draw() {}')).toBe(false);
  });
  // Arctic Leap has programs of its own in WGSL, and its own test.
  const src = ['ice-race', 'last-ice', 'last-bear-standing', 'arctic-rescue', 'bear-left-rally', 'charge-rage'].map((g) => `games/${g}/src`);
  it.each(['arctic-engine', ...src])('is not in %s', (folder) => {
    const files = sources(ROOT, folder).filter((f) => !/^arctic-engine\/(?:tests|e2e)\//.test(f.path)); expect(files.length).toBeGreaterThan(0);
    expect(files.flatMap((f) => oldRendering(f.text)
      .filter((r) => !(r === 'WGSL' && f.path === referenceCompute && isReferenceCompute(f.text)))
      .map((r) => `${f.path}: ${r}`))).toEqual([]);
    expect(readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' }).filter((f) => !f.includes('node_modules') && /\.(?:glsl|vert|frag|wgsl)$/.test(f))).toEqual([]);
  });

  const samples: [string, string][] = [
    ['WebGLRenderer', "import { Scene, WebGLRenderer } from 'three';"],
    ['WebGLRenderer', 'const r = new THREE.WebGLRenderer({ canvas });'],
    ['ShaderMaterial', 'const m = new ShaderMaterial({ uniforms: {} });'],
    ['RawShaderMaterial', 'const m = new RawShaderMaterial({ uniforms: {} });'],
    ['WebGLRenderTarget', 'const t = new WebGLRenderTarget(4, 4);'],
    ['Points', "import { Mesh, Points } from 'three';"],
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
  it.each(samples)('finds %s in: %s', (rule, text) => { expect(oldRendering(text)).toEqual([rule]); });
  it('has a proof for every rule', () => { expect(new Set(samples.map(([r]) => r))).toEqual(new Set(Object.keys(RULES))); });
  it('finds legacy code after a comment, and leaves TSL and comments alone', () => {
    expect(oldRendering('/** Fine. */ const m = new ShaderMaterial();\n// WebGLRenderer\n')).toEqual(['ShaderMaterial']);
    expect(oldRendering(`/** Was a ShaderMaterial
 * with gl_PointSize. */
import { WebGPURenderer, MeshStandardNodeMaterial } from 'three/webgpu';
import { float, Fn, uniform, varying, vec2, vec3 } from 'three/tsl';
const time = uniform(0), at = varying(vec3(0)), f = Fn(([p]: [ReturnType<typeof vec2>]) => float(1).mul(p.x).toVar());`)).toEqual([]);
  });
});
