/** What may not come back: see the WebGPU-first policy in the AGENTS.md of the repository. Points are here because WebGPU draws them one pixel wide. */
export const RULES: Record<string, RegExp> = {
  WebGLRenderer: /\bWebGLRenderer\b/,
  ShaderMaterial: /\bShaderMaterial\b/,
  RawShaderMaterial: /\bRawShaderMaterial\b/,
  WebGLRenderTarget: /\bWebGL(?:Cube|3D|Array)?RenderTarget\b/,
  Points: /\bimport\b[^;]*\bPoints\b[^;]*\bfrom\s+['"]three|\bTHREE\.Points\b|\bPoints(?:Node)?Material\b/,
  onBeforeCompile: /\bonBeforeCompile\b/,
  ShaderChunk: /\bShader(?:Chunk|Lib)\b/,
  EffectComposer: /\bEffectComposer\b|\/postprocessing\//,
  GLSL: /\bgl_[A-Z]\w+|#include\s*<|#version\s+\d|\b(?:uniform|varying|attribute|in|out)\s+(?:(?:high|medium|low)p\s+)?(?:float|int|[iu]?vec[234]|mat[234]|sampler\w+)\s+\w|\b(?:float|[iu]?vec[234]|mat[234])\s+\w+\s*[=;(,]|\bprecision\s+(?:high|medium|low)p\b|\btexture2D\s*\(\s*\w+\s*,|\bvoid\s+main\s*\(|\bglslFn\b|\.(?:glsl|vert|frag)\b['"?]/,
  WGSL: /@(?:vertex|fragment|compute|builtin|location|binding|group)\b|\bvar<\w+|\bwgslFn\b|\.wgsl\b['"?]/,
};
/** Comments that stand on lines of their own may name the old things. Everything else counts. */
const code = (text: string) => text.replace(/^[ \t]*(?:\/\*[\s\S]*?\*\/|\/\/.*)/gm, '');
/** The kinds of old rendering in a text. */
export const oldRendering = (text: string) => { const c = code(text); return Object.keys(RULES).filter((r) => RULES[r]!.test(c)); };
