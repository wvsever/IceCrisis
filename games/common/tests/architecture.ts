import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** What may not come back: see the WebGPU-first policy in the AGENTS.md of the repository. */
const LEGACY = /\bWebGLRenderer\b|\b(?:Raw)?ShaderMaterial\b|\bonBeforeCompile\b|\bShader(?:Chunk|Lib)\b|\bEffectComposer\b|\bgl_[A-Z]\w+|#include\s*<|\bvoid\s+main\s*\(|\b(?:glsl|wgsl)Fn\b|@(?:vertex|fragment|compute)\b/;
const UNFIT = /\bMath\.random\b|\bDate\b|\bperformance\b|\bsetTimeout\b|(?<!\.)\b(?:document|window)\.|from 'three/;
const files = (folder: URL) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.[cm]?tsx?$/.test(f)).map((f) => ({ name: f, text: readFileSync(new URL(f, folder), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '') }));

/** `game` is the address of a test in the game's folder. */
export const architecture = (game: string) => describe('architecture', () => {
  const src = new URL('../src/', game), view = new URL('../../common/view/', game), rules = [new URL('../src/sim/', game), new URL('../../../arctic-engine/core/', game), new URL('../../../arctic-engine/sim/', game)];
  it('draws with node materials only', () => {
    const all = [...files(src), ...files(view)]; expect(all.length).toBeGreaterThan(10);
    expect(all.filter((f) => LEGACY.test(f.text)).map((f) => f.name)).toEqual([]);
    for (const bad of ['new WebGLRenderer()', 'new ShaderMaterial({})', 'm.onBeforeCompile = f', 'void main() {}', 'wgslFn(`x`)']) expect(LEGACY.test(bad)).toBe(true);
  });
  it('keeps clocks, chance, the page and drawing out of the rules', () => {
    for (const folder of rules) { const all = files(folder); expect(all.length).toBeGreaterThan(2); expect(all.filter((f) => UNFIT.test(f.text)).map((f) => f.name)).toEqual([]); }
    for (const bad of ['Math.random()', 'Date.now()', "import { Mesh } from 'three'"]) expect(UNFIT.test(bad)).toBe(true);
  });
});
