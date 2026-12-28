/** Static source indicators, not compiled instructions or GPU timing. */
export type ShaderLanguage = 'wgsl' | 'glsl';
export interface SourceMetrics {
  characters: number;
  lines: number;
  bindingDeclarations: number;
  samplerDeclarations: number;
  textureDeclarations: number;
  textureCallSites: number;
  derivativeCallSites: number;
  loopSites: number;
}

/** Intended for generated Three shader source. Comment removal handles
 * ordinary line/block comments, not arbitrary nested WGSL comments or macros.
 * Declaration counts are lexical: array elements and stage visibility are
 * not expanded, and unused declarations may be optimized out.
 */
export function measureShaderSource(language: ShaderLanguage, source: string): SourceMetrics {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const count = (pattern: RegExp) => (code.match(pattern) ?? []).length;
  return {
    characters: source.length,
    lines: source.split('\n').length,
    bindingDeclarations: language === 'wgsl' ? count(/@binding\s*\(/g) : count(/\buniform\b/g),
    samplerDeclarations: language === 'wgsl'
      ? count(/:\s*sampler(?:_comparison)?\s*;/g)
      : count(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w*\s+/g),
    textureDeclarations: language === 'wgsl'
      ? count(/:\s*texture_\w+/g)
      : count(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w*\s+/g),
    textureCallSites: language === 'wgsl'
      ? count(/\btexture(?:Sample\w*|Load|Gather\w*|Store)\s*\(/g)
      : count(/\b(?:texture\w*|texelFetch\w*)\s*\(/g),
    derivativeCallSites: language === 'wgsl'
      ? count(/\b(?:dpdx\w*|dpdy\w*|fwidth\w*)\s*\(/g)
      : count(/\b(?:dFdx\w*|dFdy\w*|fwidth\w*)\s*\(/g),
    loopSites: count(/\b(?:for\s*\(|while\s*\(|loop\s*\{)/g),
  };
}
