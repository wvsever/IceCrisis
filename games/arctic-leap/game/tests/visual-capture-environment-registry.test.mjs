import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ENV_CATALOGUE_VERSION, ENV_SLICES, environmentSlice, planEnvironment } from '../e2e/visual-capture-environment.ts';

const registry = JSON.parse(readFileSync(new URL('../e2e/visual-capture-environment-registry.json', import.meta.url), 'utf8'));

describe('environmental workflow registry', () => {
  test('matches the runtime catalogue exactly, including order and all presentation settings', () => {
    expect(registry.schemaVersion).toBe(1);
    expect(registry.catalogueVersion).toBe(ENV_CATALOGUE_VERSION);
    expect(registry.backends).toEqual(['webgpu', 'webgl2']);
    expect(registry.maxOriginalsPerSlice).toBe(3);
    expect(registry.slices.map(({caseIds: _, ...slice}) => slice)).toEqual(ENV_SLICES);
    expect(registry.slices).toHaveLength(22);
    expect(new Set(registry.slices.map(slice => slice.id)).size).toBe(22);
    for (const slice of registry.slices) {
      expect(slice.caseIds).toHaveLength(registry.maxOriginalsPerSlice);
      expect(new Set(slice.caseIds).size).toBe(slice.caseIds.length);
      expect(slice.caseIds.every(id => /^env-[a-z0-9-]+$/.test(id))).toBe(true);
    }
  });

  // One plan for each unique (scenario, seed) is enough: the other variants
  // intentionally use the same case IDs and differ only in presentation.
  const representatives = [...new Map(registry.slices.map(slice => [
    slice.scenario + ':' + slice.seed, slice,
  ])).values()];
  for (const slice of representatives) {
    test('declares the exact case set for ' + slice.scenario, () => {
      const expected = [...slice.caseIds].sort();
      const plan = planEnvironment(environmentSlice(slice.id));
      expect(plan.cases.map(item => item.id).sort()).toEqual(expected);
      expect(plan.cases).toHaveLength(registry.maxOriginalsPerSlice);
      for (const variant of registry.slices.filter(other =>
        other.scenario === slice.scenario && other.seed === slice.seed)) {
        expect([...variant.caseIds].sort()).toEqual(expected);
      }
    }, 60_000);
  }
});
