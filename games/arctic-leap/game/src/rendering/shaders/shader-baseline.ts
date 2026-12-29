import type { ShaderLanguage, SourceMetrics } from './source-metrics';

export interface CapturedShader {
  language: ShaderLanguage;
  stage: string;
  sha256: string;
  metrics: SourceMetrics;
}
export interface ShaderBaseline {
  schema: 1;
  scenario: string;
  backend: 'webgpu' | 'webgl2';
  /** Include the exact Three version and scenario revision in the context. */
  context: string;
  stages: Record<string, { uniqueModules: number; totalCharacters: number; max: SourceMetrics }>;
}

const metrics: (keyof SourceMetrics)[] = [
  'characters', 'lines', 'bindingDeclarations', 'samplerDeclarations', 'textureDeclarations',
  'textureCallSites', 'derivativeCallSites', 'loopSites',
];

/** Summarize unique source variants within each native stage, not draw calls.
 * Captures from a shared pipeline cache may omit stages; the caller must use
 * the same controlled cold-start fixture and verify stage coverage.
 */
export function summarizeShaders(scenario: string, backend: ShaderBaseline['backend'], context: string,
  records: readonly CapturedShader[]): ShaderBaseline {
  if (!scenario || !context || records.length === 0) throw Error('Missing shader baseline context or source evidence');
  const stages: ShaderBaseline['stages'] = {};
  const seen = new Set<string>();
  for (const record of records) {
    if (record.language !== (backend === 'webgpu' ? 'wgsl' : 'glsl') ||
        !/^(?:vertex|fragment|compute)(?:\+(?:vertex|fragment|compute))*$/.test(record.stage) ||
        !/^[a-f0-9]{64}$/.test(record.sha256) ||
        !metrics.every(k => Number.isSafeInteger(record.metrics[k]) && record.metrics[k] >= 0) ||
        record.metrics.characters === 0 || record.metrics.lines === 0) {
      throw Error('Invalid or incompatible native shader evidence');
    }
    const key = record.stage + ':' + record.sha256;
    if (seen.has(key)) continue;
    seen.add(key);
    const stage = stages[record.stage] ??= { uniqueModules: 0, totalCharacters: 0, max: { ...record.metrics } };
    stage.uniqueModules++;
    stage.totalCharacters += record.metrics.characters;
    for (const metric of metrics) stage.max[metric] = Math.max(stage.max[metric], record.metrics[metric]);
  }
  return { schema: 1, scenario, backend, context, stages };
}

export interface ShaderGrowth {
  stage: string;
  metric: string;
  previous: number;
  current: number;
  allowed: number;
}

/** Compare only like-for-like snapshots. Explicit caller-supplied tolerances,
 * not inferred hardware limits. A missing or added stage needs review.
 */
export function compareShaderBaselines(previous: ShaderBaseline, current: ShaderBaseline,
  allowance: { fraction: number; absolute: number }): { status: 'comparable'; growth: ShaderGrowth[] } |
  { status: 'incomparable'; reason: string } {
  if (previous.schema !== current.schema || previous.backend !== current.backend ||
      previous.scenario !== current.scenario || previous.context !== current.context ||
      Object.keys(previous.stages).sort().join(',') !== Object.keys(current.stages).sort().join(',')) {
    return { status: 'incomparable', reason: 'Scenario, backend, context or stage inventory changed' };
  }
  if (!Number.isFinite(allowance.fraction) || allowance.fraction < 0 ||
      !Number.isSafeInteger(allowance.absolute) || allowance.absolute < 0) {
    throw Error('Invalid shader-growth allowance');
  }
  const growth: ShaderGrowth[] = [];
  for (const stage of Object.keys(previous.stages).sort()) {
    const a = previous.stages[stage]!, b = current.stages[stage]!;
    const pairs = [
      { metric: 'uniqueModules', previous: a.uniqueModules, current: b.uniqueModules },
      { metric: 'totalCharacters', previous: a.totalCharacters, current: b.totalCharacters },
      ...metrics.map(metric => ({ metric, previous: a.max[metric], current: b.max[metric] })),
    ];
    for (const pair of pairs) {
      const allowed = pair.previous + Math.max(allowance.absolute, Math.floor(pair.previous * allowance.fraction));
      if (pair.current > allowed) growth.push({ stage, ...pair, allowed });
    }
  }
  return { status: 'comparable', growth };
}
